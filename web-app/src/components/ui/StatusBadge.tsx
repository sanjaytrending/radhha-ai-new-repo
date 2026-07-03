import React from 'react';

type BadgeVariant = 'success' | 'warning' | 'error' | 'info' | 'neutral' | 'brand';

interface StatusBadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
  dotClassName?: string;
  showDot?: boolean;
}

const VARIANT_MAP: Record<BadgeVariant, { bg: string; text: string; dot: string }> = {
  success: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-100 dark:border-emerald-900/40',
    text: 'text-emerald-700 dark:text-emerald-400',
    dot: 'bg-emerald-500'
  },
  warning: {
    bg: 'bg-amber-50 dark:bg-amber-950/30 border-amber-100 dark:border-amber-900/40',
    text: 'text-amber-700 dark:text-amber-400',
    dot: 'bg-amber-500'
  },
  error: {
    bg: 'bg-rose-50 dark:bg-rose-950/30 border-rose-100 dark:border-rose-900/40',
    text: 'text-rose-700 dark:text-rose-400',
    dot: 'bg-rose-500'
  },
  info: {
    bg: 'bg-blue-50 dark:bg-blue-950/30 border-blue-100 dark:border-blue-900/40',
    text: 'text-blue-700 dark:text-blue-400',
    dot: 'bg-blue-500'
  },
  neutral: {
    bg: 'bg-neutral-50 dark:bg-neutral-900/50 border-neutral-150 dark:border-neutral-800',
    text: 'text-neutral-600 dark:text-neutral-400',
    dot: 'bg-neutral-400'
  },
  brand: {
    bg: 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-100 dark:border-indigo-900/40',
    text: 'text-indigo-700 dark:text-indigo-400',
    dot: 'bg-indigo-500'
  }
};

export default function StatusBadge({
  children,
  variant = 'neutral',
  className = '',
  dotClassName = '',
  showDot = true
}: StatusBadgeProps) {
  const styles = VARIANT_MAP[variant];

  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-tight transition-colors duration-200 ${styles.bg} ${styles.text} ${className}`}>
      {showDot && (
        <span className={`h-1.5 w-1.5 rounded-full ${styles.dot} ${dotClassName}`} />
      )}
      {children}
    </span>
  );
}
