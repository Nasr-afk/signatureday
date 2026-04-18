import React, { useMemo } from 'react';
import { GridProvider } from '@/components/square/context/GridContext';
import { GridPreview } from '@/components/GridPreview';
import { Order } from '@/types/admin';
import { GridVariant } from '@/utils/gridVariantGenerator';
import { Member } from '@/context/CollageContext';

function sameMemberForSwap(
  a: { id?: string; memberRollNumber?: string; name?: string },
  b: { id?: string; memberRollNumber?: string; name?: string }
): boolean {
  if (a.id && b.id && a.id === b.id) return true;
  if (a.memberRollNumber && b.memberRollNumber && a.memberRollNumber === b.memberRollNumber) return true;
  if (a.name && b.name && a.name === b.name) return true;
  return false;
}

/** 10th perimeter slot for 10-person orders (9 real border + 1 layout slot). Reuses a photo so no gray placeholder. */
const SQUARE_BORDER_PAD_ID = '__square_border_layout_pad__';
function squareBorderPadMember(fillFrom: Member): Member {
  return {
    id: SQUARE_BORDER_PAD_ID,
    name: '',
    photo: fillFrom.photo || '',
    vote: 'square',
    joinedAt: new Date(0),
    memberRollNumber: '',
    zoomLevel: fillFrom.zoomLevel,
    crop: fillFrom.crop,
    cropVersion: fillFrom.cropVersion ?? null,
  };
}

interface SquareVariantLivePreviewProps {
  order: Order;
  variant: GridVariant;
  size?: 'small' | 'medium' | 'large' | 'xlarge';
  /** Override member image target px for export/print (prevents blurry upscaling). */
  imageTargetPxOverride?: number;
  /** If true, mirror the name horizontally (jersey back print style). Admin previews use false for readable text. */
  mirrorFooterName?: boolean;
}

export const SquareVariantLivePreview: React.FC<SquareVariantLivePreviewProps> = ({
  order,
  variant,
  size = 'medium',
  imageTargetPxOverride,
  mirrorFooterName = false,
}) => {
  const footerLabel = useMemo(() => {
    const rawSize = (variant.centerMember as any).size;
    if (typeof rawSize === 'string' && rawSize.trim()) {
      return rawSize.trim().toUpperCase();
    }

    const roll = variant.centerMember.memberRollNumber;
    return typeof roll === 'string' ? roll.trim() : '';
  }, [variant.centerMember]);

  // Match square/11.tsx: center = activeMember (previewMember). Border list has length N
  // with the same linear indices as the editor so square/N.tsx loads (N = order size).
  // At centerIndex, show the displaced member (who matches order.members[centerIndex] elsewhere)
  // so the face is not duplicated on the perimeter — same idea as VariantRenderer.memberAt.
  const centerAsMember = useMemo<Member>(
    () => ({
      id: variant.centerMember.id,
      name: variant.centerMember.name,
      photo: variant.centerMember.photo,
      vote: (variant.centerMember.vote || 'square') as Member['vote'],
      joinedAt: new Date(variant.centerMember.joinedAt),
      memberRollNumber: variant.centerMember.memberRollNumber,
      size: (variant.centerMember as any).size,
      zoomLevel: variant.centerMember.zoomLevel,
      crop: variant.centerMember.crop,
      cropVersion: variant.centerMember.cropVersion ?? null,
    }),
    [variant.centerMember]
  );

  const toMember = (m: (typeof variant.members)[0]): Member => ({
    id: m.id,
    name: m.name,
    photo: m.photo,
    vote: (m.vote || 'square') as Member['vote'],
    joinedAt: new Date(m.joinedAt),
    memberRollNumber: m.memberRollNumber,
    size: (m as any).size,
    zoomLevel: m.zoomLevel,
    crop: m.crop,
    cropVersion: m.cropVersion ?? null,
  });

  const membersForSquareGrid = useMemo<Member[]>(() => {
    const origAtTemplateCenter = order.members[variant.centerIndex];
    const partnerIdx =
      origAtTemplateCenter != null
        ? variant.members.findIndex(
            (m, j) => j !== variant.centerIndex && sameMemberForSwap(m, origAtTemplateCenter)
          )
        : -1;

    return variant.members.map((m, i) => {
      if (i !== variant.centerIndex) return toMember(m);
      if (partnerIdx >= 0) return toMember(variant.members[partnerIdx]);
      return toMember(m);
    });
  }, [order.members, variant.members, variant.centerIndex]);

  const squareGridMembers = useMemo(() => {
    if (order.gridTemplate !== 'square') return membersForSquareGrid;
    if (order.members.length === 10 && membersForSquareGrid.length === 9) {
      const fill = membersForSquareGrid[0];
      return [...membersForSquareGrid, squareBorderPadMember(fill)];
    }
    return membersForSquareGrid;
  }, [order.gridTemplate, order.members.length, membersForSquareGrid]);

  return (
    <GridProvider>
      <div className="relative inline-block bg-white">
        <GridPreview
          template="square"
          memberCount={Math.max(1, order.members.length)}
          members={squareGridMembers}
          activeMember={centerAsMember}
          size={size}
          imageTargetPxOverride={imageTargetPxOverride}
        />
        <div className="pointer-events-none absolute bottom-[2%] right-[2%] flex flex-col items-end">
          {footerLabel ? (
            <div className="text-[10px] font-semibold leading-none text-black drop-shadow-[0_0_2px_rgba(255,255,255,1)] sm:text-xs">
              {footerLabel}
            </div>
          ) : null}
          <div
            className="mt-1 text-black font-bold uppercase leading-none drop-shadow-[0_0_2px_rgba(255,255,255,1)]"
            style={{
              transform: mirrorFooterName ? 'scaleX(-1)' : undefined,
              fontSize: size === 'xlarge' ? 'clamp(16px, 4vw, 34px)' : 'clamp(12px, 3vw, 24px)',
              WebkitTextStroke: '1px white',
            }}
          >
            {variant.centerMember.name}
          </div>
        </div>
      </div>
    </GridProvider>
  );
};
