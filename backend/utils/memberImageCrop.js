import sharp from 'sharp';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const normalizeCrop = (crop = {}) => {
  const rawScale = Number(crop?.scale);
  const rawX = Number(crop?.x);
  const rawY = Number(crop?.y);

  return {
    x: Number.isFinite(rawX) ? clamp(rawX, -1, 1) : 0,
    y: Number.isFinite(rawY) ? clamp(rawY, -1, 1) : 0,
    scale: Number.isFinite(rawScale) ? clamp(rawScale, 1, 3) : 1,
  };
};

export const computeCropRect = ({ sourceWidth, sourceHeight, targetWidth, targetHeight, crop }) => {
  if (!sourceWidth || !sourceHeight || !targetWidth || !targetHeight) {
    return null;
  }

  const safeCrop = normalizeCrop(crop);
  const targetAspect = targetWidth / targetHeight;
  const sourceAspect = sourceWidth / sourceHeight;

  let baseWidth;
  let baseHeight;

  if (sourceAspect > targetAspect) {
    baseHeight = sourceHeight;
    baseWidth = Math.round(baseHeight * targetAspect);
  } else {
    baseWidth = sourceWidth;
    baseHeight = Math.round(baseWidth / targetAspect);
  }

  const cropWidth = Math.max(1, Math.round(baseWidth / safeCrop.scale));
  const cropHeight = Math.max(1, Math.round(baseHeight / safeCrop.scale));

  const maxOffsetX = Math.max(0, sourceWidth - cropWidth);
  const maxOffsetY = Math.max(0, sourceHeight - cropHeight);

  const left = Math.round((maxOffsetX / 2) * (safeCrop.x + 1));
  const top = Math.round((maxOffsetY / 2) * (safeCrop.y + 1));

  return {
    left: clamp(left, 0, Math.max(0, sourceWidth - cropWidth)),
    top: clamp(top, 0, Math.max(0, sourceHeight - cropHeight)),
    width: cropWidth,
    height: cropHeight,
  };
};

export const cropBufferToTarget = async (inputBuffer, targetWidth, targetHeight, crop) => {
  if (!inputBuffer) return null;

  try {
    const image = sharp(inputBuffer, { failOn: 'none' }).rotate();
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height) {
      return inputBuffer;
    }

    const rect = computeCropRect({
      sourceWidth: metadata.width,
      sourceHeight: metadata.height,
      targetWidth,
      targetHeight,
      crop,
    });

    if (!rect) return inputBuffer;

    return await image
      .extract(rect)
      .resize(targetWidth, targetHeight, {
        fit: 'fill',
      })
      .jpeg({ quality: 90 })
      .toBuffer();
  } catch (error) {
    console.warn('[MemberCrop] Failed to crop image buffer:', error.message);
    return inputBuffer;
  }
};
