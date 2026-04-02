import type { MemberCrop } from '@/context/CollageContext';
import { BACKEND_URL } from '@/lib/api';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const DEFAULT_MEMBER_CROP: MemberCrop = {
  x: 0,
  y: 0,
  scale: 1,
};

export const normalizeMemberCrop = (crop?: Partial<MemberCrop> | null): MemberCrop => ({
  x: Number.isFinite(crop?.x) ? clamp(Number(crop?.x), -1, 1) : 0,
  y: Number.isFinite(crop?.y) ? clamp(Number(crop?.y), -1, 1) : 0,
  scale: Number.isFinite(crop?.scale) ? clamp(Number(crop?.scale), 1, 3) : 1,
});

export const loadImageElement = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to load image'));
    image.src = src;
  });

export const drawMemberCropToCanvas = async ({
  src,
  crop,
  width,
  height,
}: {
  src: string;
  crop?: Partial<MemberCrop> | null;
  width: number;
  height: number;
}) => {
  const image = await loadImageElement(src);
  const safeCrop = normalizeMemberCrop(crop);
  const imageAspect = image.naturalWidth / image.naturalHeight;
  const frameAspect = width / height;

  let baseWidth = width;
  let baseHeight = height;

  if (imageAspect > frameAspect) {
    baseHeight = height;
    baseWidth = height * imageAspect;
  } else {
    baseWidth = width;
    baseHeight = width / imageAspect;
  }

  const drawWidth = baseWidth * safeCrop.scale;
  const drawHeight = baseHeight * safeCrop.scale;
  const maxOffsetX = Math.max(0, drawWidth - width) / 2;
  const maxOffsetY = Math.max(0, drawHeight - height) / 2;
  const offsetX = maxOffsetX * safeCrop.x;
  const offsetY = maxOffsetY * safeCrop.y;
  const left = (width - drawWidth) / 2 - offsetX;
  const top = (height - drawHeight) / 2 - offsetY;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas context unavailable');
  }

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(image, left, top, drawWidth, drawHeight);
  return canvas;
};

export const renderMemberCropDataUrl = async ({
  src,
  crop,
  width,
  height,
}: {
  src: string;
  crop?: Partial<MemberCrop> | null;
  width: number;
  height: number;
}) => {
  const canvas = await drawMemberCropToCanvas({ src, crop, width, height });
  return canvas.toDataURL('image/jpeg', 0.92);
};

export const buildMemberCropPreviewUrl = ({
  src,
  crop,
  width,
  height,
}: {
  src: string;
  crop?: Partial<MemberCrop> | null;
  width: number;
  height: number;
}) => {
  const safeCrop = normalizeMemberCrop(crop);
  const url = new URL('/api/groups/preview-image', BACKEND_URL || window.location.origin);
  url.searchParams.set('src', src);
  url.searchParams.set('x', String(safeCrop.x));
  url.searchParams.set('y', String(safeCrop.y));
  url.searchParams.set('scale', String(safeCrop.scale));
  url.searchParams.set('w', String(width));
  url.searchParams.set('h', String(height));
  return url.toString();
};
