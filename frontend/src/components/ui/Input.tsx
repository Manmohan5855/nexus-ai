import React from 'react';
import { cn } from '@/utils/cn';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, id, ...props }, ref) => {
    const inputId = id || props.name;
    return (
      <div className="space-y-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-medium uppercase tracking-wider text-slate-600 dark:text-[#94A3B8]"
          >
            {label}
          </label>
        )}
        <input
          id={inputId}
          ref={ref}
          className={cn(
            'w-full rounded-xl border px-3.5 py-2.5 text-sm transition-colors outline-none',
            'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400',
            'dark:bg-[#0B1120] dark:border-slate-700 dark:text-[#F8FAFC] dark:placeholder:text-slate-500',
            'focus:border-[#00D4FF] focus:ring-2 focus:ring-[#00D4FF]/20',
            error && 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20',
            className
          )}
          {...props}
        />
        {error && <p className="text-xs text-rose-500">{error}</p>}
      </div>
    );
  }
);
Input.displayName = 'Input';
