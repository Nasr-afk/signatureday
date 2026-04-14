import React, { useMemo } from 'react';
import { GridProvider } from '@/components/square/context/GridContext';
import { GridPreview } from '@/components/GridPreview';
import { Order } from '@/types/admin';
import { GridVariant } from '@/utils/gridVariantGenerator';
import { Member } from '@/context/CollageContext';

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

  // Center is passed as activeMember → GridPreview sets previewMember. Border uses
  // existingMembers only (no center in the list). Square templates square/k.tsx define
  // exactly k perimeter cells (indices 0..k-1), so memberCount must be k = border count,
  // not order.members.length (that would load one extra perimeter row and leave a hole).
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

  const borderMembersOnly = useMemo<Member[]>(
    () =>
      variant.members
        .filter((_, index) => index !== variant.centerIndex)
        .map((member) => ({
          id: member.id,
          name: member.name,
          photo: member.photo,
          vote: (member.vote || 'square') as Member['vote'],
          joinedAt: new Date(member.joinedAt),
          memberRollNumber: member.memberRollNumber,
          size: (member as any).size,
          zoomLevel: member.zoomLevel,
          crop: member.crop,
          cropVersion: member.cropVersion ?? null,
        })),
    [variant.members, variant.centerIndex]
  );

  const squareGridMembers = useMemo(() => {
    if (order.gridTemplate !== 'square') return borderMembersOnly;
    // Total members 10 ⇒ 9 on border; pad to 10 so template matches symmetric 3+3 neck/hem (same as main grid preview).
    // Reuse top-left border photo for the extra cell (only 9 people exist; avoids empty bottom-right).
    if (order.members.length === 10 && borderMembersOnly.length === 9) {
      const fill = borderMembersOnly[0];
      return [...borderMembersOnly, squareBorderPadMember(fill)];
    }
    return borderMembersOnly;
  }, [order.gridTemplate, order.members.length, borderMembersOnly]);

  return (
    <GridProvider>
      <div className="relative inline-block bg-white">
        <GridPreview
          template="square"
          memberCount={Math.max(1, squareGridMembers.length)}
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
