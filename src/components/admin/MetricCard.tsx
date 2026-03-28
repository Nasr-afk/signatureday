import { LucideIcon, TrendingUp, TrendingDown } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface MetricCardProps {
  title: string;
  value: number | string;
  unit?: string;
  percentChange?: number;
  trend?: 'up' | 'down' | 'neutral';
  icon?: LucideIcon;
  loading?: boolean;
  subtitle?: string;
  className?: string;
}

export const MetricCard = ({
  title,
  value,
  unit = '',
  percentChange,
  trend,
  icon: Icon,
  loading = false,
  subtitle,
  className,
}: MetricCardProps) => {
  if (loading) {
    return (
      <Card className={cn("rounded-2xl shadow-lg p-6 h-[140px]", className)}>
        <div className="space-y-3">
          <Skeleton className="h-4 w-24 opacity-20" />
          <Skeleton className="h-8 w-32 opacity-20" />
          <Skeleton className="h-4 w-20 opacity-20" />
        </div>
      </Card>
    );
  }

  const isGradient = className?.includes('from-');

  return (
    <Card 
      className={cn(
        "relative overflow-hidden rounded-2xl p-5 flex flex-col justify-between min-h-[140px] max-h-[160px] shadow-md hover:scale-[1.02] hover:shadow-xl transition-all duration-200 border-none",
        isGradient ? "text-white" : "bg-white text-slate-900 border border-slate-100",
        className
      )}
    >
      {/* Decorative background circle */}
      <div className="absolute -bottom-5 -right-5 w-24 h-24 rounded-full bg-white/10" />
      
      {/* Top row: label + icon */}
      <div className="flex items-center justify-between">
        <p className={cn(
          "text-xs font-semibold uppercase tracking-widest opacity-80",
          !isGradient && "text-slate-500"
        )}>
          {title}
        </p>
        
        {Icon && (
          <div className={cn(
            "rounded-full p-2 transition-colors",
            isGradient 
              ? "bg-white/20 text-white" 
              : "bg-brand-light text-brand-purple"
          )}>
            <Icon className="h-4 w-4" />
          </div>
        )}
      </div>

      {/* Middle: value */}
      <p className="text-3xl font-bold mt-2">
        {typeof value === 'number' && unit === '₹'
          ? `₹${value.toLocaleString('en-IN')}`
          : typeof value === 'number'
          ? value.toLocaleString('en-IN')
          : value}
        {unit && unit !== '₹' && <span className="text-lg ml-1 opacity-80">{unit}</span>}
      </p>

      {/* Bottom: trend badge */}
      {(percentChange !== undefined || subtitle) && (
        <div className="flex items-center gap-2 mt-3 z-10">
          {percentChange !== undefined && (
            <span className={cn(
              "text-xs font-medium rounded-full px-2 py-0.5",
              isGradient ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
            )}>
              {percentChange > 0 ? '↑' : '↓'} {Math.abs(percentChange).toFixed(1)}%
            </span>
          )}
          {subtitle && (
            <span className={cn(
              "text-xs opacity-70",
              !isGradient && "text-slate-400"
            )}>
              {subtitle}
            </span>
          )}
        </div>
      )}
    </Card>
  );
};
