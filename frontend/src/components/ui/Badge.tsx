import React from 'react';
import { cn } from '@/utils/cn';

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'cyan' | 'violet' | 'emerald' | 'neutral' | 'amber' | 'rose';
}

export function Badge({ className, variant = 'cyan', children, ...props }: BadgeProps) {
  const styles = {
    cyan: 'bg-[#00D4FF]/10 text-[#0284C7] dark:text-[#00D4FF] border-[#00D4FF]/30',
    violet: 'bg-[#8B5CF6]/15 text-[#7C3AED] dark:text-[#A78BFA] border-[#8B5CF6]/30',
    emerald: 'bg-[#10B981]/15 text-[#059669] dark:text-[#10B981] border-[#10B981]/30',
    amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    rose: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    neutral:
      'bg-slate-200/70 dark:bg-slate-800/80 text-slate-700 dark:text-[#94A3B8] border-slate-300 dark:border-slate-700',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        styles[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}
