import React, { useState, useEffect } from 'react';
import { Download, Eye, CheckSquare, Square, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { GridVariant } from '@/utils/gridVariantGenerator';
import { Order } from '@/types/admin';
import { prefetchSquareGridTemplate } from '@/components/GridPreview';
import { SquareVariantLivePreview } from './SquareVariantLivePreview';
import { renderSquareVariantPreviewToDataUrl } from './renderSquareVariantPreview';
import { toast } from 'sonner';
import { LocalStorageService } from '@/lib/localStorage';

const PLACEHOLDER_IMAGE_URL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

function isHeicLikeUrl(url?: string) {
  if (!url) return false;
  const qIndex = url.indexOf('?');
  const base = qIndex >= 0 ? url.slice(0, qIndex) : url;
  return /\.(heic|heif)$/i.test(base);
}

function cloudinarySafeUrl(url?: string): string | undefined {
  if (!url) return url;
  if (url.startsWith('data:')) return url;

  const marker = url.includes('/image/upload/')
    ? '/image/upload/'
    : url.includes('/upload/')
      ? '/upload/'
      : null;
  if (!marker) return url;

  const markerStart = url.indexOf(marker);
  const afterMarker = markerStart + marker.length;
  const nextSlash = url.indexOf('/', afterMarker);
  const firstSegmentAfterMarker = url.slice(afterMarker, nextSlash === -1 ? url.length : nextSlash);

  // Already transformed (any of these in the first segment after /upload/)
  if (/(^|,)(f_|q_|fl_)/.test(firstSegmentAfterMarker)) return url;

  return url.slice(0, afterMarker) + 'f_auto,q_auto/' + url.slice(afterMarker);
}

function cloudinarySecondAttempt(url?: string): string | undefined {
  if (!url) return url;
  const qIndex = url.indexOf('?');
  const base = qIndex >= 0 ? url.slice(0, qIndex) : url;
  const query = qIndex >= 0 ? url.slice(qIndex) : '';

  if (!/\.(heic|heif)$/i.test(base)) return url;
  return base.replace(/\.(heic|heif)$/i, '.jpg') + query;
}

interface CenterVariantsGalleryProps {
  order?: Order;
  variants: GridVariant[];
  renderedImages: Record<string, string>;
  downloadStatuses?: Record<string, 'idle' | 'downloading' | 'success' | 'error'>;
  isDownloading?: boolean;
  onDownloadSelected: (variantIds: string[]) => void;
  onDownloadFailed?: () => void;
  onDownloadAll: () => void;
  onPreview: (variant: GridVariant) => void;
}

export const CenterVariantsGallery: React.FC<CenterVariantsGalleryProps> = ({
  order,
  variants,
  renderedImages,
  downloadStatuses = {},
  isDownloading = false,
  onDownloadSelected,
  onDownloadFailed,
  onDownloadAll,
  onPreview,
}) => {
  const [selectedVariants, setSelectedVariants] = useState<string[]>([]);
  const [previewVariant, setPreviewVariant] = useState<GridVariant | null>(null);
  const useLiveSquarePreview = Boolean(order && order.gridTemplate === 'square' && order.members.length <= 23);

  useEffect(() => {
    if (!order || order.gridTemplate !== 'square' || !order.members?.length) return;
    // Match SquareVariantLivePreview: 10 total members ⇒ 10-slot template (pad member), not 9-slot.
    const borderSlots =
      order.members.length === 10
        ? 10
        : Math.max(1, order.members.length - 1);
    prefetchSquareGridTemplate(borderSlots);
  }, [order?.id, order?.gridTemplate, order?.members?.length]);

  const handleSelectAll = () => {
    if (selectedVariants.length === variants.length) {
      setSelectedVariants([]);
    } else {
      setSelectedVariants(variants.map(v => v.id));
    }
  };

  const handleSelectVariant = (variantId: string) => {
    setSelectedVariants(prev =>
      prev.includes(variantId)
        ? prev.filter(id => id !== variantId)
        : [...prev, variantId]
    );
  };

  const handleDownloadSingle = async (variantId: string) => {
    const variant = variants.find(v => v.id === variantId);
    if (!variant) return;

    // Prefer server-rendered image URLs when available (highest quality).
    // The live html2canvas export is a screenshot and can degrade quality.
    const serverUrl = renderedImages[variantId];
    const canUseBackendDownload = Boolean(order?.id && typeof serverUrl === 'string' && (serverUrl.startsWith('http') || serverUrl.startsWith('/uploads/')));
    const useLiveSquareDownload = Boolean(
      order &&
      order.gridTemplate === 'square' &&
      order.members.length <= 23 &&
      !(typeof serverUrl === 'string' && serverUrl.startsWith('http'))
    );
    const imageData = useLiveSquareDownload && order
      ? await renderSquareVariantPreviewToDataUrl(order, variant)
      : serverUrl;

    if (!imageData) {
      toast.error('Image not ready for download');
      return;
    }

    const baseFilename = `grid-variant-${variant.centerMember.name.replace(/\s+/g, '-').toLowerCase()}`;

    let downloadUrl = imageData;

    // For server-rendered S3 (or local uploads) assets, download via backend to avoid browser CORS.
    if (canUseBackendDownload && order?.id) {
      downloadUrl = `/api/orders/${encodeURIComponent(order.id)}/center-variants/${encodeURIComponent(variantId)}/download`;
    } else {
      // Legacy Cloudinary helper (kept for backward compatibility)
      const safeUrl = cloudinarySafeUrl(imageData) || imageData;

      if (safeUrl.includes('cloudinary.com')) {
        const marker = safeUrl.includes('/image/upload/')
          ? '/image/upload/'
          : safeUrl.includes('/upload/')
            ? '/upload/'
            : null;

        if (marker) {
          downloadUrl = safeUrl.replace(
            marker,
            `${marker}f_png,w_2550,h_3450,c_pad,b_white/`
          );
        } else {
          downloadUrl = safeUrl;
        }
      } else {
        downloadUrl = safeUrl;
      }
    }

    toast.info('Preparing high-res download...');
    try {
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
        const finalBlob = await addDpiToPng(blob, 300, variant.centerMember.name);
        const objectUrl = URL.createObjectURL(finalBlob);

        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = `${baseFilename}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        toast.success('Variant downloaded successfully');
        return;
      }

      const { addDpiToPng } = await import('@/utils/pngDpi');
      const response = await fetch(downloadUrl);
      const blob = await response.blob();
      const finalBlob = await addDpiToPng(blob, 300, variant.centerMember.name);
      const objectUrl = URL.createObjectURL(finalBlob);

      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `${baseFilename}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      toast.success('Variant downloaded successfully');
    } catch (err) {
      console.error(err);
      toast.error('Failed to prepare high-res image');
    }
  };

  const handlePreviewVariant = (variant: GridVariant) => {
    setPreviewVariant(variant);
    onPreview(variant);
  };

  const handleImgError = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const rawUrl = img.dataset.rawSrc;
    const stage = img.dataset.fallbackStage;

    // Prevent infinite error loops.
    if (stage === 'final') return;

    // First error: if original was HEIC/HEIF, try swapping extension to .jpg (still through Cloudinary).
    if (!stage && rawUrl && isHeicLikeUrl(rawUrl)) {
      const secondAttempt = cloudinarySafeUrl(cloudinarySecondAttempt(rawUrl));
      img.dataset.fallbackStage = 'second';

      if (secondAttempt && secondAttempt !== img.src) {
        console.debug('[CenterVariantsGallery] img onError: second attempt', {
          raw: rawUrl,
          safe: cloudinarySafeUrl(rawUrl),
          secondAttempt,
        });
        img.src = secondAttempt;
        return;
      }
    }

    // Second error (or non-HEIC): fall back to a placeholder.
    img.dataset.fallbackStage = 'final';
    console.debug('[CenterVariantsGallery] img onError: placeholder fallback', {
      raw: rawUrl,
      currentSrc: img.src,
    });
    img.src = PLACEHOLDER_IMAGE_URL;
  };

  const previewRawUrl = previewVariant ? renderedImages[previewVariant.id] : undefined;
  const previewSafeUrl = cloudinarySafeUrl(previewRawUrl);
  const successCount = Object.values(downloadStatuses).filter(s => s === 'success').length;
  const errorCount = Object.values(downloadStatuses).filter(s => s === 'error').length;

  return (
    <div className="space-y-4">
      {/* Header Actions */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col space-y-1">
          <div className="flex items-center space-x-3">
            <Button
              variant="outline"
              size="sm"
              onClick={handleSelectAll}
              className="flex items-center space-x-2"
            >
              {selectedVariants.length === variants.length ? (
                <CheckSquare className="h-4 w-4" />
              ) : (
                <Square className="h-4 w-4" />
              )}
              <span>Select All ({variants.length})</span>
            </Button>
            <div className="flex items-center space-x-3 text-sm font-medium">
              <span className="flex items-center text-green-600">
                <CheckCircle2 className="w-4 h-4 mr-1" />
                {successCount} Downloaded
              </span>
              {errorCount > 0 && (
                <span className="flex items-center text-red-600">
                  <AlertCircle className="w-4 h-4 mr-1" />
                  {errorCount} Failed
                </span>
              )}
            </div>
          </div>
          <span className="text-xs text-muted-foreground ml-1">
            {selectedVariants.length} of {variants.length} selected ({successCount} Downloaded, {errorCount} Failed)
          </span>
        </div>

        <div className="flex items-center space-x-2">
          {errorCount > 0 && (
            <Button
              variant="outline"
              onClick={onDownloadFailed}
              disabled={isDownloading}
              className="text-red-600 border-red-200 hover:bg-red-50"
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${isDownloading ? 'animate-spin' : ''}`} />
              Download Failed ({errorCount})
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => onDownloadSelected(selectedVariants)}
            disabled={selectedVariants.length === 0 || isDownloading}
          >
            <Download className="h-4 w-4 mr-2" />
            Download Selected ({selectedVariants.length})
          </Button>
          <Button 
            onClick={onDownloadAll} 
            disabled={isDownloading}
            className="bg-brand-purple hover:bg-brand-purple/90"
          >
            <Download className="h-4 w-4 mr-2" />
            Download All
          </Button>
        </div>
      </div>

      {/* Gallery Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {variants.map((variant) => {
          const imageData = renderedImages[variant.id];

          const isSelected = selectedVariants.includes(variant.id);
          const downloadStatus = downloadStatuses[variant.id] || 'idle';
          const safeImageData = cloudinarySafeUrl(imageData);

          const cardStyles = {
            success: 'ring-2 ring-green-500 bg-green-50/30',
            error: 'ring-2 ring-red-500 bg-red-50/30',
            downloading: 'ring-2 ring-blue-500 animate-pulse',
            idle: isSelected ? 'ring-2 ring-primary' : ''
          };

          return (
            <Card key={variant.id} className={`relative overflow-hidden transition-all ${cardStyles[downloadStatus]}`}>
              <CardContent className="p-2">
                <div className="aspect-[21/27.5] relative bg-white rounded">

                  {useLiveSquarePreview && order ? (
                    <div className="w-full h-full overflow-hidden rounded bg-white flex items-center justify-center">
                      <div className="scale-[0.62] origin-center">
                        <SquareVariantLivePreview
                          order={order}
                          variant={variant}
                          size="large"
                        />
                      </div>
                    </div>
                  ) : imageData ? (
                    <>
                      <img
                        src={safeImageData}
                        data-raw-src={imageData}
                        onError={handleImgError}
                        alt={`Variant with ${variant.centerMember.name} in center`}
                        className={`w-full h-full object-contain rounded transition-opacity ${downloadStatus === 'downloading' ? 'opacity-50' : 'opacity-100'}`}
                      />


                      {/* Status Overlay */}
                      {downloadStatus === 'success' && (
                        <div className="absolute inset-0 flex items-center justify-center bg-green-500/10 pointer-events-none">
                          <div className="bg-white/90 px-2 py-1 rounded-full flex items-center shadow-sm">
                            <CheckCircle2 className="w-3.5 h-3.5 text-green-600 mr-1" />
                            <span className="text-[10px] font-bold text-green-600 uppercase">Downloaded</span>
                          </div>
                        </div>
                      )}

                      {downloadStatus === 'error' && (
                        <div
                          className="absolute inset-0 flex items-center justify-center bg-red-500/10 cursor-pointer"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!isDownloading) onDownloadSelected([variant.id]);
                          }}
                        >
                          <div className="bg-white/90 px-2 py-1 rounded-full flex items-center shadow-sm hover:bg-red-50 transition-colors">
                            <RefreshCw className="w-3.5 h-3.5 text-red-600 mr-1" />
                            <span className="text-[10px] font-bold text-red-600 uppercase">Retry</span>
                          </div>
                        </div>
                      )}

                      {downloadStatus === 'downloading' && (
                        <div className="absolute inset-0 flex items-center justify-center bg-blue-500/5">
                          <div className="bg-white/90 px-2 py-1 rounded-full flex items-center shadow-sm">
                            <RefreshCw className="w-3.5 h-3.5 text-blue-600 mr-1 animate-spin" />
                            <span className="text-[10px] font-bold text-blue-600 uppercase">Downloading...</span>
                          </div>
                        </div>
                      )}
                    </>

                  ) : (
                    <div className="w-full h-full bg-muted animate-pulse rounded flex items-center justify-center">
                      <span className="text-sm text-muted-foreground">Rendering...</span>
                    </div>
                  )}

                  {/* Selection Checkbox */}
                  <div className="absolute top-2 left-2">
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => handleSelectVariant(variant.id)}
                      className="bg-white/80 backdrop-blur-sm"
                    />
                  </div>

                  {/* Action Buttons: preview uses live square layout when available (matches thumbnails); download still needs rendered asset when present */}
                  {(imageData || (useLiveSquarePreview && order)) && (
                    <div className="absolute bottom-2 right-2 flex space-x-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePreviewVariant(variant);
                        }}
                        className="h-8 w-8 p-0 bg-white/80 backdrop-blur-sm"
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      {imageData && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isDownloading}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadSingle(variant.id);
                          }}
                          className={`h-8 w-8 p-0 bg-white/80 backdrop-blur-sm ${downloadStatus === 'success' ? 'text-green-600' : downloadStatus === 'error' ? 'text-red-600' : ''}`}
                        >
                          {downloadStatus === 'downloading' ? (
                            <RefreshCw className="h-4 w-4 animate-spin" />
                          ) : (
                            <Download className="h-4 w-4" />
                          )}
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-2">
                  <p className="text-sm font-medium truncate">{variant.centerMember.name}</p>
                  <p className="text-xs text-muted-foreground">Center Position</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Preview Dialog: same live React grid as thumbnails — server PNGs can mismatch slot layout for some counts */}
      <Dialog open={!!previewVariant} onOpenChange={() => setPreviewVariant(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Preview: {previewVariant?.centerMember.name} in Center
            </DialogTitle>
          </DialogHeader>
          {previewVariant && order && useLiveSquarePreview ? (
            <div className="flex justify-center py-2">
              <div className="max-h-[75vh] overflow-auto flex items-center justify-center">
                <div className="origin-center scale-[0.72] sm:scale-[0.82]">
                  <SquareVariantLivePreview
                    order={order}
                    variant={previewVariant}
                    size="xlarge"
                    mirrorFooterName={false}
                  />
                </div>
              </div>
            </div>
          ) : previewVariant && renderedImages[previewVariant.id] ? (
            <div className="flex justify-center">
              <div className="relative inline-block max-w-full">
                <img
                  src={previewSafeUrl}
                  data-raw-src={previewRawUrl}
                  onError={handleImgError}
                  alt={`Preview of variant with ${previewVariant.centerMember.name} in center`}
                  className="max-w-full max-h-[70vh] object-contain rounded drop-shadow-md"
                />
                <div
                  className="absolute bottom-[2%] right-[2%] text-black font-bold drop-shadow-[0_0_2px_rgba(255,255,255,1)]"
                  style={{
                    fontSize: 'clamp(14px, 4vw, 36px)',
                    WebkitTextStroke: '1px white',
                  }}
                >
                  {previewVariant.centerMember.name}
                </div>
              </div>
            </div>
          ) : previewVariant ? (
            <p className="text-center text-sm text-muted-foreground py-8">
              Preview image is not ready yet. Try again after rendering finishes.
            </p>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
};
