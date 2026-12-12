import React, { useRef, useState } from 'react';
import { cn } from '@/utils/cn';
import { useUIStore } from '@/stores/uiStore';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  magnetic?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      magnetic = false,
      loading = false,
      disabled,
      children,
      onMouseMove,
      onMouseLeave,
      ...props
    },
    ref
  ) => {
    const reducedMotion = useUIStore((s) => s.reducedMotion);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const innerRef = useRef<HTMLButtonElement | null>(null);

    const setRefs = (el: HTMLButtonElement | null) => {
      innerRef.current = el;
      if (typeof ref === 'function') ref(el);
      else if (ref) ref.current = el;
    };

    const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
      if (magnetic && !reducedMotion && innerRef.current) {
        const rect = innerRef.current.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width - 0.5) * 8;
        const y = ((e.clientY - rect.top) / rect.height - 0.5) * 8;
        setOffset({ x, y });
      }
      onMouseMove?.(e);
    };

    const handleMouseLeave = (e: React.MouseEvent<HTMLButtonElement>) => {
      if (offset.x !== 0 || offset.y !== 0) setOffset({ x: 0, y: 0 });
      onMouseLeave?.(e);
    };

    const variants = {
      primary:
        'bg-gradient-to-r from-[#00D4FF] to-[#8B5CF6] text-[#050816] font-semibold shadow-[0_0_24px_rgba(0,212,255,0.28)] hover:shadow-[0_0_32px_rgba(0,212,255,0.45)] hover:brightness-110',
      secondary:
        'bg-slate-200 dark:bg-[#1E293B] text-slate-900 dark:text-[#F8FAFC] border border-slate-300 dark:border-slate-700 hover:bg-slate-300 dark:hover:bg-slate-800',
      outline:
        'border border-[#00D4FF]/40 text-slate-900 dark:text-[#F8FAFC] bg-white/50 dark:bg-[#0B1120]/70 hover:border-[#00D4FF] hover:bg-[#00D4FF]/10',
      ghost:
        'text-slate-700 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC] hover:bg-slate-200/70 dark:hover:bg-white/5',
      danger:
        'bg-rose-600 text-white hover:bg-rose-500 shadow-[0_0_20px_rgba(244,63,94,0.25)]',
    };

    const sizes = {
      sm: 'h-8 px-3 text-xs rounded-lg',
      md: 'h-10 px-4 text-sm rounded-xl',
      lg: 'h-12 px-6 text-base rounded-xl',
    };

    return (
      <button
        ref={setRefs}
        disabled={disabled || loading}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={
          magnetic && !reducedMotion
            ? { transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }
            : undefined
        }
        className={cn(
          'inline-flex items-center justify-center gap-2 font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D4FF] disabled:opacity-50 disabled:pointer-events-none',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      >
        {loading && (
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
            aria-hidden="true"
          />
        )}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';
