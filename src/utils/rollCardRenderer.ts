import { Order } from '@/types/admin';
import { CanvasElement } from '@/types/canvas';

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
  
  let nameH = Math.round(100 * s);
  if (lines.length > 1) {
    nameH = Math.max(Math.round(120 * s), Math.round(lines.length * nameFontSize * 1.35));
  }

  const gapAfterName = Math.round(36 * s);
  const groupY = nameY + nameH + gapAfterName;
  const groupH = Math.round(40 * s);
  const gapAfterGroup = Math.round(1 * s);
  const rollY = groupY + groupH + gapAfterGroup;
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
      fontFamily: 'Arial',
      fontSize: nameFontSize,
      fontWeight: 'bold',
      color: '#000000',
      textAlign: 'center',
      textTransform: 'uppercase',
      letterSpacing: 0,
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
    content: order.groupName || 'Group Name',
    style: {
      fontFamily: 'Arial',
      fontSize: Math.round(56 * s),
      fontWeight: 'bold',
      color: '#000000',
      textAlign: 'center',
      textTransform: 'uppercase',
      lineHeight: 1,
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
      fontFamily: 'Arial',
      fontSize: Math.round(160 * s),
      fontWeight: 'bold',
      color: '#000000',
      textAlign: 'center',
      textTransform: 'uppercase',
      lineHeight: 1,
    },
    zIndex: 2,
  };

  return [nameEl, groupEl, rollEl];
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
    const fontFamily = el.style?.fontFamily || 'Arial';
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
      const sxBase = 1.25;
      const sx = sxBase;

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

          if (maxLineWidth * sxBase <= availableW) break;

          const ratio = availableW / Math.max(1, maxLineWidth * sxBase);
          fittedFontSize = Math.max(minFontSize, Math.floor(fittedFontSize * ratio * 0.98));
        }
      }

      const baseTextHeight = fittedFontSize * lineCount * lineHeightVal;
      const sy = baseTextHeight > 0 ? (el.height / baseTextHeight) * 0.88 : 1;
      
      ctx.save();
      ctx.translate(cx, el.y);
      ctx.scale(sx, sy);
      ctx.textBaseline = 'top';
      ctx.font = `${fontWeight} ${fittedFontSize}px ${fontFamily}`;
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], 0, i * fittedFontSize * lineHeightVal);
      }
      ctx.restore();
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
    ctx.font = 'bold 80px Arial';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    // Position at the bottom right corner
    ctx.fillText(`SIZE: ${size.toUpperCase()}`, w - 40, h - 40);
    ctx.restore();
  }
};
