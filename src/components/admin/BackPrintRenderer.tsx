import React, { useEffect, useRef } from 'react';
import { Order } from '@/types/admin';
import {
  generateRollCardElements,
  drawRollCardToCanvas,
  drawSvceBackPrintToCanvas,
  ensureRollCardFontsLoaded,
  resolveSvceBackPrint,
} from '@/utils/rollCardRenderer';
import { addDpiToPng } from '@/utils/pngDpi';

interface BackPrintRendererProps {
  order: Order;
  member: any;
  onRendered: (memberId: string, dataUrl: string) => void;
}

export const BackPrintRenderer: React.FC<BackPrintRendererProps> = ({
  order,
  member,
  onRendered,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const render = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // 300 DPI: 8.5" x 11.5" = 2550 x 3450 px
      const CANVAS_DPI = 300;
      const width = 2550;
      const height = 3450;
      canvas.width = width;
      canvas.height = height;

      try {
        await ensureRollCardFontsLoaded();
        const svce = resolveSvceBackPrint(order);
        if (svce.useSvce) {
          await drawSvceBackPrintToCanvas(
            ctx,
            width,
            height,
            member,
            { groupLabel: svce.groupLabel, passYearLine: svce.passYearLine },
            CANVAS_DPI
          );
        } else {
          const elements = generateRollCardElements(order, member, { width, height }, CANVAS_DPI);
          drawRollCardToCanvas(ctx, width, height, elements, member.size);
        }

        // Export as Blob, add DPI metadata, then convert to Data URL
        canvas.toBlob(async (blob) => {
          if (blob) {
            try {
              const dpiBlob = await addDpiToPng(blob, 300);
              const reader = new FileReader();
              reader.onloadend = () => {
                onRendered(member.id, reader.result as string);
              };
              reader.readAsDataURL(dpiBlob);
            } catch (err) {
              console.error('DPI injection failed, falling back to standard export', err);
              onRendered(member.id, canvas.toDataURL('image/png', 1.0));
            }
          }
        }, 'image/png', 1.0);
      } catch (err) {
        console.error('Error rendering back print:', err);
      }
    };

    render();
  }, [order, member, onRendered]);

  return (
    <canvas 
      ref={canvasRef} 
      style={{ display: 'none' }} 
      width={2550} 
      height={3600} 
    />
  );
};
