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
import { cropBufferToTarget } from '../utils/memberImageCrop.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HEXAGON_SVG_DIR = path.resolve(__dirname, '../../src/components/hexagon');

const MAX_CONCURRENT_FETCHES = 15;
const IMAGE_FETCH_TIMEOUT_MS = 30000;

// Keep hex output dimensions aligned with square renderer for downloads/print.
// Previous 1200×2025 + JPEG85 caused blurry upscaling.
const OUTPUT_CONFIG = {
    // 8.5" × 11" @ 300 DPI
    small: { width: 2550, height: 3300 },
    large: { width: 2550, height: 3300 },
    format: 'png',
    quality: 100 // Hint for PNG/WebP (though PNG is lossless)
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
/**
 * Apply Cloudinary face-crop transformation to URL
 */
const applyFaceCropTransformation = (url, tw, th, zoomLevel = 0.4) => {
    if (!url || url.startsWith('data:')) return url;
    const m = url.match(/^(https?:\/\/res\.cloudinary\.com\/[^\/]+\/)(?:image\/upload\/)?(.*)$/);
    if (!m) return url;
    const [, base, imgPath] = m;
    const zoom = typeof zoomLevel === 'number' ? zoomLevel : 0.4;
    // Boost quality to q_100 and remove f_auto for max fidelity.
    return `${base}image/upload/c_thumb,g_auto:face,z_${zoom},ar_1:1,w_${tw},h_${th},q_100/${imgPath.replace(/^v\d+\//, '')}`;
};
const fetchImageBuffer = async (member, tw = 400, th = 500, timeout = IMAGE_FETCH_TIMEOUT_MS) => {
    const url = member?.photo;
    if (!url) return null;
    try {
        if (url.startsWith('data:')) {
            const mm = url.match(/^data:image\/\w+;base64,(.+)$/);
            if (!mm) return null;
            const baseBuffer = Buffer.from(mm[1], 'base64');
            return member?.crop ? cropBufferToTarget(baseBuffer, tw, th, member.crop) : baseBuffer;
        }
        const useCropPipeline = !!member?.crop;
        const transformed = useCropPipeline ? url : applyFaceCropTransformation(url, tw, th, member?.zoomLevel);
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), timeout);
        const res = await fetch(transformed, {
            signal: ctrl.signal,
            headers: { 'User-Agent': 'SignatureDay-HexRenderer/1.0' }
        });
        clearTimeout(tid);
        if (!res.ok) { console.warn(`[HexRender] Fetch ${res.status}`); return null; }
        const baseBuffer = Buffer.from(await res.arrayBuffer());
        return useCropPipeline ? cropBufferToTarget(baseBuffer, tw, th, member.crop) : baseBuffer;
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

/**
 * Fetch multiple images concurrently with rate limiting
 * Takes a map of memberId -> { width, height } for smart resolution fetching
 */
export const fetchImagesWithRateLimit = async (members, memberDimensionsMap, maxConcurrent = MAX_CONCURRENT_FETCHES) => {
    const results = new Map();
    const queue = [...members];

    const processNext = async () => {
        if (!queue.length) return;
        const member = queue.shift();
        const id = member.id || member.memberRollNumber || `member-${members.indexOf(member)}`;
        const dims = memberDimensionsMap.get(id) || { width: 400, height: 400 };
        
        results.set(id, await fetchImageBuffer(member, Math.round(dims.width), Math.round(dims.height)));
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
async function createSlotMask(slot, slotX, slotY, slotW, slotH, scaleX, scaleY, offsetX = 0, offsetY = 0) {
    try {
        // Re-map global viewBox vertices → slot-local pixel coordinates
        const localPoints = slot.globalVertices.map(v => ({
            x: v.x * scaleX + offsetX - slotX,
            y: v.y * scaleY + offsetY - slotY,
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
 * Returns a PNG Buffer.
 */
export const renderHexVariant = async (order, variant, imageBuffersMap, canvasConfig) => {
    const memberCount = order.members.length;
    const effectiveConfig = canvasConfig || (memberCount >= 24 ? OUTPUT_CONFIG.large : OUTPUT_CONFIG.small);
    const { width: canvasW, height: canvasH } = effectiveConfig;
    const svgFilePath = path.join(HEXAGON_SVG_DIR, `${memberCount}.svg`);

    const hexData = await parseHexagonSvg(memberCount);
    if (!hexData) throw new Error(`No hexagon template for ${memberCount} members`);

    const { slots, viewBox } = hexData;

    // Use UNIFORM scaling (matching the frontend HexagonVariantRenderer) so
    // hex proportions stay correct regardless of canvas aspect ratio.
    const margin = 20;
    const availW = canvasW - margin * 2;
    const availH = canvasH - margin * 2;
    const uniformScale = Math.min(availW / viewBox.width, availH / viewBox.height);
    const offsetX = Math.round((canvasW - viewBox.width * uniformScale) / 2);
    const offsetY = Math.round((canvasH - viewBox.height * uniformScale) / 2);

    console.log(`[HexRender] viewBox ${viewBox.width}×${viewBox.height} → canvas ${canvasW}×${canvasH}, scale=${uniformScale.toFixed(3)}, offset=(${offsetX},${offsetY})`);

    // ── Step 1: Render the SVG template as a proportional inset, then place it on a white canvas
    let baseBuffer;
    try {
        const svgW = Math.round(viewBox.width * uniformScale);
        const svgH = Math.round(viewBox.height * uniformScale);
        const svgPng = await sharp(svgFilePath)
            .resize(svgW, svgH, { fit: 'fill' })
            .ensureAlpha()
            .png()
            .toBuffer();

        baseBuffer = await sharp({
            create: { width: canvasW, height: canvasH, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } }
        })
            .png()
            .composite([{ input: svgPng, left: offsetX, top: offsetY }])
            .png()
            .toBuffer();
        console.log(`[HexRender] SVG template rendered ${svgW}×${svgH} centered on ${canvasW}×${canvasH}`);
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
        const memberIdx = idx - 1;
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

        // Uniform-scaled bounding box with centering offset
        const x = Math.max(0, Math.round(slot.bbox.x * uniformScale + offsetX));
        const y = Math.max(0, Math.round(slot.bbox.y * uniformScale + offsetY));
        const w = Math.max(1, Math.round(slot.bbox.width * uniformScale));
        const h = Math.max(1, Math.round(slot.bbox.height * uniformScale));
        const clampW = Math.min(w, canvasW - x);
        const clampH = Math.min(h, canvasH - y);

        if (clampW <= 0 || clampH <= 0) continue;

        const photoBuffer = imgBuf
            ? imgBuf
            : await createPlaceholder(clampW, clampH);

        try {
            const resized = await sharp(photoBuffer).rotate()
                .resize(clampW, clampH, { fit: 'cover', position: 'centre' })
                .ensureAlpha()
                .png()
                .toBuffer();

            const mask = await createSlotMask(slot, x, y, clampW, clampH, uniformScale, uniformScale, offsetX, offsetY);

            let finalPhoto;
            if (mask) {
                finalPhoto = await sharp(resized)
                    .composite([{ input: mask, blend: 'dest-in' }])
                    .png()
                    .toBuffer();
            } else {
                finalPhoto = resized;
            }

            compositeInputs.push({ input: finalPhoto, left: x, top: y });
        } catch (slotErr) {
            console.warn(`[HexRender] Slot ${i} error: ${slotErr.message}`);
        }
    }

    // ── Step 3: Flatten composited result to PNG (lossless) ──────────────────
    const outputBuffer = await sharp(baseBuffer)
        .composite(compositeInputs)
        .flatten({ background: { r: 255, g: 255, b: 255 } })
        .png({ compressionLevel: 9, adaptiveFiltering: true })
        .toBuffer();

    return outputBuffer;
};

// ─── Helpers exported for sharpRenderService ─────────────────────────────────

export const isHexagonalOrder = (order) =>
    order.gridTemplate === 'hexagonal' || order.gridTemplate === 'hexagon';

export const getHexCanvasConfig = (memberCount) =>
    memberCount >= 24
        ? { ...OUTPUT_CONFIG.large, quality: OUTPUT_CONFIG.quality, format: OUTPUT_CONFIG.format }
        : { ...OUTPUT_CONFIG.small, quality: OUTPUT_CONFIG.quality, format: OUTPUT_CONFIG.format };

export const getHexCellDimensions = async (memberCount) => {
    const hexData = await parseHexagonSvg(memberCount);
    if (!hexData || hexData.slots.length === 0) return { width: 200, height: 200 };
    const sample = hexData.slots.find(s => !s.isCenter) || hexData.slots[0];
    const cfg = memberCount >= 24 ? OUTPUT_CONFIG.large : OUTPUT_CONFIG.small;
    const margin = 20;
    const uniformScale = Math.min((cfg.width - margin * 2) / hexData.viewBox.width, (cfg.height - margin * 2) / hexData.viewBox.height);
    return {
        width: Math.round(sample.bbox.width * uniformScale),
        height: Math.round(sample.bbox.height * uniformScale)
    };
};
