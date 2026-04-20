import React, { useState, useEffect, Suspense, lazy } from "react";
import { GridTemplate, Member } from "@/context/CollageContext";
import { HexagonalGrid } from "./grids/HexagonalGrid";
import { SquareGrid } from "./grids/SquareGrid";
import { GridProvider } from "./square/context/GridContext";
import { HexagonSvgGrid } from "./HexagonSvgGrid";
import { buildMemberCropPreviewUrl, renderMemberCropDataUrl } from "@/lib/memberImageCrop";

interface GridPreviewProps {
  template: GridTemplate;
  memberCount: number;
  members?: Member[];
  size?: 'small' | 'medium' | 'large' | 'xlarge';
  /**
   * Override the target pixel size used for generating crop previews and
   * Cloudinary face-crop URLs. Use a large value for export/print to avoid
   * upscaling blurry thumbnails.
   */
  imageTargetPxOverride?: number;
  activeMember?: Member;
  centerEmptyDefault?: boolean;
  /** Rendered in the center of the grid when provided (e.g. "Waiting for members" + Invite button for hex). */
  emptyCenter?: React.ReactNode;
  /** Optional handlers for mobile center upload UX. */
  onUploadClick?: () => void;
}

// Square TSX templates — lazy cache must be stable per memberCount or every new `lazy(loader)`
// creates a new component type, React re-suspends, and dialogs show "Loading grid template..." forever.
const squareComponentModules = import.meta.glob('./square/*.tsx');
const squareLazyByMemberCount = new Map<
  number,
  React.LazyExoticComponent<React.ComponentType<any>>
>();

function getCachedLazySquareComponent(
  n: number
): React.LazyExoticComponent<React.ComponentType<any>> | null {
  const existing = squareLazyByMemberCount.get(n);
  if (existing) return existing;
  const path = `./square/${n}.tsx`;
  const loader = squareComponentModules[path] as
    | (() => Promise<{ default: React.ComponentType<any> }>)
    | undefined;
  if (!loader) return null;
  const LazyComp = lazy(loader);
  squareLazyByMemberCount.set(n, LazyComp);
  return LazyComp;
}

/** Warm the dynamic import so the first dialog open does not sit on Suspense fallback. */
export function prefetchSquareGridTemplate(memberCount: number): void {
  if (memberCount > 0) void getCachedLazySquareComponent(memberCount);
}

// Hexagon SVG modules and path resolver
const hexagonSvgModules = import.meta.glob('./hexagon/*.svg', { as: 'raw' });
const getHexagonSvgPath = (n: number): string | null => {
  const entries = Object.keys(hexagonSvgModules)
    .map((path) => {
      const match = path.match(/\/(\d+)\.svg$/);
      if (!match) return null;
      const count = parseInt(match[1], 10);
      if (!Number.isFinite(count)) return null;
      return { path, count };
    })
    .filter((e): e is { path: string; count: number } => !!e);

  const exact = entries.find((e) => e.count === n);
  return exact ? exact.path : null;
};

const AnimatedPreloader = () => {
  return (
    <div className="flex flex-col items-center justify-center p-8 space-y-4">
      <div className="relative">
        {/* Outer rotating ring */}
        <div className="w-16 h-16 border-4 border-purple-200 rounded-full animate-spin border-t-purple-600"></div>
        {/* Inner pulsing circle */}
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-8 h-8 bg-purple-600 rounded-full animate-pulse"></div>
      </div>

      {/* Animated dots */}
      <div className="flex space-x-1">
        <div className="w-2 h-2 bg-purple-600 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
        <div className="w-2 h-2 bg-purple-600 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
        <div className="w-2 h-2 bg-purple-600 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
      </div>

      <div className="text-center">
        <p className="text-sm font-medium text-gray-700 animate-pulse">Processing photos</p>
        <p className="text-xs text-gray-500 mt-1">Optimizing for best quality...</p>
      </div>
    </div>
  );
};

// Helpers: detect and transform Cloudinary URLs for server-side face cropping
const isCloudinaryUrl = (url: string): boolean => {
  return typeof url === 'string' && url.includes('/image/upload');
};

// Insert transformation segment into Cloudinary delivery URL
// Example: https://res.cloudinary.com/<cloud>/image/upload/v123/abc.jpg
//   -> https://res.cloudinary.com/<cloud>/image/upload/c_fill,g_face,w_256,h_256,q_auto,f_auto/v123/abc.jpg
const withCloudinaryTransform = (url: string, transform: string): string => {
  try {
    return url.replace('/image/upload/', `/image/upload/${transform}/`);
  } catch {
    return url;
  }
};

export const GridPreview: React.FC<GridPreviewProps> = ({
  template,
  memberCount,
  members = [],
  size = 'medium',
  imageTargetPxOverride,
  activeMember,
  centerEmptyDefault = false,
  emptyCenter,
  onUploadClick,
}) => {
  const [PreviewComp, setPreviewComp] = useState<React.LazyExoticComponent<React.ComponentType> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [processedActiveMember, setProcessedActiveMember] = useState<Member | null>(null);
  const [processedMembers, setProcessedMembers] = useState<Member[]>([]);
  const cacheRef = React.useRef<Map<string, string>>(new Map());

  const makeKey = (m: Member) => {
    const id = (m as any).id || (m as any)._id || m.name || 'unknown';
    const p = m.photo || '';
    const crop = (m as any).crop ? JSON.stringify((m as any).crop) : '';
    return `${id}:${p.length}:${p.slice(0, 64)}:${crop}`;
  };

  // Map size to target pixel dimension for Cloudinary transforms
  const targetPx = React.useMemo(() => {
    if (typeof imageTargetPxOverride === 'number' && Number.isFinite(imageTargetPxOverride) && imageTargetPxOverride > 0) {
      return Math.round(imageTargetPxOverride);
    }
    switch (size) {
      case 'small': return 320;
      case 'medium': return 512;
      case 'xlarge': return 1024; // Full detail for large previews
      case 'large':
      default: return 640;
    }
  }, [size, imageTargetPxOverride]);

  // Helper function to generate cloud transform with member's zoom level
  const getCloudTransform = React.useCallback(
    (zoomLevel?: number) => {
      const zoom = typeof zoomLevel === 'number' ? zoomLevel : 0.4;
      // Boost quality to q_100 for maximum fidelity
      return `c_thumb,g_auto:face,z_${zoom},ar_1:1,w_${targetPx},h_${targetPx},q_100,f_auto,dpr_auto`;
    },
    [targetPx]
  );

  // Process active member photo with face cropping
  useEffect(() => {
    const processActiveMember = async () => {
      if (!activeMember?.photo) {
        setProcessedActiveMember(null);
        return;
      }

      try {
        if ((activeMember as any).crop && activeMember.photo) {
          const cacheKey = makeKey(activeMember);
          const cached = cacheRef.current.get(cacheKey);
          if (cached) {
            setProcessedActiveMember({ ...activeMember, photo: cached });
            return;
          }
          const croppedPhoto = activeMember.photo.startsWith('blob:') || activeMember.photo.startsWith('data:')
            ? await renderMemberCropDataUrl({
              src: activeMember.photo,
              crop: (activeMember as any).crop,
              width: targetPx,
              height: targetPx,
            })
            : buildMemberCropPreviewUrl({
              src: activeMember.photo,
              crop: (activeMember as any).crop,
              width: targetPx,
              height: targetPx,
            });
          cacheRef.current.set(cacheKey, croppedPhoto);
          setProcessedActiveMember({ ...activeMember, photo: croppedPhoto });
          return;
        }

        // If Cloudinary URL, use server-side subject-aware crop with member's zoom level
        if (!activeMember.photo.startsWith('data:') && isCloudinaryUrl(activeMember.photo)) {
          const memberZoom = (activeMember as any).zoomLevel;
          const transformed = withCloudinaryTransform(activeMember.photo, getCloudTransform(memberZoom));
          setProcessedActiveMember({ ...activeMember, photo: transformed });
          return;
        }
        // For data URLs or non-Cloudinary remote URLs, do not run any client-side face processing.
        // Use the original image as provided.
        setProcessedActiveMember(activeMember);
      } catch (error) {
        console.warn('Face cropping failed for active member:', error);
        // Fallback to original photo
        setProcessedActiveMember(activeMember);
      }
    };

    processActiveMember();
  }, [activeMember, getCloudTransform]);

  // Process existing members photos with face cropping
  useEffect(() => {
    const processMembers = async () => {
      if (!members.length) {
        setProcessedMembers([]);
        return;
      }

      // Process members one by one instead of all at once to avoid resource issues
      const processed = [];

      for (const member of members) {
        if (!member.photo) {
          processed.push(member);
          continue;
        }

        try {
          if ((member as any).crop && member.photo) {
            const cacheKey = makeKey(member);
            const cached = cacheRef.current.get(cacheKey);
            if (cached) {
              processed.push({ ...member, photo: cached });
              continue;
            }
            const croppedPhoto = member.photo.startsWith('blob:') || member.photo.startsWith('data:')
              ? await renderMemberCropDataUrl({
                src: member.photo,
                crop: (member as any).crop,
                width: targetPx,
                height: targetPx,
              })
              : buildMemberCropPreviewUrl({
                src: member.photo,
                crop: (member as any).crop,
                width: targetPx,
                height: targetPx,
              });
            cacheRef.current.set(cacheKey, croppedPhoto);
            processed.push({ ...member, photo: croppedPhoto });
            continue;
          }

          // If Cloudinary URL, use server-side subject-aware crop with member's zoom level
          if (!member.photo.startsWith('data:') && isCloudinaryUrl(member.photo)) {
            const memberZoom = (member as any).zoomLevel;
            const transformed = withCloudinaryTransform(member.photo, getCloudTransform(memberZoom));
            processed.push({ ...member, photo: transformed });
            continue;
          }
          // For data URLs or non-Cloudinary URLs, keep the original image without client-side face processing
          processed.push(member);
        } catch (error) {
          console.warn('Face cropping failed for member:', member.name, error);
          // Fallback to original photo
          processed.push(member);
        }

        // Add a small delay between processing each member to avoid resource issues
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      setProcessedMembers(processed);
    };

    processMembers();
  }, [members, getCloudTransform]);

  // Load the specific grid template component based on member count and template type
  useEffect(() => {
    const loadComponentByNumber = (n: number) => {
      if (!/^[0-9]+$/.test(`${n}`)) {
        setLoadError('Please enter a valid number.');
        setPreviewComp(null);
        return;
      }

      // For hexagonal template: use HexagonSvgGrid if n.svg exists
      if (template === 'hexagonal' && getHexagonSvgPath(n)) {
        setLoadError(null);
        setPreviewComp(null);
        return;
      }

      const LazyComp = getCachedLazySquareComponent(n);
      if (LazyComp) {
        setLoadError(null);
        setPreviewComp(() => LazyComp);
      } else {
        setPreviewComp(null);
        setLoadError(`Template ${n} will be available soon.`);
      }
    };

    if (memberCount > 0) {
      loadComponentByNumber(memberCount);
    }
  }, [memberCount, template]);

  // Combine all members for the grid display
  const allMembers = [...processedMembers];
  if (processedActiveMember) {
    // Add active member to the beginning so it appears in the center cell
    allMembers.unshift(processedActiveMember);
  }

  // If we have a specific grid template component, use it
  if (PreviewComp) {
    const GridComponent = PreviewComp as React.ComponentType<{
      previewMember?: Member;
      existingMembers?: Member[];
      centerEmptyDefault?: boolean;
      onUploadClick?: () => void;
    }>;

    // Show loading if members are still being processed
    if (members.length > 0 && processedMembers.length === 0) {
      // return (
      //   <div className="p-6 text-sm text-slate-600 text-center">
      //     Processing member photos...
      //   </div>
      // );
      return <AnimatedPreloader />;
    }

    return (
      <GridProvider>
        <Suspense fallback={<div className="p-6 text-sm text-slate-600">Loading grid template...</div>}>
          {/* Pass the processed active member as a prop to the grid template */}
          <GridComponent
            previewMember={processedActiveMember}
            existingMembers={processedMembers}
            centerEmptyDefault={centerEmptyDefault}
            onUploadClick={onUploadClick}
          />
        </Suspense>
      </GridProvider>
    );
  }

  // Show error if there's a loading error
  if (loadError) {
    return (
      <div className="p-6 text-sm text-red-600 text-center">
        {loadError}
      </div>
    );
  }

  // Hexagonal with SVG template: use HexagonSvgGrid (center clip + Cloudinary face crop via processed photos)
  const hexagonSvgPath = getHexagonSvgPath(memberCount);
  if (template === 'hexagonal' && hexagonSvgPath) {
    if (members.length > 0 && processedMembers.length === 0) {
      return <AnimatedPreloader />;
    }
    return (
      <HexagonSvgGrid
        memberCount={memberCount}
        svgPath={hexagonSvgPath}
        previewMember={processedActiveMember}
        existingMembers={processedMembers}
        centerEmptyDefault={centerEmptyDefault}
        size={size}
        emptyCenter={emptyCenter}
        onUploadClick={onUploadClick}
      />
    );
  }

  // Fallback to basic grid types if no specific template is found
  const commonProps = {
    memberCount,
    members: allMembers, // Use combined members including active member
    size
  };

  switch (template) {
    case 'hexagonal':
      return <HexagonalGrid {...commonProps} />;
    case 'square':
    default:
      return <SquareGrid {...commonProps} />;
  }
};