import * as React from 'react';
import { MdOutlineCloudUpload } from 'react-icons/md';

export type MobileCenterOverlayProps = {
  onUploadClick?: () => void;
  onZoomLevelUpdate?: (zoom: number) => void;
  currentZoom?: number;
  /** True when the grid already shows a preview photo (e.g. from form upload). */
  hasPhoto?: boolean;
};

export function MobileCenterOverlay({
  onUploadClick,
  hasPhoto,
}: MobileCenterOverlayProps) {
  const [isMobile, setIsMobile] = React.useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 768px)').matches;
  });

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 768px)');
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  const rootRef = React.useRef<HTMLDivElement | null>(null);

  const stopPropagationOnly = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const openPicker = (e: React.SyntheticEvent) => {
    stopPropagationOnly(e);
    onUploadClick?.();
  };

  if (!isMobile) return null;

  return (
    <div ref={rootRef} className="relative h-full w-full min-h-0 overflow-hidden pointer-events-none">
      {/* Mobile-only upload affordance. Uses existing desktop upload pipeline via onUploadClick. */}
      {!hasPhoto ? (
        <>
          <button
            type="button"
            onClick={openPicker}
            onTouchStart={stopPropagationOnly}
            className="absolute inset-0 z-[1] grid place-items-center pointer-events-auto"
            aria-label="Upload image"
          >
            <div className="grid place-items-center rounded-full bg-black/40 backdrop-blur-sm w-14 h-14">
              <MdOutlineCloudUpload className="text-white" size={26} />
            </div>
          </button>
        </>
      ) : null}

      {/* After upload, allow tap to re-open picker (desktop flow). */}
      {hasPhoto ? (
        <button
          type="button"
          onClick={openPicker}
          onTouchStart={stopPropagationOnly}
          className="absolute inset-0 z-[2] pointer-events-auto"
          aria-label="Change image"
        />
      ) : null}
    </div>
  );
}
