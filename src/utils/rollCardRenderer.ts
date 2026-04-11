import { Order } from '@/types/admin';
import { CanvasElement } from '@/types/canvas';

/** Condensed display font for jersey-style back prints (loaded via index.html Google Fonts). */
export const ROLL_CARD_FONT_FAMILY = 'Oswald, sans-serif';

/**
 * Ensures Oswald is ready before canvas draw/export (avoids fallback to Arial in PNGs).
 */
export function ensureRollCardFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  return Promise.all([
    document.fonts.load(`500 200px Oswald`),
    document.fonts.load(`600 200px Oswald`),
    document.fonts.load(`700 200px Oswald`),
  ])
    .then(() => undefined)
    .catch(() => undefined);
}

/** Max horizontal scale when shrink-fitting long roll text (≥ final sx for jersey numbers). */
export const ROLL_NUMBER_SX_FIT_MAX = 1.34;

/**
 * Fill factor for jersey-style numbers: tall, dominant, like athletic back prints.
 * Higher = number uses more of the roll cell height.
 */
export const ROLL_NUMBER_VERTICAL_FILL = 0.91;

/** Allow strong vertical emphasis (tall narrow digits); capped to avoid extreme raster stretch. */
export const ROLL_NUMBER_SY_MAX = 2.92;

/**
 * Athletic jersey look: tall relative to width (~reference mockups). Horizontal scale stays modest
 * so digits stay narrow; vertical scale does the heavy lifting.
 */
export function computeRollHorizontalScale(sy: number): number {
  const W_MIN = 1.06;
  const W_MAX = ROLL_NUMBER_SX_FIT_MAX;
  if (sy >= 1.06) {
    return Math.max(W_MIN, Math.min(W_MAX, 0.36 * sy + 0.14));
  }
  return 1.1;
}

/**
 * Gap between the bottom of the name block and the batch line (if any) / roll number,
 * as a fraction of the name’s font size (~uppercase cap height). Reference jerseys use
 * about half a letter — default 0.48. Lower = tighter (e.g. 0.38); higher = more space.
 */
export const ROLL_CARD_GAP_NAME_TO_ROLL_RATIO = 0.36;

/**
 * Extra space between batch line bottom and roll number (when batch is shown).
 * Scaled by `s`; also tied to batch font size so tall glyphs don’t collide with the digit.
 */
export const ROLL_CARD_GAP_BATCH_TO_ROLL_MIN = 28;
export const ROLL_CARD_GAP_BATCH_TO_ROLL_RATIO = 0.55; // fraction of batch font size

/** Remove class/batch tokens like "Cs 23-26" from the line between name and roll (matches order description cleanup). */
export function sanitizeBackPrintBatchLabel(raw: string | undefined | null): string {
  if (raw == null) return '';
  let s = String(raw)
    .replace(/\b[Cc][Ss]\s*23\s*[-–]\s*26\b/gi, '')
    .replace(/\b[Cc][Ss]\s*23\s*26\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return s;
}

export const generateRollCardElements = (
  order: Order,
  member: any,
  canvasSize: { width: number; height: number },
  CANVAS_DPI: number = 300
): CanvasElement[] => {
  const cw = canvasSize.width;
  const ch = canvasSize.height;
  const s = CANVAS_DPI / 96; // 300 DPI scale from 96-DPI design values
  const marginH = Math.round(48 * s);
  const fullW = cw - 2 * marginH;
  const ts = Date.now();
  
  const nameId = `el-name-${member.id}-${ts}`;
  const rollId = `el-roll-${member.id}-${ts}`;
  const groupId = `el-group-${member.id}-${ts}`;
  
  // Name logic
  const nameY = Math.round(72 * s);
  const rawName = (member.name || 'Name').trim() || 'Name';
  const parts = rawName.split(/\s+/);
  
  let lines: string[] = [];
  let currentLine = '';
  const maxCharsPerLine = 16; 
  
  for (const part of parts) {
    if (!currentLine) {
      currentLine = part;
    } else if (currentLine.length + 1 + part.length <= maxCharsPerLine) {
      currentLine += ' ' + part;
    } else {
      lines.push(currentLine);
      currentLine = part;
    }
  }
  if (currentLine) lines.push(currentLine);
  
  if (lines.length === 2 && parts.length > 2) {
     let bestSplit = 1;
     let minDiff = Infinity;
     for (let i = 1; i < parts.length; i++) {
         const l1 = parts.slice(0, i).join(' ').length;
         const l2 = parts.slice(i).join(' ').length;
         const diff = Math.abs(l1 - l2);
         if (l1 <= 18 && l2 <= 18 && diff < minDiff) {
             minDiff = diff;
             bestSplit = i;
         }
     }
     if (minDiff !== Infinity) {
         lines = [parts.slice(0, bestSplit).join(' '), parts.slice(bestSplit).join(' ')];
     }
  }

  const nameContent = lines.join('\n');
  const maxLineLen = Math.max(...lines.map(l => l.length));
  const nameBaseSize = Math.round(88 * s);
  let nameFontSize = nameBaseSize;
  
  if (maxLineLen > 12) {
    nameFontSize = Math.max(Math.round(44 * s), Math.floor(nameBaseSize * 12 / maxLineLen));
  }
  
  // Single line: keep box close to cap height so the number sits nearer (jersey reference).
  let nameH =
    lines.length > 1
      ? Math.max(Math.round(120 * s), Math.round(lines.length * nameFontSize * 1.35))
      : Math.max(Math.round(56 * s), Math.round(nameFontSize * 1.16));

  const gapAfterName = Math.max(
    Math.round(4 * s),
    Math.round(nameFontSize * ROLL_CARD_GAP_NAME_TO_ROLL_RATIO)
  );
  const groupFontSize = Math.round(56 * s);
  // Batch row must be at least as tall as the label (was 40*s vs 56*s font → overlap with roll).
  const groupH = Math.max(Math.round(52 * s), Math.round(groupFontSize * 1.22));

  const batchLabel = sanitizeBackPrintBatchLabel(order.groupName);
  const showBatchLine = batchLabel.length > 0;

  const gapBatchToRoll = showBatchLine
    ? Math.max(
        Math.round(ROLL_CARD_GAP_BATCH_TO_ROLL_MIN * s),
        Math.round(groupFontSize * ROLL_CARD_GAP_BATCH_TO_ROLL_RATIO)
      )
    : Math.round(1 * s);

  const groupY = nameY + nameH + gapAfterName;
  const rollY = showBatchLine ? groupY + groupH + gapBatchToRoll : groupY;
  const rollH = ch - rollY - Math.round(8 * s);

  const nameEl: CanvasElement = {
    id: nameId,
    type: 'text',
    x: 0,
    y: nameY,
    width: cw,
    height: nameH,
    rotation: 0,
    opacity: 1,
    content: nameContent,
    style: {
      fontFamily: ROLL_CARD_FONT_FAMILY,
      fontSize: nameFontSize,
      fontWeight: '700',
      color: '#000000',
      textAlign: 'center',
      textTransform: 'uppercase',
      letterSpacing: 2,
    },
    zIndex: 0,
  };

  const groupEl: CanvasElement = {
    id: groupId,
    type: 'text',
    x: marginH,
    y: groupY,
    width: fullW,
    height: groupH,
    rotation: 0,
    opacity: 1,
    content: batchLabel,
    style: {
      fontFamily: ROLL_CARD_FONT_FAMILY,
      fontSize: groupFontSize,
      fontWeight: '600',
      color: '#000000',
      textAlign: 'center',
      textTransform: 'uppercase',
      lineHeight: 1,
      letterSpacing: 2,
    },
    zIndex: 1,
  };

  const rollRaw = (member.memberRollNumber || 'Roll No').trim() || 'Roll No';
  const rollRawCompact = rollRaw.replace(/\s+/g, '');
  let rollContent = rollRaw;
  const isPureNumeric = rollRawCompact.length > 0 && /^[0-9]+$/.test(rollRawCompact);

  if (!isPureNumeric && rollRaw.length > 4) {
    const normalized = rollRaw.replace(/\s+/g, ' ').trim();
    const words = normalized.split(' ').filter(Boolean);
    if (words.length >= 2) {
      const firstLineCount = words.length === 3 ? 2 : Math.ceil(words.length / 2);
      rollContent = `${words.slice(0, firstLineCount).join(' ')}\n${words.slice(firstLineCount).join(' ')}`;
    } else {
      const mid = Math.ceil(rollRaw.length / 2);
      rollContent = `${rollRaw.slice(0, mid)}\n${rollRaw.slice(mid)}`;
    }
  } else if (isPureNumeric && rollRaw.length > 4) {
    const mid = Math.ceil(rollRaw.length / 2);
    rollContent = `${rollRaw.slice(0, mid)}\n${rollRaw.slice(mid)}`;
  }

  const rollEl: CanvasElement = {
    id: rollId,
    type: 'text',
    x: marginH,
    y: rollY,
    width: fullW,
    height: rollH,
    rotation: 0,
    opacity: 1,
    content: rollContent,
    style: {
      fontFamily: ROLL_CARD_FONT_FAMILY,
      fontSize: Math.round(195 * s),
      fontWeight: '700',
      color: '#000000',
      textAlign: 'center',
      textTransform: 'uppercase',
      lineHeight: 1,
      letterSpacing: 0,
    },
    zIndex: 2,
  };

  return showBatchLine ? [nameEl, groupEl, rollEl] : [nameEl, rollEl];
};

export const drawRollCardToCanvas = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  elements: CanvasElement[],
  size?: string
) => {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1;
  ctx.strokeRect(0, 0, w, h);

  const isRollCard = (id: string) =>
    id.startsWith('el-name-') || id.startsWith('el-group-') || id.startsWith('el-roll-');
  
  const sorted = [...elements]
    .filter((el) => isRollCard(el.id))
    .sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));

  for (const el of sorted) {
    if (el.type !== 'text') continue;
    const content = (el.content || '').trim() || '';
    const text = el.style?.textTransform === 'uppercase' ? content.toUpperCase() : content;
    const lines = text.split('\n');
    const fontFamily = el.style?.fontFamily || ROLL_CARD_FONT_FAMILY;
    const fontSize = (el.style?.fontSize ?? 16) as number;
    const fontWeight = el.style?.fontWeight || 'bold';
    const lineHeightVal = (el.style?.lineHeight ?? 1) as number;
    const align = (el.style?.textAlign || 'center') as CanvasTextAlign;
    const cx = el.x + el.width / 2;

    ctx.fillStyle = el.style?.color || '#000000';
    ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
    ctx.textAlign = align;
    ctx.globalAlpha = el.opacity ?? 1;

    const isRoll = el.id.startsWith('el-roll-');
    if (isRoll) {
      const lineCount = Math.max(lines.length, 1);
      const sxFit = ROLL_NUMBER_SX_FIT_MAX;

      const rollRawForFit = (el.content || '').replace(/[\s\n\r]+/g, '');
      const isPureNumeric = rollRawForFit.length > 0 && /^[0-9]+$/.test(rollRawForFit);

      let fittedFontSize = fontSize;

      if (!isPureNumeric) {
        const minFontSize = Math.max(48, Math.round(fontSize * 0.25));
        const targetPadding = Math.max(2, Math.round(fontSize * 0.015));
        const availableW = Math.max(1, el.width - targetPadding * 2);

        for (let iter = 0; iter < 12 && fittedFontSize > minFontSize; iter++) {
          ctx.font = `${fontWeight} ${fittedFontSize}px ${fontFamily}`;
          const maxLineWidth = lines.reduce((max, line) => {
            const w = ctx.measureText(line).width;
            return Math.max(max, w);
          }, 0);

          if (maxLineWidth * sxFit <= availableW) break;

          const ratio = availableW / Math.max(1, maxLineWidth * sxFit);
          fittedFontSize = Math.max(minFontSize, Math.floor(fittedFontSize * ratio * 0.98));
        }
      }

      const baseTextHeight = fittedFontSize * lineCount * lineHeightVal;
      const rawSy =
        baseTextHeight > 0 ? (el.height / baseTextHeight) * ROLL_NUMBER_VERTICAL_FILL : 1;
      const sy = Math.min(ROLL_NUMBER_SY_MAX, rawSy);
      const sx = computeRollHorizontalScale(sy);

      const scaledContentH = baseTextHeight * sy;
      // Top-align digits under the name (centering added a large empty band above the number).
      const offsetY =
        scaledContentH > el.height
          ? el.y + Math.max(0, (el.height - scaledContentH) / 2)
          : el.y;

      ctx.save();
      ctx.translate(cx, offsetY);
      ctx.scale(sx, sy);
      ctx.textBaseline = 'top';
      ctx.font = `${fontWeight} ${fittedFontSize}px ${fontFamily}`;
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], 0, i * fittedFontSize * lineHeightVal);
      }
      ctx.restore();
    } else if (el.id.startsWith('el-name-') || el.id.startsWith('el-group-')) {
      // Pin text to bottom of cell so gap to the roll is real (not hidden under centered name).
      ctx.textBaseline = 'alphabetic';
      const padBottom = Math.max(2, Math.round(fontSize * 0.07));
      let y = el.y + el.height - padBottom;
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        ctx.fillText(lines[i], cx, y);
        y -= fontSize * lineHeightVal;
      }
    } else {
      ctx.textBaseline = 'middle';
      const totalBlockHeight = fontSize * lineHeightVal * lines.length;
      const startY = el.y + (el.height - totalBlockHeight) / 2 + (fontSize * lineHeightVal) / 2;
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], cx, startY + i * fontSize * lineHeightVal);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Draw Size Label in bottom right (as requested)
  if (size) {
    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.font = `700 80px ${ROLL_CARD_FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    // Position at the bottom right corner
    ctx.fillText(`SIZE: ${size.toUpperCase()}`, w - 40, h - 40);
    ctx.restore();
  }
};
