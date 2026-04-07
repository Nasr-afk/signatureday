import React, { useState } from 'react';
import { Download, Eye, CheckSquare, Square, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Order } from '@/types/admin';
import { toast } from 'sonner';

interface BackPrintVariantsGalleryProps {
  order: Order;
  renderedImages: Record<string, string>;
  downloadStatuses: Record<string, 'idle' | 'downloading' | 'success' | 'error'>;
  onDownloadSelected: (memberIds: string[]) => void;
  onDownloadAll: () => void;
  onDownloadSingle: (memberId: string) => void;
}

export const BackPrintVariantsGallery: React.FC<BackPrintVariantsGalleryProps> = ({
  order,
  renderedImages,
  downloadStatuses,
  onDownloadSelected,
  onDownloadAll,
  onDownloadSingle,
}) => {
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [previewMemberId, setPreviewMemberId] = useState<string | null>(null);

  const members = order.members || [];
  const renderedCount = Object.keys(renderedImages).length;

  const handleSelectAll = () => {
    if (selectedMembers.length === members.length) {
      setSelectedMembers([]);
    } else {
      setSelectedMembers(members.map(m => m.id));
    }
  };

  const handleSelectMember = (memberId: string) => {
    setSelectedMembers(prev =>
      prev.includes(memberId)
        ? prev.filter(id => id !== memberId)
        : [...prev, memberId]
    );
  };

  const handleDownloadSingle = (memberId: string) => {
    onDownloadSingle(memberId);
  };

  return (
    <div className="space-y-4">
      {/* Header Actions */}
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleSelectAll}
            className="flex items-center space-x-2"
          >
            {selectedMembers.length === members.length ? (
              <CheckSquare className="h-4 w-4" />
            ) : (
              <Square className="h-4 w-4" />
            )}
            <span>Select All ({members.length})</span>
          </Button>
          <span className="text-sm text-muted-foreground">
            {selectedMembers.length} of {members.length} selected
          </span>
        </div>

        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            onClick={() => onDownloadSelected(selectedMembers)}
            disabled={selectedMembers.length === 0}
          >
            <Download className="h-4 w-4 mr-2" />
            Download Selected ({selectedMembers.length})
          </Button>
          <Button onClick={onDownloadAll} className="bg-brand-purple hover:bg-brand-purple/90">
            <Download className="h-4 w-4 mr-2" />
            Download All
          </Button>
        </div>
      </div>

      {/* Gallery Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {members.map((member) => {
          const imageData = renderedImages[member.id];
          const isSelected = selectedMembers.includes(member.id);

          return (
            <Card key={member.id} className={`relative overflow-hidden transition-all ${isSelected ? 'ring-2 ring-primary' : ''}`}>
              <CardContent className="p-2">
                <div className="aspect-[21/27.5] relative bg-white rounded">
                  {imageData ? (
                    <img
                      src={imageData}
                      alt={`Back print for ${member.name}`}
                      className="w-full h-full object-contain rounded"
                    />
                  ) : (
                    <div className="w-full h-full bg-muted animate-pulse rounded flex items-center justify-center text-center p-4">
                      <span className="text-xs text-muted-foreground">Rendering Back Print...</span>
                    </div>
                  )}

                  {/* Status Overlay */}
                  {imageData && downloadStatuses[member.id] && downloadStatuses[member.id] !== 'idle' && (
                    <div className="absolute inset-0 bg-black/20 flex items-center justify-center backdrop-blur-[1px]">
                      {downloadStatuses[member.id] === 'downloading' && (
                        <div className="bg-white/90 px-3 py-1.5 rounded-full flex items-center space-x-2 text-brand-purple shadow-lg">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span className="text-xs font-bold uppercase tracking-wider">Downloading</span>
                        </div>
                      )}
                      {downloadStatuses[member.id] === 'success' && (
                        <div className="bg-green-500/90 px-3 py-1.5 rounded-full flex items-center space-x-2 text-white shadow-lg">
                          <CheckCircle2 className="h-4 w-4" />
                          <span className="text-xs font-bold uppercase tracking-wider">Saved</span>
                        </div>
                      )}
                      {downloadStatuses[member.id] === 'error' && (
                        <div className="bg-red-500/90 px-3 py-1.5 rounded-full flex items-center space-x-2 text-white shadow-lg">
                          <AlertCircle className="h-4 w-4" />
                          <span className="text-xs font-bold uppercase tracking-wider">Error</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Selection Checkbox */}
                  <div className="absolute top-2 left-2">
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => handleSelectMember(member.id)}
                      className="bg-white/80 backdrop-blur-sm shadow-sm"
                    />
                  </div>

                  {/* Action Buttons */}
                  {imageData && (
                    <div className="absolute bottom-2 right-2 flex space-x-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setPreviewMemberId(member.id)}
                        className="h-8 w-8 p-0 bg-white/80 backdrop-blur-sm shadow-sm hover:bg-white"
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant={downloadStatuses[member.id] === 'error' ? 'destructive' : 'secondary'}
                        onClick={() => handleDownloadSingle(member.id)}
                        disabled={downloadStatuses[member.id] === 'downloading'}
                        className={`h-8 w-8 p-0 bg-white/80 backdrop-blur-sm shadow-sm hover:bg-white ${downloadStatuses[member.id] === 'error' ? 'text-white' : ''}`}
                      >
                        {downloadStatuses[member.id] === 'downloading' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Download className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                  )}
                </div>

                <div className="mt-2">
                  <p className="text-sm font-medium truncate">{member.name}</p>
                  <p className="text-xs text-muted-foreground">Back Print</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Preview Dialog */}
      <Dialog open={!!previewMemberId} onOpenChange={() => setPreviewMemberId(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              Preview: {members.find(m => m.id === previewMemberId)?.name} Back Print
            </DialogTitle>
          </DialogHeader>
          {previewMemberId && renderedImages[previewMemberId] && (
            <div className="flex justify-center">
              <img
                src={renderedImages[previewMemberId]}
                alt={`Preview of back print`}
                className="max-w-full max-h-[70vh] object-contain rounded-lg shadow-lg border"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
