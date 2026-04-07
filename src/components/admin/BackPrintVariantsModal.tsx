import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { Order } from '@/types/admin';
import { BackPrintRenderer } from './BackPrintRenderer';
import { BackPrintVariantsGallery } from './BackPrintVariantsGallery';
import { toast } from 'sonner';

interface BackPrintVariantsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: Order;
}

export const BackPrintVariantsModal: React.FC<BackPrintVariantsModalProps> = ({
  open,
  onOpenChange,
  order,
}) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [renderedImages, setRenderedImages] = useState<Record<string, string>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [downloadStatuses, setDownloadStatuses] = useState<Record<string, 'idle' | 'downloading' | 'success' | 'error'>>({});
  
  // Track active downloads to prevent duplicates
  const activeDownloadsRef = useRef<Set<string>>(new Set());

  const members = order.members || [];

  useEffect(() => {
    if (open) {
      if (members.length === 0) {
        setError('No members found in this order');
        return;
      }
      
      // Start generating
      setIsGenerating(true);
      setProgress(0);
      setRenderedImages({});
      setCurrentIndex(0);
      setError(null);
      setDownloadStatuses({});
      activeDownloadsRef.current.clear();
    } else {
      // Reset when closed
      setIsGenerating(false);
      setProgress(0);
      setRenderedImages({});
      setCurrentIndex(0);
      setDownloadStatuses({});
      activeDownloadsRef.current.clear();
    }
  }, [open, members.length]);

  const handleRendered = (memberId: string, dataUrl: string) => {
    setRenderedImages(prev => ({ ...prev, [memberId]: dataUrl }));
    
    const nextIndex = currentIndex + 1;
    const newProgress = Math.min((nextIndex / members.length) * 100, 100);
    setProgress(newProgress);

    if (nextIndex < members.length) {
      setCurrentIndex(nextIndex);
    } else {
      setIsGenerating(false);
      toast.success(`Generated ${members.length} back prints successfully`);
    }
  };

  const handleDownloadSelected = async (memberIds: string[]) => {
    if (memberIds.length === 0) return;

    // Filter out already downloading ones
    const toProcess = memberIds.filter(id => !activeDownloadsRef.current.has(id));
    if (toProcess.length === 0) return;

    toast.info(`Starting download of ${toProcess.length} back prints...`);

    for (let i = 0; i < toProcess.length; i++) {
      const id = toProcess[i];
      const imageData = renderedImages[id];
      if (!imageData) continue;

      const member = members.find(m => m.id === id);
      if (!member) continue;

      const name = member.name || 'member';
      const baseFilename = `back-print-${name.replace(/\s+/g, '-').toLowerCase()}`;

      // Mark as active
      activeDownloadsRef.current.add(id);
      setDownloadStatuses(prev => ({ ...prev, [id]: 'downloading' }));

      try {
        // Create downlad link
        const link = document.createElement('a');
        link.href = imageData;
        link.download = `${baseFilename}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        // Mark success
        setDownloadStatuses(prev => ({ ...prev, [id]: 'success' }));
      } catch (err) {
        console.error(`Failed to download ${id}:`, err);
        setDownloadStatuses(prev => ({ ...prev, [id]: 'error' }));
      } finally {
        activeDownloadsRef.current.delete(id);
      }

      // Add a small stagger delay if downloading multiple files
      if (toProcess.length > 1 && i < toProcess.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 400));
      }
    }
  };

  const handleDownloadSingle = (memberId: string) => {
    handleDownloadSelected([memberId]);
  };

  const handleDownloadAll = () => {
    handleDownloadSelected(members.map(m => m.id));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Generate Back Print Variants</DialogTitle>
        </DialogHeader>

        {error ? (
          <div className="text-center py-12">
            <p className="text-destructive font-medium">{error}</p>
            <Button variant="outline" className="mt-4" onClick={() => onOpenChange(false)}>Close</Button>
          </div>
        ) : isGenerating ? (
          <div className="text-center py-12 space-y-6">
            <div className="space-y-2">
              <h3 className="text-lg font-medium text-brand-purple">Generating Back Prints...</h3>
              <p className="text-sm text-muted-foreground">
                Processing {Object.keys(renderedImages).length} of {members.length} members
              </p>
            </div>
            <Progress value={progress} className="max-w-md mx-auto h-2" />
            
            {members[currentIndex] && (
              <p className="text-xs text-muted-foreground animate-pulse">
                Rendering: {members[currentIndex].name}
              </p>
            )}

            {/* Background renderer */}
            {members[currentIndex] && (
              <BackPrintRenderer 
                key={members[currentIndex].id}
                order={order}
                member={members[currentIndex]}
                onRendered={handleRendered}
              />
            )}
          </div>
        ) : (
          <div className="py-4">
            <BackPrintVariantsGallery
              order={order}
              renderedImages={renderedImages}
              downloadStatuses={downloadStatuses}
              onDownloadSelected={handleDownloadSelected}
              onDownloadAll={handleDownloadAll}
              onDownloadSingle={handleDownloadSingle}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
