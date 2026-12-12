import React from 'react';
import { cn } from '@/utils/cn';

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  glowBorder?: boolean;
  interactive?: boolean;
}

export function GlassCard({
  className,
  glowBorder = false,
  interactive = false,
  children,
  ...props
}: GlassCardProps) {
  return (
    <div
      className={cn(
        'relative rounded-2xl border backdrop-blur-xl transition-all duration-300',
        'bg-white/85 border-slate-200/80 shadow-sm',
        'dark:bg-[#111827]/75 dark:border-slate-800/80 dark:shadow-[0_8px_32px_rgba(0,0,0,0.35)]',
        glowBorder &&
          'before:pointer-events-none before:absolute before:-inset-[1px] before:-z-10 before:rounded-[17px] before:bg-gradient-to-r before:from-[#00D4FF]/40 before:via-[#8B5CF6]/40 before:to-[#10B981]/40 before:opacity-70',
        interactive &&
          'hover:-translate-y-0.5 hover:border-[#00D4FF]/40 hover:shadow-[0_0_28px_rgba(0,212,255,0.14)]',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
