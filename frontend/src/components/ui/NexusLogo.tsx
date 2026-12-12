import { cn } from '@/utils/cn';

interface NexusLogoProps {
  className?: string;
  showText?: boolean;
  compact?: boolean;
}

export function NexusLogo({ className, showText = true, compact = false }: NexusLogoProps) {
  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#00D4FF] via-[#3B82F6] to-[#8B5CF6] p-[1.5px] shadow-[0_0_20px_rgba(0,212,255,0.3)]">
        <div className="flex h-full w-full items-center justify-center rounded-[10px] bg-[#050816]">
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" stroke="#00D4FF" strokeWidth="1.75" />
            <circle cx="5" cy="6" r="1.75" fill="#8B5CF6" />
            <circle cx="19" cy="6" r="1.75" fill="#00D4FF" />
            <circle cx="5" cy="18" r="1.75" fill="#10B981" />
            <circle cx="19" cy="18" r="1.75" fill="#8B5CF6" />
            <path
              d="M6.5 7.3L9.8 10.1M17.5 7.3L14.2 10.1M6.5 16.7L9.8 13.9M17.5 16.7L14.2 13.9"
              stroke="url(#nexus-grad)"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <defs>
              <linearGradient id="nexus-grad" x1="5" y1="6" x2="19" y2="18" gradientUnits="userSpaceOnUse">
                <stop stopColor="#00D4FF" />
                <stop offset="1" stopColor="#8B5CF6" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      </div>
      {showText && (
        <div className="flex flex-col leading-none">
          <span className="font-display text-base font-bold tracking-wider text-slate-900 dark:text-[#F8FAFC]">
            NEXUS <span className="text-[#00D4FF]">AI</span>
          </span>
          {!compact && (
            <span className="text-[10px] font-medium tracking-widest uppercase text-slate-500 dark:text-[#94A3B8]">
              Autonomous Data Scientist
            </span>
          )}
        </div>
      )}
    </div>
  );
}
