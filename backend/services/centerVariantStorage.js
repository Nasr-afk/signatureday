import { buildCenterVariantKey, uploadBufferToS3 } from './s3Storage.js';
import {
  buildLocalCenterVariantPath,
  saveBufferLocally,
  getLocalUploadUrl,
  getStaticUploadUrl,
} from './localFileStorage.js';

/**
 * Parse a data URL from canvas / puppeteer into a buffer and MIME type.
 */
export function parseDataUrlImageBuffer(dataUrl) {
  const s = String(dataUrl);
  const m = s.match(/^data:([^;,]+)(?:;[^;,]*)?;base64,(.+)$/);
  if (!m) throw new Error('Invalid image data URL');
  const contentType = m[1].trim() || 'image/png';
  const buffer = Buffer.from(m[2], 'base64');
  let ext = 'png';
  if (/jpe?g/i.test(contentType)) ext = 'jpg';
  else if (/webp/i.test(contentType)) ext = 'webp';
  return { buffer, contentType, ext };
}

/**
 * Upload a center-variant image to S3, or fall back to local uploads/ when S3 is not configured.
 * @param {object} opts
 * @param {string} opts.orderId
 * @param {string} opts.variantId
 * @param {Buffer} opts.buffer
 * @param {string} opts.contentType
 * @param {string} [opts.ext]
 * @param {string} [opts.gridType] — e.g. square | hexagonal (S3 key organization)
 * @param {import('express').Request} [opts.req] — if present, local URL uses request host
 */
export async function uploadCenterVariantBuffer({
  orderId,
  variantId,
  buffer,
  contentType,
  ext: extOpt,
  gridType,
  req,
}) {
  const ext =
    extOpt ||
    (String(contentType).includes('jpeg') || String(contentType).includes('jpg')
      ? 'jpg'
      : String(contentType).includes('webp')
        ? 'webp'
        : 'png');

  const key = buildCenterVariantKey({ orderId, variantId, ext, gridType });

  try {
    const r = await uploadBufferToS3({ key, buffer, contentType });
    return r.url;
  } catch (e) {
    console.warn('[centerVariantStorage] S3 upload failed, using local storage:', e.message);
    const relativePath = buildLocalCenterVariantPath({ orderId, variantId, ext, gridType });
    await saveBufferLocally({ relativePath, buffer });
    if (req && typeof req.protocol === 'string' && typeof req.get === 'function') {
      return getLocalUploadUrl(req, relativePath);
    }
    return getStaticUploadUrl(relativePath);
  }
}
