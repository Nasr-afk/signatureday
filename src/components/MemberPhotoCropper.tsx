import React from 'react';
import { Slider } from '@/components/ui/slider';
import type { GridTemplate, MemberCrop } from '@/context/CollageContext';
import { DEFAULT_MEMBER_CROP, normalizeMemberCrop } from '@/lib/memberImageCrop';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

interface MemberPhotoCropperProps {
  imageUrl: string;
  crop?: Partial<MemberCrop> | null;
  shape?: GridTemplate;
  disabled?: boolean;
  onChange: (crop: MemberCrop) => void;
}

export const MemberPhotoCropper: React.FC<MemberPhotoCropperProps> = ({
  imageUrl,
  crop,
  shape = 'square',
  disabled = false,
  onChange,
}) => {
  const safeCrop = React.useMemo(() => normalizeMemberCrop(crop), [crop]);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const imageRef = React.useRef<HTMLImageElement | null>(null);
  const dragStateRef = React.useRef<{
    startX: number;
    startY: number;
    startCrop: MemberCrop;
  } | null>(null);

  const emitCrop = React.useCallback((nextCrop: Partial<MemberCrop>) => {
    onChange(normalizeMemberCrop({ ...safeCrop, ...nextCrop }));
  }, [onChange, safeCrop]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    dragStateRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      startCrop: safeCrop,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !dragStateRef.current || !containerRef.current || !imageRef.current) return;

    const bounds = containerRef.current.getBoundingClientRect();
    const image = imageRef.current;
    const frameAspect = bounds.width / bounds.height;
    const imageAspect = image.naturalWidth / image.naturalHeight || 1;

    let baseWidth = bounds.width;
    let baseHeight = bounds.height;
    if (imageAspect > frameAspect) {
      baseHeight = bounds.height;
      baseWidth = bounds.height * imageAspect;
    } else {
      baseWidth = bounds.width;
      baseHeight = bounds.width / imageAspect;
    }

    const scaledWidth = baseWidth * safeCrop.scale;
    const scaledHeight = baseHeight * safeCrop.scale;
    const maxMoveX = Math.max(1, (scaledWidth - bounds.width) / 2);
    const maxMoveY = Math.max(1, (scaledHeight - bounds.height) / 2);
    const deltaX = event.clientX - dragStateRef.current.startX;
    const deltaY = event.clientY - dragStateRef.current.startY;

    emitCrop({
      x: dragStateRef.current.startCrop.x - deltaX / maxMoveX,
      y: dragStateRef.current.startCrop.y - deltaY / maxMoveY,
    });
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragStateRef.current = null;
  };

  const shapeClass = shape === 'hexagonal'
    ? '[clip-path:polygon(25%_6.7%,75%_6.7%,100%_50%,75%_93.3%,25%_93.3%,0_50%)]'
    : 'rounded-2xl';

  const imageStyle: React.CSSProperties = {
    transform: `translate(${(-safeCrop.x) * 50}%, ${(-safeCrop.y) * 50}%) scale(${safeCrop.scale})`,
    transformOrigin: 'center center',
  };

  return (
    <div className="space-y-3">
      <div
        ref={containerRef}
        className={`relative mx-auto aspect-square w-full max-w-[320px] overflow-hidden bg-slate-100 shadow-inner select-none touch-none ${shapeClass}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <img
          ref={imageRef}
          src={imageUrl}
          alt="Crop preview"
          className="absolute inset-0 h-full w-full object-cover pointer-events-none"
          style={imageStyle}
          draggable={false}
        />
        <div className="absolute inset-0 border border-white/70 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.5)]" />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-gray-500">
          <span>Move photo by dragging</span>
          <button
            type="button"
            className="text-purple-600 hover:text-purple-700 disabled:text-gray-400"
            onClick={() => onChange(DEFAULT_MEMBER_CROP)}
            disabled={disabled}
          >
            Reset
          </button>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Image Size</span>
            <span className="text-xs text-gray-500">{safeCrop.scale.toFixed(2)}x</span>
          </div>
          <Slider
            value={[safeCrop.scale]}
            onValueChange={(value) => emitCrop({ scale: clamp(value[0] || 1, 1, 3) })}
            min={1}
            max={3}
            step={0.05}
            disabled={disabled}
          />
        </div>
      </div>
    </div>
  );
};
