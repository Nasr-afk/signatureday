import React, { useEffect, useMemo, useRef } from 'react';
import html2canvas from 'html2canvas';
import { Order } from '@/types/admin';
import { GridVariant } from '@/utils/gridVariantGenerator';
import { SquareVariantLivePreview } from './SquareVariantLivePreview';

interface SquareVariantGridRendererProps {
  order: Order;
  variant: GridVariant;
  onRendered: (variantId: string, dataUrl: string) => void;
}

export const SquareVariantGridRenderer: React.FC<SquareVariantGridRendererProps> = ({
  order,
  variant,
  onRendered,
}) => {
  const captureRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;

    const capture = async () => {
      try {
        // Larger templates need more time for lazy-loaded images before capture (same pipeline as ≤23 grids).
        const settleMs = order.members.length > 23 ? 900 : 300;
        await new Promise((resolve) => setTimeout(resolve, settleMs));
        if (!captureRef.current || cancelled) return;

        const canvas = await html2canvas(captureRef.current, {
          backgroundColor: '#ffffff',
          scale: 2,
          useCORS: true,
          logging: false,
        });

        if (cancelled) return;
        onRendered(variant.id, canvas.toDataURL('image/png'));
      } catch (error) {
        console.error('[SquareVariantGridRenderer] Failed to render variant', variant.id, error);
        if (!cancelled) onRendered(variant.id, '');
      }
    };

    capture();
    return () => {
      cancelled = true;
    };
  }, [variant.id, onRendered]);

  return (
    <div
      style={{
        position: 'fixed',
        left: '-10000px',
        top: 0,
        width: '720px',
        background: '#ffffff',
        padding: '24px',
        zIndex: -1,
      }}
    >
      <div ref={captureRef} style={{ width: '672px', background: '#ffffff' }}>
        <SquareVariantLivePreview
          order={order}
          variant={variant}
          size="large"
          // Render pipeline (html2canvas) should use high-res sources too.
          imageTargetPxOverride={1400}
        />
      </div>
    </div>
  );
};
