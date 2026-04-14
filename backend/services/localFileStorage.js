import fs from 'fs/promises';
import path from 'path';

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');

const sanitizeSegment = (value) =>
  String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9/_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-/]+|[-/]+$/g, '');

export const buildLocalMemberPhotoPath = ({ groupId, originalName }) => {
  const extMatch = String(originalName || '').match(/\.([a-zA-Z0-9]+)$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
  const safeGroupId = sanitizeSegment(groupId) || 'group';
  const timestamp = Date.now();
  const random = Math.random().toString(36).slice(2, 10);
  return path.join('member-photos', safeGroupId, `${timestamp}-${random}.${ext}`);
};

export const saveBufferLocally = async ({ relativePath, buffer }) => {
  const fullPath = path.join(UPLOADS_ROOT, relativePath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);
  return fullPath;
};

export const getLocalUploadUrl = (req, relativePath) => {
  const normalized = String(relativePath).replace(/\\/g, '/');
  return `${req.protocol}://${req.get('host')}/uploads/${normalized}`;
};

export const getStaticUploadUrl = (relativePath) => {
  const normalized = String(relativePath).replace(/\\/g, '/').replace(/^\/+/, '');
  return `/uploads/${normalized}`;
};

export const buildLocalCenterVariantPath = ({ orderId, variantId, ext = 'png', gridType }) => {
  const safeOrderId = sanitizeSegment(orderId) || 'order';
  const safeVariantId = sanitizeSegment(variantId) || 'variant';
  const safeGrid = gridType ? sanitizeSegment(gridType) : '';
  const folder = safeGrid ? path.join('center-variants', safeOrderId, safeGrid) : path.join('center-variants', safeOrderId);
  const safeExt = String(ext || 'png').replace(/^\./, '');
  return path.join(folder, `${safeVariantId}.${safeExt}`);
};
