/**
 * Quick test: parse 21.svg and verify slots are found
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HEXAGON_SVG_DIR = path.resolve('d:/signatureday/src/components/hexagon');

function applyMatrix(m, x, y) {
    return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

function extractPathVertices(d) {
    const vertices = [];
    const tokens = d.match(/[MmLlHhVvZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
    if (!tokens) return vertices;
    let curX = 0, curY = 0, i = 0;
    while (i < tokens.length) {
        const cmd = tokens[i];
        if (cmd === 'M') { i++; curX = parseFloat(tokens[i++]); curY = parseFloat(tokens[i++]); vertices.push({ x: curX, y: curY }); while (i < tokens.length && !isNaN(parseFloat(tokens[i]))) { curX = parseFloat(tokens[i++]); curY = parseFloat(tokens[i++]); vertices.push({ x: curX, y: curY }); } }
        else if (cmd === 'm') { i++; curX += parseFloat(tokens[i++]); curY += parseFloat(tokens[i++]); vertices.push({ x: curX, y: curY }); while (i < tokens.length && !isNaN(parseFloat(tokens[i]))) { curX += parseFloat(tokens[i++]); curY += parseFloat(tokens[i++]); vertices.push({ x: curX, y: curY }); } }
        else if (cmd === 'L') { i++; while (i < tokens.length && !isNaN(parseFloat(tokens[i]))) { curX = parseFloat(tokens[i++]); curY = parseFloat(tokens[i++]); vertices.push({ x: curX, y: curY }); } }
        else if (cmd === 'l') { i++; while (i < tokens.length && !isNaN(parseFloat(tokens[i]))) { curX += parseFloat(tokens[i++]); curY += parseFloat(tokens[i++]); vertices.push({ x: curX, y: curY }); } }
        else if (cmd === 'H') { i++; curX = parseFloat(tokens[i++]); vertices.push({ x: curX, y: curY }); }
        else if (cmd === 'h') { i++; curX += parseFloat(tokens[i++]); vertices.push({ x: curX, y: curY }); }
        else if (cmd === 'V') { i++; curY = parseFloat(tokens[i++]); vertices.push({ x: curX, y: curY }); }
        else if (cmd === 'v') { i++; curY += parseFloat(tokens[i++]); vertices.push({ x: curX, y: curY }); }
        else if (cmd === 'Z' || cmd === 'z') { i++; }
        else { i++; }
    }
    return vertices;
}

function parseMatrixTransform(transformStr) {
    if (!transformStr) return null;
    const m = transformStr.match(/matrix\(\s*([-\d.e]+)\s*,\s*([-\d.e]+)\s*,\s*([-\d.e]+)\s*,\s*([-\d.e]+)\s*,\s*([-\d.e]+)\s*,\s*([-\d.e]+)\s*\)/i);
    if (!m) return null;
    return [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), parseFloat(m[4]), parseFloat(m[5]), parseFloat(m[6])];
}

const svgPath = path.join(HEXAGON_SVG_DIR, '21.svg');
const svgContent = fs.readFileSync(svgPath, 'utf-8');

// Parse viewBox
const viewBoxMatch = svgContent.match(/viewBox="([^"]+)"/);
let viewBox = { width: 595.3, height: 936 };
if (viewBoxMatch) {
    const parts = viewBoxMatch[1].split(/\s+/).map(Number);
    if (parts.length >= 4) viewBox = { width: parts[2], height: parts[3] };
}
console.log('ViewBox:', viewBox);

// Try polygons first
const polygonRegex = /<polygon[^>]*points="([^"]+)"[^>]*>/g;
let polyCount = 0;
let m;
while ((m = polygonRegex.exec(svgContent)) !== null) polyCount++;
console.log('Polygon count:', polyCount);

// Parse paths
const pathRegex = /<path\b([^>]*)\/?\s*>/g;
const slots = [];
let pathMatch;
while ((pathMatch = pathRegex.exec(svgContent)) !== null) {
    const attrs = pathMatch[1];
    if (/aria-label\s*=/.test(attrs)) { continue; }
    const fillAttr = (attrs.match(/fill="([^"]+)"/) || [])[1] || '';
    const styleAttr = (attrs.match(/style="([^"]+)"/) || [])[1] || '';
    if (fillAttr.toLowerCase() === 'none' || /fill\s*:\s*none/i.test(styleAttr)) { continue; }
    
    const dMatch = attrs.match(/\bd="([^"]+)"/);
    if (!dMatch) continue;
    const d = dMatch[1];
    
    const transformMatch = attrs.match(/transform="([^"]+)"/);
    const transformStr = transformMatch ? transformMatch[1] : null;
    const matrix = parseMatrixTransform(transformStr);
    
    const localVertices = extractPathVertices(d);
    const globalVertices = matrix ? localVertices.map(v => applyMatrix(matrix, v.x, v.y)) : localVertices;
    
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const v of globalVertices) {
        minX = Math.min(minX, v.x); minY = Math.min(minY, v.y);
        maxX = Math.max(maxX, v.x); maxY = Math.max(maxY, v.y);
    }
    const bbox = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
    const area = bbox.width * bbox.height;
    
    slots.push({ vertices: globalVertices.length, bbox: { x: Math.round(bbox.x), y: Math.round(bbox.y), w: Math.round(bbox.width), h: Math.round(bbox.height) }, area: Math.round(area) });
}

console.log(`\nParsed ${slots.length} path slots:`);
slots.forEach((s, i) => {
    console.log(`  Slot ${i}: ${s.vertices} vertices, bbox=(${s.bbox.x},${s.bbox.y},${s.bbox.w}x${s.bbox.h}), area=${s.area}`);
});

// Center detection
const maxArea = Math.max(...slots.map(s => s.area));
const centerIdx = slots.findIndex(s => s.area === maxArea);
console.log(`\nCenter slot: index ${centerIdx} (area=${maxArea})`);
console.log(`Border slots: ${slots.length - 1}`);
console.log(`\nExpected: 22 total slots (1 center + 21 border) for 21 members`);
