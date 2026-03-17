/**
 * Server-side hexagonal grid rendering using Sharp
 *
 * Strategy:
 *  1. Render the SVG template file directly via Sharp as the base canvas
 *     (sharp(file) uses librsvg and works on Windows prebuilts)
 *  2. For each slot, clip the member photo to the hex shape using a
 *     SLOT-LOCAL mask SVG (small, bbox-sized) rather than full-canvas SVG
 *     composite inputs (which are unreliable in some environments)
 *  3. Composite the clipped photos onto the rendered template
 */

import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import fetch from 'node-fetch';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HEXAGON_SVG_DIR = path.resolve(__dirname, '../../src/components/hexagon');

const MAX_CONCURRENT_FETCHES = 5;
const IMAGE_FETCH_TIMEOUT_MS = 30000;

const OUTPUT_CONFIG = {
    width: 1200,
    height: 1900,
    quality: 85,
    format: 'jpeg'
};

// ─── Matrix helpers ──────────────────────────────────────────────────────────

function applyMatrix(m, x, y) {
    return {
        x: m[0] * x + m[2] * y + m[4],
        y: m[1] * x + m[3] * y + m[5],
    };
}

function parseMatrixTransform(transformStr) {
    if (!transformStr) return null;
    const m = transformStr.match(
        /matrix\(\s*([-\d.e+]+)\s*,\s*([-\d.e+]+)\s*,\s*([-\d.e+]+)\s*,\s*([-\d.e+]+)\s*,\s*([-\d.e+]+)\s*,\s*([-\d.e+]+)\s*\)/i
    );
    if (!m) return null;
    return [
        parseFloat(m[1]), parseFloat(m[2]),
        parseFloat(m[3]), parseFloat(m[4]),
        parseFloat(m[5]), parseFloat(m[6])
    ];
}

/**
 * Extract vertices from a path `d` attribute.
 * Handles absolute M/L and relative m/l/v/h commands.
 * Returns [{x, y}, …] in local coordinates.
 */
function extractPathVertices(d) {
    const vertices = [];
    const tokens = d.match(/[MmLlHhVvZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
    if (!tokens) return vertices;

    let cx = 0, cy = 0;
    let i = 0;

    const nextNum = () => parseFloat(tokens[i++]);
    const hasNum = () => i < tokens.length && tokens[i] !== undefined && !isNaN(parseFloat(tokens[i]));

    while (i < tokens.length) {
        const cmd = tokens[i++];
        if (cmd === 'M') {
            cx = nextNum(); cy = nextNum();
            vertices.push({ x: cx, y: cy });
            while (hasNum()) { cx = nextNum(); cy = nextNum(); vertices.push({ x: cx, y: cy }); }
        } else if (cmd === 'm') {
            cx += nextNum(); cy += nextNum();
            vertices.push({ x: cx, y: cy });
            while (hasNum()) { cx += nextNum(); cy += nextNum(); vertices.push({ x: cx, y: cy }); }
        } else if (cmd === 'L') {
            while (hasNum()) { cx = nextNum(); cy = nextNum(); vertices.push({ x: cx, y: cy }); }
        } else if (cmd === 'l') {
            while (hasNum()) { cx += nextNum(); cy += nextNum(); vertices.push({ x: cx, y: cy }); }
        } else if (cmd === 'H') {
            while (hasNum()) { cx = nextNum(); vertices.push({ x: cx, y: cy }); }
        } else if (cmd === 'h') {
            while (hasNum()) { cx += nextNum(); vertices.push({ x: cx, y: cy }); }
        } else if (cmd === 'V') {
            while (hasNum()) { cy = nextNum(); vertices.push({ x: cx, y: cy }); }
        } else if (cmd === 'v') {
            while (hasNum()) { cy += nextNum(); vertices.push({ x: cx, y: cy }); }
        } else if (cmd === 'Z' || cmd === 'z') {
            /* close path */
        }
        // ignore curves – use vertices already collected
    }
    return vertices;
}

// ─── SVG template parser ─────────────────────────────────────────────────────

/**
 * Parse hexagon SVG and return ordered slot list.
 * Each slot: { isCenter, bbox: {x,y,w,h}, cx, cy, globalVertices: [{x,y},…], area }
 * Coordinates are in the SVG viewBox space.
 */
export const parseHexagonSvg = async (memberCount) => {
    const svgPath = path.join(HEXAGON_SVG_DIR, `${memberCount}.svg`);
    if (!fs.existsSync(svgPath)) {
        console.warn(`[HexRender] No SVG template for ${memberCount} members`);
        return null;
    }

    try {
        const svgContent = fs.readFileSync(svgPath, 'utf-8');

        // Parse viewBox
        const viewBoxMatch = svgContent.match(/viewBox="([^"]+)"/);
        let viewBox = { minX: 0, minY: 0, width: 595.3, height: 936 };
        if (viewBoxMatch) {
            const parts = viewBoxMatch[1].split(/\s+/).map(Number);
            if (parts.length >= 4) {
                viewBox = { minX: parts[0], minY: parts[1], width: parts[2], height: parts[3] };
            }
        }

        const slots = [];

        // ── Try <polygon> first ──────────────────────────────────────────────
        const polygonRegex = /<polygon[^>]*points="([^"]+)"[^>]*/g;
        let m;
        while ((m = polygonRegex.exec(svgContent)) !== null) {
            const coords = m[1].trim().split(/[\s,]+/).map(Number);
            if (coords.length < 6) continue;

            const pts = [];
            for (let i = 0; i + 1 < coords.length; i += 2)
                pts.push({ x: coords[i], y: coords[i + 1] });

            const stat = vertexStats(pts);
            if (!stat) continue;
            slots.push({ ...stat, globalVertices: pts, pointCount: pts.length });
        }

        // ── Fallback to <path> ───────────────────────────────────────────────
        if (slots.length === 0) {
            console.log(`[HexRender] No <polygon>, parsing <path> elements for ${memberCount} members`);

            // Match every self-closing or open path tag
            const pathRegex = /<path\b([\s\S]*?)(?:\/>|>)/g;
            while ((m = pathRegex.exec(svgContent)) !== null) {
                const attrs = m[1];

                // Skip text glyphs
                if (/aria-label\s*=/.test(attrs)) continue;

                // Skip fill:none
                const fillAttr = (attrs.match(/fill="([^"]+)"/) || [])[1] || '';
                const styleAttr = (attrs.match(/style="([^"]+)"/) || [])[1] || '';
                if (
                    fillAttr.toLowerCase() === 'none' ||
                    /fill\s*:\s*none/i.test(styleAttr)
                ) continue;

                const dMatch = attrs.match(/\bd="([^"]+)"/);
                if (!dMatch) continue;

                const transformMatch = attrs.match(/transform="([^"]+)"/);
                const matrix = parseMatrixTransform(
                    transformMatch ? transformMatch[1] : null
                );

                const localVerts = extractPathVertices(dMatch[1]);
                if (localVerts.length < 3) continue;

                const globalVerts = matrix
                    ? localVerts.map(v => applyMatrix(matrix, v.x, v.y))
                    : localVerts;

                const stat = vertexStats(globalVerts);
                if (!stat) continue;

                slots.push({
                    ...stat,
                    globalVertices: globalVerts,
                    pointCount: globalVerts.length,
                    area: stat.bbox.width * stat.bbox.height
                });
            }

            console.log(`[HexRender] Parsed ${slots.length} path slots for ${memberCount} members`);
        }

        if (slots.length === 0) {
            console.warn(`[HexRender] No slots in SVG for ${memberCount} members`);
            return null;
        }

        // ── Identify center ──────────────────────────────────────────────────
        const hasLargePointCount = slots.some(s => s.pointCount > 15);
        let centerSlots, borderSlots;
        if (hasLargePointCount) {
            const maxPts = Math.max(...slots.map(s => s.pointCount));
            centerSlots = slots.filter(s => s.pointCount === maxPts && s.pointCount > 15);
            borderSlots = slots.filter(s => !(s.pointCount === maxPts && s.pointCount > 15));
        } else {
            const maxArea = Math.max(...slots.map(s => s.area || s.bbox.width * s.bbox.height));
            centerSlots = slots.filter(s => (s.area || s.bbox.width * s.bbox.height) === maxArea);
            borderSlots = slots.filter(s => (s.area || s.bbox.width * s.bbox.height) !== maxArea);
        }

        // ── Sort border slots clockwise ───────────────────────────────────────
        const vcx = viewBox.width / 2;
        const vcy = viewBox.height / 2;
        const sortedBorder = [...borderSlots].sort((a, b) => {
            const normAngle = p =>
                ((Math.atan2(p.cy - vcy, p.cx - vcx) + Math.PI / 2) + Math.PI * 2) % (Math.PI * 2);
            return normAngle(a) - normAngle(b);
        });

        const ordered = [
            ...centerSlots.map(s => ({ ...s, isCenter: true })),
            ...sortedBorder.map(s => ({ ...s, isCenter: false })),
        ];

        console.log(
            `[HexRender] ${ordered.length} slots (${centerSlots.length} center, ` +
            `${sortedBorder.length} border) for ${memberCount} members`
        );
        return { slots: ordered, viewBox };
    } catch (err) {
        console.error(`[HexRender] Error parsing SVG for ${memberCount}:`, err);
        return null;
    }
};

function vertexStats(pts) {
    let sumX = 0, sumY = 0;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const { x, y } of pts) {
        sumX += x; sumY += y;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;
    const n = pts.length;
    return {
        cx: sumX / n, cy: sumY / n,
        bbox: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
        area: (maxX - minX) * (maxY - minY)
    };
}

// ─── Image fetching ───────────────────────────────────────────────────────────

const applyFaceCropTransformation = (url, tw, th, zoomLevel = 0.4) => {
    if (!url || url.startsWith('data:')) return url;
    const match = url.match(/^(https?:\/\/res\.cloudinary\.com\/[^\/]+\/)(?:image\/upload\/)?(.*)$/);
    if (!match) return url;
    const [, base, imgPath] = match;
    const zoom = typeof zoomLevel === 'number' ? zoomLevel : 0.4;
    return `${base}image/upload/c_thumb,g_auto:face,z_${zoom},ar_1:1,w_${tw},h_${th},f_auto,q_auto/${imgPath.replace(/^v\d+\//, '')}`;
};

const fetchImageBuffer = async (url, tw = 400, th = 500, zoomLevel = 0.4, timeout = IMAGE_FETCH_TIMEOUT_MS) => {
    if (!url) return null;
    try {
        if (url.startsWith('data:')) {
            const mm = url.match(/^data:image\/\w+;base64,(.+)$/);
            return mm ? Buffer.from(mm[1], 'base64') : null;
        }
        const transformed = applyFaceCropTransformation(url, tw, th, zoomLevel);
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), timeout);
        const res = await fetch(transformed, {
            signal: ctrl.signal,
            headers: { 'User-Agent': 'SignatureDay-HexRenderer/1.0' }
        });
        clearTimeout(tid);
        if (!res.ok) { console.warn(`[HexRender] Fetch ${res.status}`); return null; }
        return Buffer.from(await res.arrayBuffer());
    } catch (e) {
        console.warn(`[HexRender] Fetch error: ${e.message}`);
        return null;
    }
};

const createPlaceholder = async (w, h) => {
    const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#e5e7eb"/>
      <text x="50%" y="50%" font-family="Arial" font-size="${Math.min(w, h) / 4}"
            fill="#9ca3af" text-anchor="middle" dominant-baseline="central">?</text>
    </svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
};

export const fetchImagesWithRateLimit = async (members, cw, ch, maxConcurrent = MAX_CONCURRENT_FETCHES) => {
    const results = new Map();
    const queue = [...members];

    const processNext = async () => {
        if (!queue.length) return;
        const member = queue.shift();
        const id = member.id || member.memberRollNumber || `member-${members.indexOf(member)}`;
        const zoomLevel = typeof member.zoomLevel === 'number' ? member.zoomLevel : 0.4;
        results.set(id, await fetchImageBuffer(member.photo, cw, ch, zoomLevel));
        if (queue.length) await processNext();
    };

    const workers = [];
    for (let i = 0; i < Math.min(maxConcurrent, members.length); i++) workers.push(processNext());
    await Promise.all(workers);
    return results;
};

// ─── Per-slot hex clip mask (slot-local coordinates) ─────────────────────────

/**
 * Create a PNG mask (maskW × maskH) with the hex polygon filled white.
 * The polygon vertices are re-mapped from viewBox space to the slot-local bbox.
 * Returns a Buffer (PNG, RGBA) or null if SVG-based masking is unsupported.
 */
async function createSlotMask(slot, slotX, slotY, slotW, slotH, scaleX, scaleY) {
    try {
        // Re-map global viewBox vertices → slot-local pixel coordinates
        const localPoints = slot.globalVertices.map(v => ({
            x: v.x * scaleX - slotX,
            y: v.y * scaleY - slotY,
        }));

        const pointsStr = localPoints.map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');

        const maskSvg = `<svg width="${slotW}" height="${slotH}" xmlns="http://www.w3.org/2000/svg">
          <polygon points="${pointsStr}" fill="white"/>
        </svg>`;

        // Render the tiny SVG as RGBA PNG via Sharp
        return await sharp(Buffer.from(maskSvg)).ensureAlpha().png().toBuffer();
    } catch (err) {
        console.warn(`[HexRender] Mask SVG failed: ${err.message} – using rectangular fallback`);
        return null;   // caller will skip clipping and use rectangle
    }
}

// ─── Main render function ─────────────────────────────────────────────────────

/**
 * Render a single hexagonal variant.
 * Returns a JPEG Buffer.
 */
export const renderHexVariant = async (order, variant, imageBuffersMap, canvasConfig) => {
    const memberCount = order.members.length;
    const { width: canvasW, height: canvasH } = canvasConfig || OUTPUT_CONFIG;
    const svgFilePath = path.join(HEXAGON_SVG_DIR, `${memberCount}.svg`);

    const hexData = await parseHexagonSvg(memberCount);
    if (!hexData) throw new Error(`No hexagon template for ${memberCount} members`);

    const { slots, viewBox } = hexData;
    const scaleX = canvasW / viewBox.width;
    const scaleY = canvasH / viewBox.height;

    // ── Step 1: Render the SVG template to PNG as the base canvas ────────────
    // sharp(filePath) uses librsvg and is reliable even when SVG *buffers* as
    // composite inputs are not.
    let baseBuffer;
    try {
        baseBuffer = await sharp(svgFilePath)
            .resize(canvasW, canvasH, { fit: 'fill' })
            .flatten({ background: { r: 255, g: 255, b: 255 } })
            .png()
            .toBuffer();
        console.log(`[HexRender] SVG template rendered to ${canvasW}×${canvasH}`);
    } catch (svgErr) {
        console.warn(`[HexRender] SVG file render failed (${svgErr.message}), using white canvas`);
        baseBuffer = await sharp({
            create: { width: canvasW, height: canvasH, channels: 3, background: { r: 255, g: 255, b: 255 } }
        }).png().toBuffer();
    }

    // ── Step 2: Composite member photos onto the base ─────────────────────────
    const getPhotoForSlot = (idx) => {
        const slot = slots[idx];
        if (slot.isCenter) {
            const id = variant.centerMember.id || variant.centerMember.memberRollNumber;
            return imageBuffersMap.get(id) || null;
        }
        const memberIdx = idx - 1; // slot 0 = center, 1…n = border
        if (memberIdx >= 0 && memberIdx < variant.members.length) {
            const member = variant.members[memberIdx];
            if (member) {
                const id = member.id || member.memberRollNumber || `member-${memberIdx}`;
                return imageBuffersMap.get(id) || null;
            }
        }
        return null;
    };

    const compositeInputs = [];

    for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const imgBuf = getPhotoForSlot(i);

        // Scaled bounding box in canvas pixels
        const x = Math.max(0, Math.round(slot.bbox.x * scaleX));
        const y = Math.max(0, Math.round(slot.bbox.y * scaleY));
        const w = Math.max(1, Math.round(slot.bbox.width * scaleX));
        const h = Math.max(1, Math.round(slot.bbox.height * scaleY));
        const clampW = Math.min(w, canvasW - x);
        const clampH = Math.min(h, canvasH - y);

        if (clampW <= 0 || clampH <= 0) continue;

        const photoBuffer = imgBuf
            ? imgBuf
            : await createPlaceholder(clampW, clampH);

        try {
            // Resize photo to the slot bbox (cover)
            const resized = await sharp(photoBuffer)
                .resize(clampW, clampH, { fit: 'cover', position: 'centre' })
                .ensureAlpha()
                .png()
                .toBuffer();

            // Try to clip to the hex polygon shape
            const mask = await createSlotMask(slot, x, y, clampW, clampH, scaleX, scaleY);

            let finalPhoto;
            if (mask) {
                // dest-in: keep only pixels where mask is opaque (the hex polygon)
                finalPhoto = await sharp(resized)
                    .composite([{ input: mask, blend: 'dest-in' }])
                    .png()
                    .toBuffer();
            } else {
                finalPhoto = resized; // rectangular fallback
            }

            compositeInputs.push({ input: finalPhoto, left: x, top: y });
        } catch (slotErr) {
            console.warn(`[HexRender] Slot ${i} error: ${slotErr.message}`);
        }
    }

    // ── Step 3: Flatten composited result to JPEG ─────────────────────────────
    const outputBuffer = await sharp(baseBuffer)
        .composite(compositeInputs)
        .flatten({ background: { r: 255, g: 255, b: 255 } })
        .jpeg({ quality: OUTPUT_CONFIG.quality, mozjpeg: true })
        .toBuffer();

    return outputBuffer;
};

// ─── Helpers exported for sharpRenderService ─────────────────────────────────

export const isHexagonalOrder = (order) =>
    order.gridTemplate === 'hexagonal' || order.gridTemplate === 'hexagon';

export const getHexCanvasConfig = (_memberCount) => OUTPUT_CONFIG;

export const getHexCellDimensions = async (memberCount) => {
    const hexData = await parseHexagonSvg(memberCount);
    if (!hexData || hexData.slots.length === 0) return { width: 200, height: 200 };
    const sample = hexData.slots.find(s => !s.isCenter) || hexData.slots[0];
    const scaleX = OUTPUT_CONFIG.width / hexData.viewBox.width;
    const scaleY = OUTPUT_CONFIG.height / hexData.viewBox.height;
    return {
        width: Math.round(sample.bbox.width * scaleX),
        height: Math.round(sample.bbox.height * scaleY)
    };
};
