import React from 'react';
import { LucideIcon } from 'lucide-react';

interface MetricCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  description?: string;
  change?: {
    value: number | string;
    type: 'positive' | 'negative' | 'neutral';
  };
  className?: string;
  iconClassName?: string;
  progressBar?: {
    percentage: number;
    colorClass?: string;
  };
}

export default function MetricCard({
  title,
  value,
  icon: Icon,
  description,
  change,
  className = '',
  iconClassName = '',
  progressBar
}: MetricCardProps) {
  return (
    <div className={`group relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800/80 bg-white dark:bg-neutral-950 p-5 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-md hover:border-indigo-500/30 dark:hover:border-indigo-400/20 ${className}`}>
      {/* Background radial glow */}
      <div className="absolute -right-12 -top-12 h-24 w-24 rounded-full bg-indigo-500/5 blur-2xl transition-all duration-500 group-hover:scale-150 group-hover:bg-indigo-500/10" />

      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
          {title}
        </span>
        <div className={`rounded-xl bg-neutral-50 dark:bg-neutral-900/50 p-2.5 text-neutral-400 dark:text-neutral-500 group-hover:bg-indigo-50 dark:group-hover:bg-indigo-950/40 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-all duration-300 ${iconClassName}`}>
          <Icon className="h-4.5 w-4.5 transition-transform duration-300 group-hover:scale-110" />
        </div>
      </div>

      <div className="mt-3.5 space-y-1">
        <h3 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white group-hover:text-indigo-950 dark:group-hover:text-neutral-100 transition-colors">
          {value}
        </h3>
        
        {description && (
          <p className="text-[11px] text-neutral-400 dark:text-neutral-500 font-mono">
            {description}
          </p>
        )}

        {change && (
          <div className="flex items-center gap-1.5 pt-1 text-[11px] font-semibold">
            <span className={`rounded-full px-1.5 py-0.5 ${
              change.type === 'positive' 
                ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-400' 
                : change.type === 'negative' 
                  ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/30 dark:text-rose-400' 
                  : 'bg-neutral-50 text-neutral-600 dark:bg-neutral-900 dark:text-neutral-400'
            }`}>
              {change.type === 'positive' && '+'}
              {change.value}
            </span>
            <span className="text-neutral-400 dark:text-neutral-500">vs last month</span>
          </div>
        )}
      </div>

      {progressBar && (
        <div className="mt-4 space-y-1.5">
          <div className="h-1.5 w-full rounded-full bg-neutral-100 dark:bg-neutral-900 overflow-hidden">
            <div 
              className={`h-full rounded-full transition-all duration-500 ${progressBar.colorClass || 'bg-indigo-600 dark:bg-indigo-400'}`}
              style={{ width: `${progressBar.percentage}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
