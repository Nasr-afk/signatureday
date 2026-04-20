/**
 * Industry-grade server-side variant rendering using Sharp
 * No browser dependencies - pure Node.js image processing
 * Features:
 * - Face-aware cropping via Cloudinary transformations
 * - Compressed output images
 * - Stores results in VariationTemplates collection
 */

import sharp from 'sharp';
import OrderRenderStatus from '../models/OrderRenderStatus.js';
import Order from '../models/orderModel.js';
import VariationTemplate from '../models/VariationTemplate.js';
import Group from '../models/groupModel.js';
import { generateGridVariants } from '../utils/gridVariantGenerator.js';
import { getLayoutForMemberCount, calculateCellPositions } from '../utils/templateLayouts.js';
import { renderHexVariant, getHexCanvasConfig, getHexCellDimensions } from './hexRenderService.js';
import fetch from 'node-fetch';
import { cropBufferToTarget } from '../utils/memberImageCrop.js';
import { uploadCenterVariantBuffer } from './centerVariantStorage.js';

// Configuration
const MAX_CONCURRENT_FETCHES = 15;
const IMAGE_FETCH_TIMEOUT_MS = 30000;
const VARIANT_STEP_TIMEOUT_MS = 90000;
const UPLOAD_TIMEOUT_MS = 240000;

const withTimeout = async (promise, ms, label) => {
  let t;
  const timeout = new Promise((_, reject) => {
    t = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(t);
  }
};

// Output image settings - FULL print resolution.
// Previous 1200×2025 + JPEG85 caused blurry upscaling in downloads/prints.
const OUTPUT_CONFIG = {
  // 8.5" × 11" @ 300 DPI
  small: { width: 2550, height: 3300 },
  large: { width: 2550, height: 3300 },
  format: 'png'
};

/**
 * Get canvas config based on member count
 */
const getCanvasConfig = (memberCount) => {
  if (memberCount >= 24) {
    return OUTPUT_CONFIG.large;
  }
  return OUTPUT_CONFIG.small;
};

/**
 * Apply Cloudinary face-crop transformation to URL
 * Uses Cloudinary's auto-gravity face detection for optimal cropping
 */
const applyFaceCropTransformation = (url, targetWidth, targetHeight, zoomLevel = 0.) => {
  if (!url || url.startsWith('data:')) {
    return url;
  }

  const cloudinaryMatch = url.match(/^(https?:\/\/res\.cloudinary\.com\/[^\/]+\/)(?:image\/upload\/)?(.*)$/);

  if (cloudinaryMatch) {
    const [, baseUrl, imagePath] = cloudinaryMatch;
    const zoom = typeof zoomLevel === 'number' ? zoomLevel : 0.4;
    // Boost quality to q_100 and remove f_auto to ensure maximum fidelity.
    // Sharp will handle the final formatting to PNG.
    const transformation = `c_thumb,g_auto:face,z_${zoom},ar_1:1,w_${targetWidth},h_${targetHeight},q_100`;
    return `${baseUrl}image/upload/${transformation}/${imagePath.replace(/^v\d+\//, '')}`;
  }

  return url;
};

/**
 * Fetch image from URL or data URL, return as Sharp buffer
 * Applies face-crop transformation for Cloudinary URLs
 */
const fetchImageBuffer = async (member, targetWidth = 400, targetHeight = 500, timeout = IMAGE_FETCH_TIMEOUT_MS) => {
  const url = member?.photo;
  if (!url) return null;

  try {
    if (url.startsWith('data:')) {
      const matches = url.match(/^data:image\/\w+;base64,(.+)$/);
      if (!matches) return null;
      const baseBuffer = Buffer.from(matches[1], 'base64');
      return member?.crop ? cropBufferToTarget(baseBuffer, targetWidth, targetHeight, member.crop) : baseBuffer;
    }

    const useCropPipeline = !!member?.crop;
    const transformedUrl = useCropPipeline
      ? url
      : applyFaceCropTransformation(url, targetWidth, targetHeight, member?.zoomLevel);

    // Handle HTTP URLs
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    const response = await fetch(transformedUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'SignatureDay-Renderer/1.0'
      }
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      console.warn(`[SharpRender] Failed to fetch image: ${response.status} ${url.substring(0, 50)}`);
      return null;
    }

    const arrayBuffer = await response.arrayBuffer();
    const baseBuffer = Buffer.from(arrayBuffer);
    return useCropPipeline
      ? cropBufferToTarget(baseBuffer, targetWidth, targetHeight, member.crop)
      : baseBuffer;
  } catch (error) {
    if (error.name === 'AbortError') {
      console.warn(`[SharpRender] Image fetch timeout: ${url.substring(0, 50)}`);
    } else {
      console.warn(`[SharpRender] Image fetch error: ${error.message} - ${url.substring(0, 50)}`);
    }
    return null;
  }
};

/**
 * Create a placeholder image for missing photos
 */
const createPlaceholder = async (width, height, text = '?') => {
  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#e5e7eb"/>
      <text x="50%" y="50%" font-family="Arial, sans-serif" font-size="${Math.min(width, height) / 4}" 
            fill="#9ca3af" text-anchor="middle" dominant-baseline="central">${text}</text>
    </svg>
  `;
  return sharp(Buffer.from(svg)).png().toBuffer();
};

/**
 * Process and resize an image to fit a cell (cover mode)
 */
const processImage = async (imageBuffer, targetWidth, targetHeight) => {
  if (!imageBuffer) {
    return createPlaceholder(targetWidth, targetHeight);
  }

  try {
    return await sharp(imageBuffer).rotate()
      .resize(targetWidth, targetHeight, {
        fit: 'cover',
        position: 'centre'
      })
      .png()
      .toBuffer();
  } catch (error) {
    console.warn(`[SharpRender] Image processing error: ${error.message}`);
    return createPlaceholder(targetWidth, targetHeight);
  }
};

/**
 * Fetch multiple images concurrently with rate limiting
 * Takes a map of memberId -> { width, height } for smart resolution fetching
 */
const fetchImagesWithRateLimit = async (members, memberDimensionsMap, maxConcurrent = MAX_CONCURRENT_FETCHES) => {
  const results = new Map();
  const queue = [...members];

  const processNext = async () => {
    if (queue.length === 0) return;

    const member = queue.shift();
    const memberId = member.id || member.memberRollNumber || `member-${members.indexOf(member)}`;
    const dims = memberDimensionsMap.get(memberId) || { width: 400, height: 400 };
    
    const buffer = await fetchImageBuffer(member, Math.round(dims.width), Math.round(dims.height));
    results.set(memberId, buffer);

    // Process next in queue
    if (queue.length > 0) {
      await processNext();
    }
  };

  // Start concurrent fetches
  const workers = [];
  for (let i = 0; i < Math.min(maxConcurrent, members.length); i++) {
    workers.push(processNext());
  }

  await Promise.all(workers);
  return results;
};

const sameMemberForSwap = (a, b) => {
  if (!a || !b) return false;
  if (a.id != null && b.id != null && String(a.id) === String(b.id)) return true;
  if (a.memberRollNumber && b.memberRollNumber && String(a.memberRollNumber) === String(b.memberRollNumber)) {
    return true;
  }
  if (a.name && b.name && String(a.name).trim() === String(b.name).trim()) return true;
  return false;
};

/**
 * Border slot at centerIndex still uses that linear index in the layout enumerator,
 * but after a center swap variant.members[centerIndex] is the new center face.
 * Use the displaced member (matches order.members[centerIndex] at another index).
 */
const memberForBorderSlot = (order, variant, memberIndex) => {
  if (memberIndex < 0 || memberIndex >= variant.members.length) return null;
  if (memberIndex !== variant.centerIndex) return variant.members[memberIndex];
  const orig = order.members[variant.centerIndex];
  if (!orig) return variant.members[memberIndex];
  const partnerIdx = variant.members.findIndex(
    (m, j) => j !== variant.centerIndex && m && sameMemberForSwap(m, orig)
  );
  return partnerIdx >= 0 ? variant.members[partnerIdx] : variant.members[memberIndex];
};

/**
 * Render a single variant using Sharp with proper template layout
 */
const renderVariantWithSharp = async (order, variant, imageBuffersMap, canvasConfig) => {
  const memberCount = order.members.length;
  const { width: canvasW, height: canvasH } = canvasConfig;

  // Get layout for this member count
  const layout = getLayoutForMemberCount(memberCount);
  const cellPositions = calculateCellPositions(layout, canvasW, canvasH, 2); // Reduced gap for smaller canvas

  // Create base canvas (white background)
  let composite = sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 3,
      background: { r: 255, g: 255, b: 255 }
    }
  });

  const compositeInputs = [];

  // Process each slot in the layout
  for (const cell of cellPositions) {
    let imageBuffer = null;
    let memberId = null;

    if (cell.kind === 'center') {
      // Center cell - use the variant's center member
      const centerMember = variant.centerMember;
      memberId = centerMember.id || centerMember.memberRollNumber;
      imageBuffer = imageBuffersMap.get(memberId);
    } else {
      // Border cell — same index rules as frontend VariantRenderer (displaced at centerIndex)
      const memberIndex = cell.index;
      const member = memberForBorderSlot(order, variant, memberIndex);
      if (member) {
        memberId = member.id || member.memberRollNumber || `member-${memberIndex}`;
        imageBuffer = imageBuffersMap.get(memberId);
      }
    }

    // Process and add to composite
    const processedBuffer = await processImage(imageBuffer, cell.width, cell.height);

    compositeInputs.push({
      input: processedBuffer,
      left: cell.x,
      top: cell.y
    });
  }

  // Composite all images (lossless PNG for print fidelity)
  const outputBuffer = await composite
    .composite(compositeInputs)
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();

  return outputBuffer;
};

/**
 * Upload rendered variant to S3 (or local uploads fallback).
 * This avoids base64-in-DB and keeps full print resolution.
 */
const uploadRenderedVariant = async ({ orderId, variantId, gridType, imageBuffer }) => {
  const contentType = 'image/png';
  const url = await uploadCenterVariantBuffer({
    orderId,
    variantId,
    gridType,
    buffer: imageBuffer,
    contentType,
    ext: 'png',
  });
  return {
    url,
    sizeBytes: imageBuffer.length,
    width: OUTPUT_CONFIG.small.width,
    height: OUTPUT_CONFIG.small.height,
    format: 'png',
  };
};

/**
 * Queue a render job for an order
 */
export const queueOrderRender = async (orderId) => {
  const orderIdStr = String(orderId);

  try {
    let renderStatus = await OrderRenderStatus.findOne({ orderId: orderIdStr });

    if (renderStatus && (renderStatus.status === 'completed' || renderStatus.status === 'processing')) {
      console.log(`[SharpRender] Order ${orderId} already ${renderStatus.status}, skipping`);
      return;
    }

    if (!renderStatus) {
      renderStatus = await OrderRenderStatus.create({
        orderId: orderIdStr,
        status: 'queued',
        totalVariants: 0,
        completedVariants: 0,
        variants: []
      });
    } else {
      await OrderRenderStatus.findByIdAndUpdate(renderStatus._id, {
        status: 'queued',
        error: null,
        completedVariants: 0
      });
    }

    const isObjectId = /^[0-9a-fA-F]{24}$/.test(orderIdStr);
    const order = await Order.findOne(
      isObjectId ? { _id: orderIdStr } : { clientOrderId: orderIdStr }
    ).lean();

    if (!order) {
      throw new Error('Order not found');
    }

    const effectiveOrderId = order.clientOrderId || String(order._id);

    setImmediate(() => {
      processRenderJob(effectiveOrderId, order, renderStatus._id).catch((err) => {
        console.error(`[SharpRender] Background job failed for order ${orderId}:`, err);
      });
    });

  } catch (error) {
    console.error(`[SharpRender] Failed to queue render for order ${orderId}:`, error);
    throw error;
  }
};

/**
 * Process the render job using Sharp
 * Generates BOTH square and hexagonal variants for each order
 * Saves results to VariationTemplates collection
 */
const processRenderJob = async (orderId, order, statusId) => {
  console.log(`[SharpRender] Starting job for order ${orderId} (${order.members.length} members)`);

  try {
    await OrderRenderStatus.findByIdAndUpdate(statusId, { status: 'processing' });

    // Ensure legacy zoomLevel and new crop metadata are populated on order members.
    if (order.groupId && Array.isArray(order.members) && order.members.length > 0) {
      try {
        const group = await Group.findById(order.groupId).lean();
        if (group && Array.isArray(group.members) && group.members.length > 0) {
          const rollToZoom = new Map();
          const idToZoom = new Map();
          const rollToCrop = new Map();
          const idToCrop = new Map();
          for (const gm of group.members) {
            const z = typeof gm.zoomLevel === 'number' ? gm.zoomLevel : undefined;
            if (z != null && gm.memberRollNumber) {
              rollToZoom.set(String(gm.memberRollNumber), z);
            }
            const keyId = gm.id || gm._id || gm.memberRollNumber;
            if (z != null && keyId) {
              idToZoom.set(String(keyId), z);
            }
            if (gm.crop && gm.memberRollNumber) {
              rollToCrop.set(String(gm.memberRollNumber), gm.crop);
            }
            if (gm.crop && keyId) {
              idToCrop.set(String(keyId), gm.crop);
            }
          }

          if (rollToZoom.size > 0 || idToZoom.size > 0 || rollToCrop.size > 0 || idToCrop.size > 0) {
            order.members = order.members.map((m) => {
              const rollKey = m.memberRollNumber ? String(m.memberRollNumber) : undefined;
              const idKey = m.id ? String(m.id) : undefined;
              const fromRoll = rollKey ? rollToZoom.get(rollKey) : undefined;
              const fromId = idKey ? idToZoom.get(idKey) : undefined;
              const cropFromRoll = rollKey ? rollToCrop.get(rollKey) : undefined;
              const cropFromId = idKey ? idToCrop.get(idKey) : undefined;
              const zoomLevel = typeof fromRoll === 'number'
                ? fromRoll
                : (typeof fromId === 'number' ? fromId : (typeof m.zoomLevel === 'number' ? m.zoomLevel : 0.4));
              const crop = m.crop || cropFromRoll || cropFromId;
              return {
                ...m,
                zoomLevel,
                crop,
                cropVersion: crop ? (m.cropVersion || 1) : m.cropVersion || null,
              };
            });
          }
        }
      } catch (zoomErr) {
        console.warn('[SharpRender] Failed to backfill member crop data from group:', zoomErr.message);
      }
    }

    // Generate variants ONLY for the requested grid template
    let squareVariants = [];
    let hexVariants = [];
    const requestedTemplate = order.gridTemplate || 'square';

    if (requestedTemplate === 'square') {
      try {
        squareVariants = generateGridVariants(order, 'square');
        console.log(`[SharpRender] Generated ${squareVariants.length} square variants (requested)`);
      } catch (e) {
        console.warn(`[SharpRender] Could not generate square variants: ${e.message}`);
      }
    } else if (requestedTemplate === 'hexagonal') {
      try {
        hexVariants = generateGridVariants(order, 'hexagonal');
        console.log(`[SharpRender] Generated ${hexVariants.length} hexagonal variants (requested)`);
      } catch (e) {
        console.warn(`[SharpRender] Could not generate hexagonal variants: ${e.message}`);
      }
    }

    const allVariants = [
      ...squareVariants.map(v => ({ ...v, gridType: 'square' })),
      ...hexVariants.map(v => ({ ...v, gridType: 'hexagonal' }))
    ];

    if (allVariants.length === 0) {
      console.log(`[SharpRender] No variants to generate for order ${orderId}`);
      await OrderRenderStatus.findByIdAndUpdate(statusId, {
        status: 'completed',
        totalVariants: 0,
        completedVariants: 0
      });
      return;
    }

    console.log(`[SharpRender] Total variants to render: ${allVariants.length} (${squareVariants.length} square + ${hexVariants.length} hex)`);

    await OrderRenderStatus.findByIdAndUpdate(statusId, {
      totalVariants: allVariants.length,
      variants: allVariants.map(v => ({
        variantId: v.id,
        centerMemberId: v.centerMember.id,
        gridType: v.gridType,
        status: 'pending'
      }))
    });

    // Delete existing variation templates for this order (for re-renders)
    await VariationTemplate.deleteMany({ orderId });

    // ── Setup Layout and Canvas Configs ──────────────────────────────────────
    const memberCount = order.members.length;
    const canvasConfig = getCanvasConfig(memberCount);
    const layout = getLayoutForMemberCount(memberCount);
    const cellPositions = calculateCellPositions(layout, canvasConfig.width, canvasConfig.height, 2);

    // ── Pre-fetch square member images ────────────────────────────────────────
    console.log(`[SharpRender] Calculating required resolutions for ${memberCount} members...`);
    const memberDimensionsMap = new Map();
    
    // Default dimensions for border members
    const borderCell = cellPositions.find(c => c.kind !== 'center') || cellPositions[0];
    const defaultW = borderCell.width;
    const defaultH = borderCell.height;
    
    for (const m of order.members) {
      const mid = m.id || m.memberRollNumber;
      if (mid) {
        memberDimensionsMap.set(String(mid), { width: defaultW, height: defaultH });
      }
    }
    
    // Boost resolution for center members in each variant
    for (const variant of allVariants) {
      if (variant.gridType === 'square') {
        const centerId = String(variant.centerMember.id || variant.centerMember.memberRollNumber);
        const centerCell = cellPositions.find(c => c.kind === 'center') || borderCell;
        
        // We take the maximum needed size across all variants this member occupies the center in
        const current = memberDimensionsMap.get(centerId) || { width: 0, height: 0 };
        memberDimensionsMap.set(centerId, {
          width: Math.max(current.width, centerCell.width),
          height: Math.max(current.height, centerCell.height)
        });
      }
    }

    console.log(`[SharpRender] Fetching images with smart resolution...`);
    const imageBuffersMap = await fetchImagesWithRateLimit(order.members, memberDimensionsMap);
    console.log(`[SharpRender] Fetched ${imageBuffersMap.size} square images`);

    // ── Pre-fetch hex member images at actual hex slot proportions ─────────────
    let hexImageBuffersMap = imageBuffersMap;
    if (hexVariants.length > 0) {
      try {
        console.log(`[SharpRender] Calculating hex dimensions...`);
        const hexData = await parseHexagonSvg(order.members.length);
        const hexMemberDimensionsMap = new Map();
        
        if (hexData) {
          const cfg = getHexCanvasConfig(order.members.length);
          const margin = 20;
          const uniformScale = Math.min((cfg.width - margin * 2) / hexData.viewBox.width, (cfg.height - margin * 2) / hexData.viewBox.height);
          
          for (const m of order.members) {
            const mid = m.id || m.memberRollNumber;
            if (!mid) continue;
            const midStr = String(mid);
            // Find if this member is center in any hex variant
            const isCenterInAny = hexVariants.some(v => String(v.centerMember.id || v.centerMember.memberRollNumber) === midStr);
            const slot = hexData.slots.find(s => (isCenterInAny ? s.isCenter : !s.isCenter)) || hexData.slots[0];
            
            const w = Math.round(slot.bbox.width * uniformScale);
            const h = Math.round(slot.bbox.height * uniformScale);
            hexMemberDimensionsMap.set(midStr, { width: w, height: h });
          }
        }

        console.log(`[SharpRender] Fetching hex images with smart resolution...`);
        hexImageBuffersMap = await fetchImagesWithRateLimit(order.members, hexMemberDimensionsMap);
        console.log(`[SharpRender] Fetched ${hexImageBuffersMap.size} hex images`);
      } catch (hexFetchErr) {
        console.warn('[SharpRender] Could not fetch hex-specific images, falling back to square map:', hexFetchErr.message);
      }
    }

    const results = [];
    const failedVariants = [];
    // Full-res PNG rendering is CPU + memory intensive; keep concurrency low for reliability.
    const CONCURRENT_RENDERS = 1;

    // Process each variant in chunks
    for (let i = 0; i < allVariants.length; i += CONCURRENT_RENDERS) {
      const chunk = allVariants.slice(i, i + CONCURRENT_RENDERS);
      
      await Promise.all(chunk.map(async (variant, chunkIndex) => {
        const originalIndex = i + chunkIndex;
        const variantId = variant.id;
        const gridType = variant.gridType;
          const centerMemberId = variant.centerMember.id || variant.centerMember.memberRollNumber;
        const centerMemberName = variant.centerMember?.name;
          const centerMemberPhoto = variant.centerMember?.photo || '';

        console.log(`[SharpRender] Rendering ${gridType} variant ${originalIndex + 1}/${allVariants.length}: ${variantId} (center: ${centerMemberName})`);

        try {
          // Render with appropriate service based on grid type
          let imageBuffer;
          if (gridType === 'hexagonal') {
            const hexCanvasConfig = getHexCanvasConfig(order.members.length);
            imageBuffer = await withTimeout(
              renderHexVariant(order, variant, hexImageBuffersMap, hexCanvasConfig),
              VARIANT_STEP_TIMEOUT_MS,
              `renderHexVariant(${variantId})`
            );
          } else {
            imageBuffer = await withTimeout(
              renderVariantWithSharp(order, variant, imageBuffersMap, canvasConfig),
              VARIANT_STEP_TIMEOUT_MS,
              `renderVariantWithSharp(${variantId})`
            );
          }

          // NOTE: We still render variants for templates/preview (VariationTemplate),
          // but Order.centerVariantImages must store the ORIGINAL member photo URL (S3),
          // never a base64/data URL rendered output.
          const uploadResult = await withTimeout(
            uploadRenderedVariant({ orderId, variantId, gridType, imageBuffer }),
            UPLOAD_TIMEOUT_MS,
            `uploadRenderedVariant(${variantId})`
          );

          // Upsert so overlapping re-renders cannot E11000 on unique (orderId, variantId)
          await withTimeout(
            VariationTemplate.findOneAndUpdate(
              { orderId, variantId },
              {
                $set: {
                  orderId,
                  variantId,
                  gridType,
                  centerMemberId,
                  centerMemberName,
                  imageUrl: uploadResult.url,
                  width: uploadResult.width,
                  height: uploadResult.height,
                  sizeBytes: uploadResult.sizeBytes || imageBuffer.length,
                  format: uploadResult.format || 'png',
                  status: 'completed',
                  error: null,
                },
              },
              { upsert: true, new: true }
            ),
            VARIANT_STEP_TIMEOUT_MS,
            `VariationTemplate.upsert(${variantId})`
          );

          // Update render status
          await withTimeout(OrderRenderStatus.updateOne(
            { _id: statusId, "variants.variantId": variantId },
            {
              $set: {
                "variants.$.status": 'completed',
                // Store member photo URL in status as well (avoid base64 in DB)
                "variants.$.imageUrl": centerMemberPhoto || uploadResult.url,
                "variants.$.centerMemberName": centerMemberName
              },
              $inc: { completedVariants: 1 }
            }
          ), VARIANT_STEP_TIMEOUT_MS, `OrderRenderStatus.updateOne(${variantId})`);

          results.push({ variantId, imageUrl: centerMemberPhoto, centerMemberName, gridType });
          console.log(`[SharpRender] Completed ${gridType} variant ${variantId} (${Math.round(imageBuffer.length / 1024)}KB)`);

        } catch (variantError) {
          console.error(`[SharpRender] Failed ${gridType} variant ${variantId}:`, variantError.message);
          failedVariants.push({ variantId, gridType, error: variantError.message });

          await VariationTemplate.findOneAndUpdate(
            { orderId, variantId },
            {
              $set: {
                orderId,
                variantId,
                gridType,
                centerMemberId,
                centerMemberName,
                imageUrl: '',
                status: 'failed',
                error: variantError.message,
              },
            },
            { upsert: true, new: true }
          );

          await OrderRenderStatus.updateOne(
            { _id: statusId, "variants.variantId": variantId },
            { $set: { "variants.$.status": 'failed', "variants.$.error": variantError.message } }
          );
        }
      }));
    }

    const allFailed = failedVariants.length === allVariants.length;
    const finalStatus = allFailed ? 'failed' : 'completed';

    await OrderRenderStatus.findByIdAndUpdate(statusId, {
      status: finalStatus,
      completedVariants: results.length,
      error: failedVariants.length > 0 ? `${failedVariants.length} variants failed` : null
    });

    // Update Order.centerVariantImages for backward compatibility (include gridType)
    if (results.length > 0) {
      const centerVariantImages = results.map(r => ({
        variantId: r.variantId,
        imageUrl: r.imageUrl,
        centerMemberName: r.centerMemberName,
        gridType: r.gridType
      }));

      await Order.findOneAndUpdate(
        { clientOrderId: orderId },
        { $set: { centerVariantImages } }
      );
    }

    console.log(`[SharpRender] Job ${finalStatus} for order ${orderId}: ${results.length}/${allVariants.length} variants (${squareVariants.length} square, ${hexVariants.length} hex)`);

  } catch (error) {
    console.error(`[SharpRender] Job failed for order ${orderId}:`, error);

    await OrderRenderStatus.findByIdAndUpdate(statusId, {
      status: 'failed',
      error: error.message
    });
  }
};

/**
 * Get variation templates for an order from the database
 */
export const getVariationTemplates = async (orderId) => {
  return VariationTemplate.find({ orderId, status: 'completed' }).lean();
};
