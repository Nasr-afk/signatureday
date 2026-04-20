import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Order } from '@/types/admin';
import { generateGridVariants, GridVariant, getTemplateLayout } from '@/utils/gridVariantGenerator';
import { VariantRenderer } from './VariantRenderer';
import { HexagonVariantRenderer } from './HexagonVariantRenderer';
import { SquareVariantGridRenderer } from './SquareVariantGridRenderer';
import { CenterVariantsGallery } from './CenterVariantsGallery';
import { renderSquareVariantPreviewToDataUrl } from './renderSquareVariantPreview';
import { toast } from 'sonner';
import { ordersApi } from '@/lib/api';
import { Grid, Hexagon, CheckCircle2, AlertCircle } from 'lucide-react';
import { LocalStorageService } from '@/lib/localStorage';

interface CenterVariantsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: Order;
  preloadedVariants?: GridVariant[];
  fetchedVariants?: GridVariant[];
  fetchedRenderedImages?: Record<string, string>;
  /** Hexagonal variants from server */
  fetchedHexagonalVariants?: GridVariant[];
  fetchedHexagonalRenderedImages?: Record<string, string>;
  onSavedToBackend?: () => void;
  /** Force a specific grid type for variant rendering */
  gridType?: 'square' | 'hexagonal';
}

export const CenterVariantsModal: React.FC<CenterVariantsModalProps> = ({
  open,
  onOpenChange,
  order,
  preloadedVariants = [],
  fetchedVariants,
  fetchedRenderedImages,
  fetchedHexagonalVariants,
  fetchedHexagonalRenderedImages,
  onSavedToBackend,
  gridType,
}) => {
  const effectiveGridType = gridType || (order.gridTemplate === 'hexagonal' ? 'hexagonal' : 'square');
  const hasSquareVariants = Boolean(
    fetchedVariants?.length && fetchedRenderedImages && Object.keys(fetchedRenderedImages).length > 0
  );
  const hasHexVariants = Boolean(
    fetchedHexagonalVariants?.length && fetchedHexagonalRenderedImages && Object.keys(fetchedHexagonalRenderedImages).length > 0
  );
  const isFetchedMode = hasSquareVariants || hasHexVariants;
  const [activeTab, setActiveTab] = useState<'square' | 'hexagonal'>('square');
  const CACHE_KEY_PREFIX = order.gridTemplate === 'square' && order.members.length <= 23
    ? 'variant-image-v3-square-small-'
    : 'variant-image-v2-';
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [variants, setVariants] = useState<GridVariant[]>([]);
  const [renderedImages, setRenderedImages] = useState<Record<string, string>>({});
  const [currentRenderIndex, setCurrentRenderIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [downloadStatuses, setDownloadStatuses] = useState<Record<string, 'idle' | 'downloading' | 'success' | 'error'>>({});
  const [isBulkDownloading, setIsBulkDownloading] = useState(false);
  const isBulkDownloadingRef = useRef(false);

  const uploadedImagesRef = useRef<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      if (isFetchedMode) {
        const effectiveGridType = gridType || (order.gridTemplate === 'hexagonal' ? 'hexagonal' : 'square');
        setActiveTab(effectiveGridType);

        // Load variants based on the determined type
        if (effectiveGridType === 'square' && hasSquareVariants && fetchedVariants && fetchedRenderedImages) {
          setVariants(fetchedVariants);
          setRenderedImages(fetchedRenderedImages);
        } else if (effectiveGridType === 'hexagonal' && hasHexVariants && fetchedHexagonalVariants && fetchedHexagonalRenderedImages) {
          setVariants(fetchedHexagonalVariants);
          setRenderedImages(fetchedHexagonalRenderedImages);
        }

        setIsGenerating(false);
        setProgress(100);
        setError(null);

        const totalVariants = (fetchedVariants?.length || 0) + (fetchedHexagonalVariants?.length || 0);
        toast.success(`Loaded ${totalVariants} center variants from server (${fetchedVariants?.length || 0} square, ${fetchedHexagonalVariants?.length || 0} hexagonal)`);
        return;
      }
      // Diagnostic logging for specific order
      if (order.id === 'ORD-1769261339167' || order.id?.includes('1769261339167')) {
        console.log('=== DIAGNOSTIC: Order ORD-1769261339167 ===');
        console.log('Full order object:', JSON.stringify(order, null, 2));
        console.log('Order members:', order.members);
        console.log('Members count:', order.members?.length);
        console.log('Grid template:', order.gridTemplate);
        console.log('Members with photos:', order.members?.filter(m => m?.photo && m.photo.trim() !== '')?.length);
        console.log('Members without photos:', order.members?.filter(m => !m?.photo || m.photo.trim() === '')?.map(m => ({ name: m.name, hasPhoto: !!m.photo })));
      }

      const cachedImages: Record<string, string> = {};
      let hasCache = false;

      if (preloadedVariants.length > 0) {
        console.log('Using preloaded variants:', preloadedVariants.length);

        // Try to load cached images
        const useLocalCache = !order.paid;
        if (useLocalCache) {
          for (const variant of preloadedVariants) {
            try {
              const cachedImage = localStorage.getItem(`${CACHE_KEY_PREFIX}${variant.id}`);
              if (cachedImage && cachedImage.trim() !== '') {
                cachedImages[variant.id] = cachedImage;
                hasCache = true;
              }
            } catch (e) { }
          }
        }

        // Set variants from preloaded data
        setVariants(preloadedVariants);

        // If we have cached images, use them
        if (hasCache) {
          console.log('Using cached images for', Object.keys(cachedImages).length, 'variants');
          setRenderedImages(cachedImages);
          setProgress(Object.keys(cachedImages).length / preloadedVariants.length * 100);

          // If all images are cached, we're done
          if (Object.keys(cachedImages).length === preloadedVariants.length) {
            setIsGenerating(false);
            toast.success(`Loaded ${preloadedVariants.length} center variants from cache`);
          } else {
            // Start rendering from the first non-cached variant
            const startIndex = Object.keys(cachedImages).length;
            setCurrentRenderIndex(startIndex);
            setIsGenerating(true);
            console.log(`Starting to render from index ${startIndex}`);
          }
        } else {
          // No cached images, start rendering from the beginning
          setCurrentRenderIndex(0);
          setIsGenerating(true);
          console.log('No cached images, starting to render from beginning');
        }
      } else if (variants.length === 0) {
        generateVariants();
      }
    } else {
      // Reset state when modal closes
      setVariants([]);
      setRenderedImages({});
      setCurrentRenderIndex(0);
      setProgress(0);
      setIsGenerating(false);
      setError(null);
      setDownloadStatuses({});
    }
  }, [open, preloadedVariants, isFetchedMode, fetchedVariants, fetchedRenderedImages]);

  const generateVariants = async () => {
    setIsGenerating(true);
    setProgress(0);
    setError(null);
    setRenderedImages({});
    setCurrentRenderIndex(0);

    try {
      console.log('=== Generating variants for order:', order.id, '===');
      console.log('Order details:', {
        id: order.id,
        gridTemplate: order.gridTemplate,
        memberCount: order.members?.length || 0,
        members: order.members?.map(m => ({
          id: m.id,
          name: m.name,
          hasPhoto: !!(m.photo && m.photo.trim() !== ''),
          photoLength: m.photo?.length || 0,
          photoPreview: m.photo ? (m.photo.startsWith('data:') ? 'data:...' : m.photo.substring(0, 50) + '...') : 'no photo',
          photoIsDataUrl: m.photo?.startsWith('data:') || false
        })) || []
      });

      // Validate order data
      if (!order.members || !Array.isArray(order.members)) {
        throw new Error('Order members data is invalid or missing');
      }

      if (order.members.length === 0) {
        throw new Error('Order has no members');
      }

      if (!order.gridTemplate) {
        throw new Error('Order grid template is missing');
      }

      // Check members with photos
      const membersWithPhotos = order.members.filter(m => m.photo && m.photo.trim() !== '');
      console.log('Members with photos:', membersWithPhotos.length, 'out of', order.members.length);

      if (membersWithPhotos.length < 2) {
        throw new Error(`Not enough members with photos (${membersWithPhotos.length} found, need at least 2)`);
      }

      // Use preloaded variants if available
      let generatedVariants = preloadedVariants;

      // Generate variants if none were preloaded
      if (generatedVariants.length === 0) {
        console.log('Generating variants from order data...');
        generatedVariants = await generateGridVariants(order);
      }

      console.log('Generated variants:', generatedVariants.length, generatedVariants.map(v => v.centerMember.name));
      setVariants(generatedVariants);

      if (generatedVariants.length === 0) {
        setIsGenerating(false);
        setError('No variants could be generated');
        toast.error('No variants could be generated');
      } else {
        console.log('Starting to render variants...');
        // Reset state and ensure isGenerating is true to trigger rendering
        setCurrentRenderIndex(0);
        setProgress(0);
        setIsGenerating(true);
        console.log('Set isGenerating to true, currentRenderIndex to 0');
      }
    } catch (error) {
      console.error('Error generating variants:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to generate variants';
      console.error('Error details:', {
        orderId: order.id,
        memberCount: order.members?.length,
        gridTemplate: order.gridTemplate,
        error: errorMessage
      });
      setError(errorMessage);
      toast.error(`Failed to generate variants: ${errorMessage}`);
      setIsGenerating(false);
    }
  };

  const handleVariantRendered = async (variantId: string, dataUrl: string) => {
    if (!dataUrl || dataUrl.trim() === '') {
      setCurrentRenderIndex(prevIndex => {
        const newIndex = prevIndex + 1;
        setProgress(Math.min((newIndex / variants.length) * 100, 100));
        if (newIndex >= variants.length) {
          setIsGenerating(false);
          const cnt = Object.keys(renderedImages).length;
          if (cnt > 0) toast.success(`Generated ${cnt} of ${variants.length} center variants`);
          else { setError('Failed to render any variants.'); toast.error('Failed to render variants'); }
        }
        return newIndex;
      });
      return;
    }

    if (!order.paid) {
      try {
        localStorage.setItem(`${CACHE_KEY_PREFIX}${variantId}`, dataUrl);
      } catch (e) { /* ignore */ }
    }

    let imageUrl = dataUrl;
    if (order.paid) {
      try {
        const variant = variants.find(v => v.id === variantId);
        // Keep an optional preview URL (data URL) for UI, but NEVER persist it to DB.
        // For storage we will save variant.centerMember.photo (S3 URL) instead.
        imageUrl = dataUrl;
        if (variant?.centerMember?.photo) {
          uploadedImagesRef.current[variantId] = variant.centerMember.photo;
        }
      } catch (err) {
        console.error('Failed to prepare storage URL for', variantId, err);
      }
    }

    setRenderedImages(prev => ({ ...prev, [variantId]: imageUrl }));

    setCurrentRenderIndex(prevIndex => {
      const newIndex = prevIndex + 1;
      setProgress(Math.min((newIndex / variants.length) * 100, 100));

      if (newIndex >= variants.length) {
        setIsGenerating(false);
        const count = Object.keys({ ...renderedImages, [variantId]: imageUrl }).length;
        toast.success(`Generated ${count} center variants successfully`);

        if (order.paid && Object.keys(uploadedImagesRef.current).length > 0) {
          ordersApi.patchCenterVariants(order.id, {
            variants: variants.map(v => ({ id: v.id, centerMember: v.centerMember })),
            renderedImages: { ...uploadedImagesRef.current }
          }).then(() => onSavedToBackend?.()).catch(err => {
            console.error('Failed to save center variants:', err);
            toast.error('Variants generated but failed to save to server');
          });
        }
      }
      return newIndex;
    });
  };

  // Add timeout to handle stuck rendering - use refs to avoid dependency issues
  const lastRenderIndexRef = useRef(0);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const renderedImagesRef = useRef<Record<string, string>>({});

  // Keep refs in sync with state
  useEffect(() => {
    lastRenderIndexRef.current = currentRenderIndex;
  }, [currentRenderIndex]);

  useEffect(() => {
    renderedImagesRef.current = renderedImages;
  }, [renderedImages]);

  // Ensure rendering starts if we have variants but no rendered images
  useEffect(() => {
    if (variants.length > 0 && Object.keys(renderedImages).length === 0 && !isGenerating && !error) {
      console.log('Auto-starting rendering: variants exist but no images rendered');
      setCurrentRenderIndex(0);
      setProgress(0);
      setIsGenerating(true);
    }
  }, [variants.length, renderedImages, isGenerating, error]);

  useEffect(() => {
    if (isGenerating && variants.length > 0 && currentRenderIndex < variants.length) {
      // Clear any existing timeout
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      const startIndex = currentRenderIndex;
      const startTime = Date.now();

      // Set new timeout - this will fire if rendering doesn't progress
      timeoutRef.current = setTimeout(() => {
        // Check if we're still stuck at the same index
        if (lastRenderIndexRef.current === startIndex && startIndex < variants.length) {
          console.warn(`Rendering timeout for variant ${startIndex} (${variants[startIndex]?.centerMember?.name || 'unknown'}), moving to next...`);
          setCurrentRenderIndex(prev => {
            const newIndex = prev + 1;
            if (newIndex >= variants.length) {
              setIsGenerating(false);
              const renderedCount = Object.keys(renderedImagesRef.current).length;
              if (renderedCount > 0) {
                toast.success(`Generated ${renderedCount} of ${variants.length} center variants`);
              } else {
                setError('Failed to render any variants. Please check console for errors.');
                toast.error('Failed to render variants');
              }
            }
            return newIndex;
          });
        }
      }, 20000); // 20 second timeout per variant

      return () => {
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }
      };
    } else {
      // Clear timeout if not generating
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    }
  }, [isGenerating, currentRenderIndex, variants.length]);

  const handleDownloadSelected = (variantIds: string[]) => {
    // 1. De-duplicate IDs and filter out ones already downloading
    const uniqueIds = Array.from(new Set(variantIds));
    const toDownload = uniqueIds.filter(id => downloadStatuses[id] !== 'downloading');

    if (toDownload.length === 0 || isBulkDownloadingRef.current) {
      if (isBulkDownloadingRef.current) {
        toast.info('A download process is already in progress');
      } else if (uniqueIds.length > 0) {
        toast.info('Selected variants are already being downloaded');
      } else {
        toast.error('No variants selected');
      }
      return;
    }

    const downloadImage = async (variantId: string, isLast: boolean = false) => {
      const variant = variants.find(v => v.id === variantId);
      if (!variant) {
        if (isLast) setIsBulkDownloading(false);
        return;
      }

      // Determine image source
      const serverUrl = renderedImages[variantId];
      const canUseBackendDownload = Boolean(order?.id && typeof serverUrl === 'string' && (serverUrl.startsWith('http') || serverUrl.startsWith('/uploads/')));
      const useLiveSquareDownload = Boolean(
        effectiveGridType === 'square' &&
        order.members.length <= 23 &&
        !(typeof serverUrl === 'string' && serverUrl.startsWith('http'))
      );
      let imageData = useLiveSquareDownload
        ? await renderSquareVariantPreviewToDataUrl(order, variant)
        : serverUrl;

      if (!imageData) {
        console.error('No image data for variant', variantId);
        if (isLast) setIsBulkDownloading(false);
        return;
      }

      const baseFilename = `grid-variant-${variant.centerMember.name.replace(/\s+/g, '-').toLowerCase()}`;
      let downloadUrl = imageData;

      // Prefer backend download for server-rendered S3 assets to avoid browser CORS.
      if (canUseBackendDownload && order?.id) {
        downloadUrl = `/api/orders/${encodeURIComponent(order.id)}/center-variants/${encodeURIComponent(variantId)}/download`;
      }

      // Handle Cloudinary high-res transformations
      if (imageData.includes('cloudinary.com')) {
        const marker = imageData.includes('/image/upload/')
          ? '/image/upload/'
          : imageData.includes('/upload/')
            ? '/upload/'
            : null;

        if (marker) {
          downloadUrl = imageData.replace(
            marker,
            `${marker}f_png,w_2550,h_3450,c_pad,b_white/`
          );
        }
      }

      try {
        setDownloadStatuses(prev => ({ ...prev, [variantId]: 'downloading' }));
        if (canUseBackendDownload) {
          const token = LocalStorageService.loadAuthToken();
          if (!token) throw new Error('Missing auth token');

          const { addDpiToPng } = await import('@/utils/pngDpi');
          const resp = await fetch(downloadUrl, {
            headers: { Authorization: `Bearer ${token}` },
            credentials: 'include',
          });
          if (!resp.ok) throw new Error(`HTTP error! status: ${resp.status}`);
          const blob = await resp.blob();
          
          // Add 300 DPI metadata
          const finalBlob = await addDpiToPng(blob, 300, variant.centerMember.name);
          const objectUrl = URL.createObjectURL(finalBlob);

          const link = document.createElement('a');
          link.href = objectUrl;
          link.download = `${baseFilename}.png`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);

          setDownloadStatuses(prev => ({ ...prev, [variantId]: 'success' }));
          setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        } else {
          const { addDpiToPng } = await import('@/utils/pngDpi');
          const response = await fetch(downloadUrl);
          if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
          const blob = await response.blob();
          
          // Add 300 DPI metadata
          const finalBlob = await addDpiToPng(blob, 300, variant.centerMember.name);
          const objectUrl = URL.createObjectURL(finalBlob);

          const link = document.createElement('a');
          link.href = objectUrl;
          link.download = `${baseFilename}.png`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);

          setDownloadStatuses(prev => ({ ...prev, [variantId]: 'success' }));
          setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        }
      } catch (err) {
        console.error(err);
        setDownloadStatuses(prev => ({ ...prev, [variantId]: 'error' }));
        toast.error(`Failed to download ${baseFilename}`);
      } finally {
        if (isLast) {
          isBulkDownloadingRef.current = false;
          setIsBulkDownloading(false);
          toast.success('Download process completed');
        }
      }
    };

    if (toDownload.length === 1) {
      downloadImage(toDownload[0], true);
    } else {
      isBulkDownloadingRef.current = true;
      setIsBulkDownloading(true);
      toast.info(`Starting download of ${toDownload.length} variants...`);

      toDownload.forEach((variantId, index) => {
        const delay = index === 0 ? 0 : index * 400; // Stagger to prevent browser blocking
        const isLastBatchItem = index === toDownload.length - 1;
        setTimeout(() => {
          downloadImage(variantId, isLastBatchItem).catch(err => {
            console.error('Download error:', err);
            if (isLastBatchItem) {
              isBulkDownloadingRef.current = false;
              setIsBulkDownloading(false);
            }
          });
        }, delay);
      });
    }
  };


  const handleDownloadFailed = () => {
    const failedIds = Object.entries(downloadStatuses)
      .filter(([_, status]) => status === 'error')
      .map(([id]) => id);

    if (failedIds.length === 0) {
      toast.info('No failed downloads to retry');
      return;
    }

    handleDownloadSelected(failedIds);
  };

  const handleDownloadAll = () => {
    handleDownloadSelected(variants.map(v => v.id));
  };

  const handlePreview = (variant: GridVariant) => {
    // Preview handled by the gallery component
  };

  const handleRetry = () => {
    setVariants([]);
    setRenderedImages({});
    setCurrentRenderIndex(0);
    setProgress(0);
    generateVariants();
  };

  const handleClose = () => {
    setVariants([]);
    setRenderedImages({});
    setCurrentRenderIndex(0);
    setProgress(0);
    setIsGenerating(false);
    setError(null);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle>Generate Center Variants</DialogTitle>
            {/* <Button variant="ghost" size="sm" onClick={handleClose}>
              <X className="h-4 w-4" />
            </Button> */}
          </div>
        </DialogHeader>

        {error ? (
          <div className="text-center py-8 space-y-4">
            <p className="text-destructive">{error}</p>
            <Button onClick={handleRetry}>Retry</Button>
          </div>
        ) : isGenerating ? (
          <div className="text-center py-8 space-y-4">
            <h3 className="text-lg font-medium">Generating Center Variants...</h3>
            <Progress value={progress} className="max-w-md mx-auto" />
            <p className="text-sm text-muted-foreground">
              Rendered {Object.keys(renderedImages).length} of {variants.length} variants
            </p>
            {variants.length > 0 && currentRenderIndex < variants.length && (
              <p className="text-xs text-muted-foreground">
                Currently rendering: {variants[currentRenderIndex]?.centerMember?.name || 'Unknown'}
              </p>
            )}
          </div>
        ) : (isFetchedMode && (effectiveGridType === 'square' ? hasSquareVariants : hasHexVariants)) ? (
          // Show only the variants for the final layout
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground mb-2">
              {effectiveGridType === 'hexagonal' ? (
                <>
                  <Hexagon className="h-4 w-4" />
                  <span>Hexagonal Grid ({fetchedHexagonalVariants?.length || 0} variants)</span>
                </>
              ) : (
                <>
                  <Grid className="h-4 w-4" />
                  <span>Square Grid ({fetchedVariants?.length || 0} variants)</span>
                </>
              )}
            </div>
            {effectiveGridType === 'square' ? (
              hasSquareVariants && fetchedVariants && fetchedRenderedImages && (
                <CenterVariantsGallery
                  order={order}
                  variants={fetchedVariants}
                  renderedImages={fetchedRenderedImages}
                  downloadStatuses={downloadStatuses}
                  isDownloading={isBulkDownloading}
                  onDownloadSelected={handleDownloadSelected}
                  onDownloadFailed={handleDownloadFailed}
                  onDownloadAll={handleDownloadAll}
                  onPreview={handlePreview}
                />
              )
            ) : (
              hasHexVariants && fetchedHexagonalVariants && fetchedHexagonalRenderedImages && (
                <CenterVariantsGallery
                  order={order}
                  variants={fetchedHexagonalVariants}
                  renderedImages={fetchedHexagonalRenderedImages}
                  downloadStatuses={downloadStatuses}
                  isDownloading={isBulkDownloading}
                  onDownloadSelected={handleDownloadSelected}
                  onDownloadFailed={handleDownloadFailed}
                  onDownloadAll={handleDownloadAll}
                  onPreview={handlePreview}
                />
              )
            )}
          </div>
        ) : variants.length > 0 ? (
          // Client-side generation mode (for unpaid orders)
          <>
            <CenterVariantsGallery
              order={order}
              variants={variants}
              renderedImages={renderedImages}
              downloadStatuses={downloadStatuses}
              isDownloading={isBulkDownloading}
              onDownloadSelected={handleDownloadSelected}
              onDownloadFailed={handleDownloadFailed}
              onDownloadAll={handleDownloadAll}
              onPreview={handlePreview}
            />
            {/* Show progress if still generating in background */}
            {isGenerating && (
              <div className="text-center py-4 space-y-2 border-t mt-4">
                <Progress value={progress} className="max-w-md mx-auto" />
                <p className="text-sm text-muted-foreground">
                  Rendered {Object.keys(renderedImages).length} of {variants.length} variants
                </p>
                {variants.length > 0 && currentRenderIndex < variants.length && (
                  <p className="text-xs text-muted-foreground">
                    Currently rendering: {variants[currentRenderIndex]?.centerMember?.name || 'Unknown'}
                  </p>
                )}
              </div>
            )}
          </>
        ) : null}

        {/* Hidden renderers for generating images */}
        {(() => {
          const layout = getTemplateLayout(order.gridTemplate, order.members.length);
          // Map known layouts to our template keys used by VariantRenderer
          const templateKey = layout && layout.totalCells === 10
            ? '10'
            : layout && layout.totalCells === 19
              ? '19'
            : layout && layout.totalCells === 33
              ? '33'
              : layout && layout.totalCells === 34
                ? '34'
                : layout && layout.totalCells === 35
                  ? '35'
                  : layout && layout.totalCells === 36
                    ? '36'
                    : layout && layout.totalCells === 37
                      ? '37'
                      : layout && layout.totalCells === 38
                        ? '38'
                        : layout && layout.totalCells === 39
                          ? '39'
                          : layout && layout.totalCells === 40
                            ? '40'
                            : layout && layout.totalCells === 41
                              ? '41'
                              : layout && layout.totalCells === 42
                                ? '42'
                                : layout && layout.totalCells === 43
                                  ? '43'
                                  : layout && layout.totalCells === 44
                                    ? '44'
                                    : layout && layout.totalCells === 45
                                      ? '45'
                                      : layout && layout.totalCells === 46
                                        ? '46'
                                        : layout && layout.totalCells === 47
                                          ? '47'
                                          : layout && layout.totalCells === 48
                                            ? '48'
                                            : layout && layout.totalCells === 49
                                              ? '49'
                                              : layout && layout.totalCells === 50
                                                ? '50'
                                                : layout && layout.totalCells === 51
                                                  ? '51'
                                                  : layout && layout.totalCells === 52
                                                    ? '52'
                                                    : layout && layout.totalCells === 53
                                                      ? '53'
                                                      : layout && layout.totalCells === 54
                                                        ? '54'
                                                        : layout && layout.totalCells === 55
                                                          ? '55'
                                                          : layout && layout.totalCells === 56
                                                            ? '56'
                                                            : layout && layout.totalCells === 57
                                                              ? '57'
                                                              : layout && layout.totalCells === 58
                                                                ? '58'
                                                                : layout && layout.totalCells === 59
                                                                  ? '59'
                                                                  : layout && layout.totalCells === 60
                                                                    ? '60'
                                                                    : layout && layout.totalCells === 61
                                                                      ? '61'
                                                                      : layout && layout.totalCells === 62
                                                                        ? '62'
                                                                        : layout && layout.totalCells === 63
                                                                          ? '63'
                                                                          : layout && layout.totalCells === 64
                                                                            ? '64'
                                                                            : layout && layout.totalCells === 65
                                                                              ? '65'
                                                                              : layout && layout.totalCells === 66
                                                                                ? '66'
                                                                                : layout && layout.totalCells === 67
                                                                                  ? '67'
                                                                                  : layout && layout.totalCells === 68
                                                                                    ? '68'
                                                                                    : layout && layout.totalCells === 69
                                                                                      ? '69'
                                                                                      : layout && layout.totalCells === 70
                                                                                        ? '70'
                                                                                        : layout && layout.totalCells === 71
                                                                                          ? '71'
                                                                                          : layout && layout.totalCells === 72
                                                                                            ? '72'
                                                                                            : layout && layout.totalCells === 73
                                                                                              ? '73'
                                                                                              : layout && layout.totalCells === 74
                                                                                                ? '74'
                                                                                                : layout && layout.totalCells === 75
                                                                                                  ? '75'
                                                                                                  : layout && layout.totalCells === 76
                                                                                                    ? '76'
                                                                                                    : layout && layout.totalCells === 77
                                                                                                      ? '77'
                                                                                                      : layout && layout.totalCells === 78
                                                                                                        ? '78'
                                                                                                        : layout && layout.totalCells === 79
                                                                                                          ? '79'
                                                                                                          : layout && layout.totalCells === 80
                                                                                                            ? '80'
                                                                                                            : layout && layout.totalCells === 81
                                                                                                              ? '81'
                                                                                                              : layout && layout.totalCells === 82
                                                                                                                ? '82'
                                                                                                                : layout && layout.totalCells === 83
                                                                                                                  ? '83'
                                                                                                                  : layout && layout.totalCells === 84
                                                                                                                    ? '84'
                                                                                                                    : layout && layout.totalCells === 85
                                                                                                                      ? '85'
                                                                                                                      : layout && layout.totalCells === 86
                                                                                                                        ? '86'
                                                                                                                        : layout && layout.totalCells === 87
                                                                                                                          ? '87'
                                                                                                                          : layout && layout.totalCells === 88
                                                                                                                            ? '88'
                                                                                                                            : layout && layout.totalCells === 89
                                                                                                                              ? '89'
                                                                                                                              : layout && layout.totalCells === 90
                                                                                                                                ? '90'
                                                                                                                                : layout && layout.totalCells === 91
                                                                                                                                  ? '91'
                                                                                                                                  : layout && layout.totalCells === 92
                                                                                                                                    ? '92'
                                                                                                                                    : layout && layout.totalCells === 93
                                                                                                                                      ? '93'
                                                                                                                                      : layout && layout.totalCells === 94
                                                                                                                                        ? '94'
                                                                                                                                        : layout && layout.totalCells === 95
                                                                                                                                          ? '95'
                                                                                                                                          : layout && layout.totalCells === 96
                                                                                                                                            ? '96'
                                                                                                                                            : '45';

          // Render VariantRenderer components for variants that haven't been rendered yet
          const renderedCount = Object.keys(renderedImages).length;
          const needsRendering = renderedCount < variants.length;

          // Determine if we should use hexagonal renderer
          const effectiveGridType = gridType || (order.gridTemplate === 'hexagonal' ? 'hexagonal' : 'square');
          const useHexRenderer = effectiveGridType === 'hexagonal';

          return variants.map((variant, index) => {
            // Skip if already rendered
            if (renderedImages[variant.id]) {
              return null;
            }

            // Render the current index being processed (always render if needsRendering, regardless of isGenerating state)
            // This ensures rendering continues even if state hasn't fully propagated
            const shouldRender = index === currentRenderIndex && needsRendering;
            if (!shouldRender) return null;

            console.log(`[CenterVariantsModal] Rendering variant ${index + 1}/${variants.length}:`, variant.id, variant.centerMember.name, 'isGenerating:', isGenerating, 'useHexRenderer:', useHexRenderer);

            // Use HexagonVariantRenderer for hexagonal grids
            if (useHexRenderer) {
              return (
                <HexagonVariantRenderer
                  key={`hex-${variant.id}-${index}-${currentRenderIndex}`}
                  order={order}
                  variant={variant}
                  onRendered={handleVariantRendered}
                />
              );
            }

            // Same path as small grids (e.g. 11): capture the real square/N.tsx DOM via html2canvas.
            // Canvas VariantRenderer uses layouts.ts slots and can diverge from square/34.tsx, etc.
            return order.members.length <= 50 ? (
                <SquareVariantGridRenderer
                  key={`square-grid-final-${variant.id}-${index}-${currentRenderIndex}`}
                order={order}
                variant={variant}
                onRendered={handleVariantRendered}
              />
            ) : (
              <VariantRenderer
                key={`${variant.id}-${index}-${currentRenderIndex}`}
                order={order}
                variant={variant}
                onRendered={handleVariantRendered}
                templateKey={templateKey}
              />
            );
          });
        })()}
      </DialogContent>
    </Dialog>
  );
};
