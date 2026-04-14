import React from 'react';
import { createRoot } from 'react-dom/client';
import html2canvas from 'html2canvas';
import { Order } from '@/types/admin';
import { GridVariant } from '@/utils/gridVariantGenerator';
import { SquareVariantLivePreview } from './SquareVariantLivePreview';

export async function renderSquareVariantPreviewToDataUrl(
  order: Order,
  variant: GridVariant,
): Promise<string> {
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = '900px';
  host.style.background = '#ffffff';
  host.style.padding = '24px';
  host.style.zIndex = '-1';
  document.body.appendChild(host);

  const root = createRoot(host);

  try {
    root.render(
      <div
        style={{
          width: '840px',
          aspectRatio: '21 / 27.5',
          overflow: 'hidden',
          background: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: '16px',
        }}
      >
        <div
          style={{
            transform: 'scale(1.45)',
            transformOrigin: 'center center',
            display: 'inline-block',
          }}
        >
          <SquareVariantLivePreview
            order={order}
            variant={variant}
            size="large"
            // Export/print: request high-res photos (avoid upscaling 288px thumbs).
            imageTargetPxOverride={1400}
            mirrorFooterName
          />
        </div>
      </div>
    );

    await new Promise((resolve) => setTimeout(resolve, 1500));

    const target = host.firstElementChild as HTMLElement | null;
    if (!target) {
      throw new Error('Square variant export did not render');
    }

    const canvas = await html2canvas(target, {
      backgroundColor: '#ffffff',
      scale: 3,
      useCORS: true,
      logging: false,
    });

    return canvas.toDataURL('image/png');
  } finally {
    root.unmount();
    host.remove();
  }
}
