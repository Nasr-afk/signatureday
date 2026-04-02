import React, { useMemo } from 'react';
import { GridProvider } from '@/components/square/context/GridContext';
import { GridPreview } from '@/components/GridPreview';
import { Order } from '@/types/admin';
import { GridVariant } from '@/utils/gridVariantGenerator';
import { Member } from '@/context/CollageContext';

interface SquareVariantLivePreviewProps {
  order: Order;
  variant: GridVariant;
  size?: 'small' | 'medium' | 'large' | 'xlarge';
}

export const SquareVariantLivePreview: React.FC<SquareVariantLivePreviewProps> = ({
  order,
  variant,
  size = 'medium',
}) => {
  const footerLabel = useMemo(() => {
    const rawSize = (variant.centerMember as any).size;
    if (typeof rawSize === 'string' && rawSize.trim()) {
      return rawSize.trim().toUpperCase();
    }

    const roll = variant.centerMember.memberRollNumber;
    return typeof roll === 'string' ? roll.trim() : '';
  }, [variant.centerMember]);

  const variantMembers = useMemo<Member[]>(() => {
    const centerMember: Member = {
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
    };

    const remainingMembers = variant.members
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
      }));

    return [centerMember, ...remainingMembers];
  }, [variant.members, variant.centerIndex, variant.centerMember]);

  return (
    <GridProvider>
      <div className="relative inline-block bg-white">
        <GridPreview
          template="square"
          memberCount={order.members.length}
          members={variantMembers}
          size={size}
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
              transform: 'scaleX(-1)',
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
