import React, { useMemo } from 'react';
import { HexagonSvgGrid } from '@/components/HexagonSvgGrid';
import { Order } from '@/types/admin';
import { GridVariant } from '@/utils/gridVariantGenerator';
import { Member } from '@/context/CollageContext';

interface HexagonVariantLivePreviewProps {
  order: Order;
  variant: GridVariant;
  size?: 'small' | 'medium' | 'large' | 'xlarge';
}

export const HexagonVariantLivePreview: React.FC<HexagonVariantLivePreviewProps> = ({
  order,
  variant,
  size = 'large',
}) => {
  const resolvedCenterIndex = useMemo(() => {
    const centerId = variant.centerMember.id;
    const centerRoll = variant.centerMember.memberRollNumber;
    const centerName = variant.centerMember.name;

    const matchedIndex = variant.members.findIndex((member) =>
      (centerId && member.id === centerId) ||
      (centerRoll && member.memberRollNumber === centerRoll) ||
      (centerName && member.name === centerName)
    );

    return matchedIndex >= 0 ? matchedIndex : variant.centerIndex;
  }, [variant.members, variant.centerIndex, variant.centerMember]);

  const centerMember = useMemo<Member>(() => ({
    id: variant.centerMember.id,
    name: variant.centerMember.name,
    photo: variant.centerMember.photo,
    vote: (variant.centerMember.vote || 'hexagonal') as Member['vote'],
    joinedAt: new Date(variant.centerMember.joinedAt),
    memberRollNumber: variant.centerMember.memberRollNumber,
    size: (variant.centerMember as any).size,
    zoomLevel: variant.centerMember.zoomLevel,
    crop: variant.centerMember.crop,
    cropVersion: variant.centerMember.cropVersion ?? null,
  }), [variant.centerMember]);

  const borderMembers = useMemo<Member[]>(
    () =>
      variant.members
        .filter((_, index) => index !== resolvedCenterIndex)
        .map((member) => ({
          id: member.id,
          name: member.name,
          photo: member.photo,
          vote: (member.vote || 'hexagonal') as Member['vote'],
          joinedAt: new Date(member.joinedAt),
          memberRollNumber: member.memberRollNumber,
          size: (member as any).size,
          zoomLevel: member.zoomLevel,
          crop: member.crop,
          cropVersion: member.cropVersion ?? null,
        })),
    [variant.members, resolvedCenterIndex]
  );

  return (
    <div className="relative inline-block bg-white">
      <HexagonSvgGrid
        memberCount={order.members.length}
        svgPath={`./hexagon/${order.members.length}.svg`}
        previewMember={centerMember}
        existingMembers={borderMembers}
        size={size}
      />
      <div
        className="pointer-events-none absolute bottom-[2%] right-[2%] text-black font-bold uppercase leading-none drop-shadow-[0_0_2px_rgba(255,255,255,1)]"
        style={{
          transform: 'scaleX(-1)',
          fontSize: size === 'xlarge' ? 'clamp(16px, 4vw, 34px)' : 'clamp(12px, 3vw, 24px)',
          WebkitTextStroke: '1px white',
        }}
      >
        {variant.centerMember.name}
      </div>
    </div>
  );
};
