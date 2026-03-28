import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  itemLabel?: string;
  className?: string;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
  itemLabel = 'results',
  className,
}) => {
  if (totalPages <= 1 && totalItems <= pageSize) return null;

  const startRecord = (currentPage - 1) * pageSize + 1;
  const endRecord = Math.min(currentPage * pageSize, totalItems);

  const pages = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    // Show 1, 2, 3 ... 9, 10 pattern
    if (currentPage <= 3) {
      pages.push(1, 2, 3, 4, '...', totalPages);
    } else if (currentPage >= totalPages - 2) {
      pages.push(1, '...', totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
    } else {
      pages.push(1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages);
    }
  }

  return (
    <div className={cn("flex flex-col sm:flex-row items-center justify-between gap-4 py-4 px-2", className)}>
      <div className="flex items-center gap-4">
        <p className="text-sm text-gray-500">
          Showing <span className="font-medium text-gray-700">{startRecord}–{endRecord}</span> of{" "}
          <span className="font-medium text-gray-700">{totalItems}</span> {itemLabel}
        </p>
        
        {onPageSizeChange && (
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="text-sm border-slate-200 rounded-lg bg-white px-2 py-1 outline-none focus:ring-2 focus:ring-brand-purple transition-all"
          >
            {[10, 25, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size} per page
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="flex items-center gap-1">
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className={cn(
            "px-3 py-1.5 rounded-lg text-sm border flex items-center gap-1 transition-colors",
            currentPage === 1 
              ? "text-gray-400 border-gray-100 cursor-not-allowed bg-gray-50" 
              : "text-gray-600 border-slate-200 hover:bg-brand-light hover:text-brand-purple hover:border-brand-purple/20"
          )}
        >
          <ChevronLeft className="h-4 w-4" />
          Prev
        </button>

        <div className="hidden sm:flex items-center gap-1">
          {pages.map((page, idx) => (
            page === '...' ? (
              <span key={`dots-${idx}`} className="px-3 py-1.5 text-gray-400">...</span>
            ) : (
              <button
                key={page}
                onClick={() => onPageChange(page as number)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-sm font-semibold transition-all min-w-[36px]",
                  currentPage === page
                    ? "bg-brand-purple text-white shadow-md shadow-brand-purple/20"
                    : "text-gray-600 hover:bg-brand-light"
                )}
              >
                {page}
              </button>
            )
          ))}
        </div>
        
        <div className="sm:hidden text-sm font-medium text-gray-500 px-2">
          Page {currentPage} of {totalPages}
        </div>

        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          className={cn(
            "px-3 py-1.5 rounded-lg text-sm border flex items-center gap-1 transition-colors",
            currentPage === totalPages
              ? "text-gray-400 border-gray-100 cursor-not-allowed bg-gray-50"
              : "text-gray-600 border-slate-200 hover:bg-brand-light hover:text-brand-purple hover:border-brand-purple/20"
          )}
        >
          Next
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
