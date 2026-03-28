import React from 'react';
import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StatCardProps {
  title: string;
  value: string | number | undefined;
  trend?: number;
  trendLabel?: string;
  icon: LucideIcon;
  color: 'purple' | 'pink' | 'orange' | 'deepPurple';
  isLoading?: boolean;
}

export const StatCard = ({ 
  title, 
  value, 
  trend, 
  trendLabel, 
  icon: Icon, 
  color, 
  isLoading 
}: StatCardProps) => {
  const colorMap = {
    purple:     { bg: '#F3EEFE', iconBg: '#7C3AED', titleColor: '#7C3AED', valueColor: '#5B21B6', trendBg: 'rgba(124,58,237,0.15)', trendText: '#5B21B6' },
    pink:       { bg: '#FDF2F8', iconBg: '#EC4899', titleColor: '#EC4899', valueColor: '#9D174D', trendBg: 'rgba(236,72,153,0.15)', trendText: '#9D174D' },
    orange:     { bg: '#FEF0EB', iconBg: '#E85D2F', titleColor: '#E85D2F', valueColor: '#9A3412', trendBg: 'rgba(232,93,47,0.15)',  trendText: '#9A3412' },
    deepPurple: { bg: '#F5EEFE', iconBg: '#9333EA', titleColor: '#9333EA', valueColor: '#6B21A8', trendBg: 'rgba(147,51,234,0.15)', trendText: '#6B21A8' },
  };
  
  const c = colorMap[color];

  return (
    <div
      className="rounded-2xl p-5 flex flex-col gap-3 hover:scale-[1.02] transition-all duration-200 shadow-sm border border-transparent hover:border-white/50"
      style={{ background: c.bg }}
    >
      {/* Icon */}
      <div 
        className="w-9 h-9 rounded-xl flex items-center justify-center shadow-sm" 
        style={{ background: c.iconBg }}
      >
        <Icon className="w-4 h-4 text-white" />
      </div>

      {/* Value — show skeleton while loading */}
      {isLoading ? (
        <div className="h-8 w-24 rounded-lg animate-pulse bg-white/60" />
      ) : (
        <p className="text-2xl font-black tracking-tight" style={{ color: c.valueColor }}>
          {value ?? '—'}
        </p>
      )}

      {/* Title */}
      <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: c.titleColor }}>
        {title}
      </p>

      {/* Trend badge — only show if trend data exists */}
      {!isLoading && trend !== undefined && (
        <span
          className="text-[10px] font-bold px-2 py-0.5 rounded-full w-fit flex items-center gap-1"
          style={{ background: c.trendBg, color: c.trendText }}
        >
          {Number(trend) >= 0 ? '↑' : '↓'} {Math.abs(trend)}% {trendLabel}
        </span>
      )}
      
      {/* Fallback for trendLabel when no trend but label exists */}
      {!isLoading && trend === undefined && trendLabel && (
        <span
          className="text-[9px] font-medium opacity-60 w-fit"
          style={{ color: c.titleColor }}
        >
          {trendLabel}
        </span>
      )}
    </div>
  );
};
