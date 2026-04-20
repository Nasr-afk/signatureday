import React, { useMemo } from 'react';
import { GridPreview } from '@/components/GridPreview';
import { GridProvider } from '@/components/square/context/GridContext';
import { HexagonSvgGrid } from '@/components/HexagonSvgGrid';
import { Order } from '@/types/admin';
import { Member } from '@/context/CollageContext';

interface OrderGridPreviewProps {
  order: Order;
  gridType?: 'square' | 'hexagonal';
}

// Target pixel size for high-fidelity previews (Retina/DPI aware)
const TARGET_PX = 1024;

const isCloudinaryUrl = (url: string): boolean =>
  typeof url === 'string' && url.includes('/image/upload');

const applyFaceCrop = (url: string, zoomLevel: number = 0.4): string => {
  if (!url || !isCloudinaryUrl(url)) return url;
  const zoom = typeof zoomLevel === 'number' && zoomLevel > 0 ? zoomLevel : 0.4;
  // Boost quality to q_100 for admin previews
  const transform = `c_thumb,g_auto:face,z_${zoom},ar_1:1,w_${TARGET_PX},h_${TARGET_PX},q_100,f_auto,dpr_auto`;
  return url.replace('/image/upload/', `/image/upload/${transform}/`);
};

export const OrderGridPreview: React.FC<OrderGridPreviewProps> = ({ order, gridType = 'square' }) => {
  // Convert admin members to collage members format, applying per-member Cloudinary
  // face-crop zoom so the preview matches the generated center variants.
  const convertedMembers: Member[] = useMemo(() =>
    order.members.map(member => ({
      id: member.id,
      name: member.name,
      photo: member.photo,
      vote: (member.vote || 'square') as Member['vote'],
      joinedAt: new Date(member.joinedAt),
      memberRollNumber: member.memberRollNumber,
      zoomLevel: member.zoomLevel,
      crop: member.crop,
      cropVersion: member.cropVersion ?? null,
    })),
    [order.members]
  );

  // Determine the effective grid type based on prop or order template
  const effectiveGridType = gridType || (order.gridTemplate === 'hexagonal' ? 'hexagonal' : 'square');

  return (
    <div className="w-full h-full overflow-hidden rounded-lg border bg-gray-50">
      {effectiveGridType === 'hexagonal' ? (
        <HexagonSvgGrid
          memberCount={order.members.length}
          svgPath={`./hexagon/${order.members.length}.svg`}
          existingMembers={convertedMembers}
          size="xlarge"
        />
      ) : (
        <GridProvider>
          <GridPreview
            template={order.gridTemplate}
            memberCount={order.members.length}
            members={convertedMembers}
            size="xlarge"
          />
        </GridProvider>
      )}
    </div>
  );
};
