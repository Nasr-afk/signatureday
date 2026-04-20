import React, { useState, useCallback, useEffect, useRef } from 'react';
import Cropper from 'react-easy-crop';
import type { Point, Area } from 'react-easy-crop';
import { Slider } from '@/components/ui/slider';
import type { GridTemplate, MemberCrop } from '@/context/CollageContext';
import { 
  DEFAULT_MEMBER_CROP, 
  normalizeMemberCrop, 
  convertMemberCropToEasyCrop, 
  convertEasyCropToMemberCrop 
} from '@/lib/memberImageCrop';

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
  
  const [internalCrop, setInternalCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(safeCrop.scale);
  const [imageDimensions, setImageDimensions] = useState<{ width: number; height: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerDimensions, setContainerDimensions] = useState<{ width: number; height: number } | null>(null);

  // Sync initial crop from props when imageUrl changes or after media load
  // But ONLY once or when reset to avoid feedback loops
  useEffect(() => {
    if (imageDimensions && containerDimensions) {
      const easyCrop = convertMemberCropToEasyCrop({
        memberCrop: safeCrop,
        imageDimensions,
        containerDimensions,
      });
      setInternalCrop(easyCrop);
      setZoom(safeCrop.scale);
    }
  }, [imageUrl, imageDimensions, containerDimensions]);

  // Handle manual reset
  useEffect(() => {
    if (safeCrop.x === 0 && safeCrop.y === 0 && safeCrop.scale === 1 && imageDimensions && containerDimensions) {
      setInternalCrop({ x: 0, y: 0 });
      setZoom(1);
    }
  }, [safeCrop.x, safeCrop.y, safeCrop.scale, imageDimensions, containerDimensions]);

  const onMediaLoaded = (mediaSize: { width: number; height: number }) => {
    setImageDimensions(mediaSize);
    if (containerRef.current) {
      setContainerDimensions({
        width: containerRef.current.offsetWidth,
        height: containerRef.current.offsetHeight,
      });
    }
  };

  const onCropComplete = useCallback((_croppedArea: Area, _croppedAreaPixels: Area) => {
    if (imageDimensions && containerDimensions) {
      const nextMemberCrop = convertEasyCropToMemberCrop({
        crop: internalCrop,
        zoom,
        imageDimensions,
        containerDimensions,
      });
      // Prevent redundant updates if values are nearly identical
      if (
        Math.abs(nextMemberCrop.x - safeCrop.x) > 0.001 ||
        Math.abs(nextMemberCrop.y - safeCrop.y) > 0.001 ||
        Math.abs(nextMemberCrop.scale - safeCrop.scale) > 0.001
      ) {
        onChange(nextMemberCrop);
      }
    }
  }, [internalCrop, zoom, imageDimensions, containerDimensions, onChange, safeCrop]);

  const shapeClass = shape === 'hexagonal'
    ? '[clip-path:polygon(25%_6.7%,75%_6.7%,100%_50%,75%_93.3%,25%_93.3%,0_50%)]'
    : 'rounded-2xl';

  return (
    <div className="space-y-4">
      <div
        ref={containerRef}
        className={`relative mx-auto aspect-square w-full max-w-[320px] overflow-hidden bg-[#1a1a1a] shadow-2xl select-none touch-none border-4 border-white/10 ${shapeClass}`}
      >
        <Cropper
          image={imageUrl}
          crop={internalCrop}
          zoom={zoom}
          aspect={1}
          onCropChange={setInternalCrop}
          onZoomChange={setZoom}
          onCropComplete={onCropComplete}
          onMediaLoaded={onMediaLoaded}
          showGrid={true}
          classes={{
            containerClassName: "bg-[#1a1a1a]",
            mediaClassName: "cursor-move",
            cropAreaClassName: "border-white/50",
          }}
          disabled={disabled}
        />
        {/* Subtle inner shadow for depth */}
        <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_80px_rgba(0,0,0,0.5)]" />
      </div>

      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xl shadow-slate-200/50 space-y-5">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-slate-800">Adjust Photo</h4>
            <p className="text-[11px] text-slate-400 font-medium uppercase tracking-tight">Drag to move • Slider to zoom</p>
          </div>
          <div className="flex flex-col items-end">
            <span className="text-[10px] font-bold text-purple-500 uppercase">Zoom</span>
            <span className="text-sm font-mono font-bold text-slate-700">{zoom.toFixed(2)}x</span>
          </div>
        </div>
        
        <div className="px-1 py-2">
          <Slider
            value={[zoom]}
            onValueChange={(value) => setZoom(value[0] || 1)}
            min={1}
            max={3}
            step={0.01}
            disabled={disabled}
            className="cursor-pointer"
          />
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-slate-100 mt-2">
           <div className="flex items-center gap-2">
             <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
             <p className="text-[11px] font-medium text-slate-500">Perfectly centered</p>
           </div>
           <button
            type="button"
            className="text-[11px] font-bold text-purple-600 hover:text-purple-700 transition-all uppercase tracking-wider hover:underline underline-offset-4 disabled:text-slate-300"
            onClick={() => onChange(DEFAULT_MEMBER_CROP)}
            disabled={disabled}
          >
            Reset All
          </button>
        </div>
      </div>
    </div>
  );
};

