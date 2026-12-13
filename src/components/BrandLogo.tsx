import { cn } from '../utils/cn';

interface BrandLogoProps {
  compact?: boolean;
  className?: string;
}

export function BrandLogo({ compact = false, className }: BrandLogoProps) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0', className)}>
      <svg
        width="26"
        height="26"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1"
          y="1"
          width="26"
          height="26"
          rx="6"
          className="fill-[#131720] dark:fill-[#131720] stroke-[#2C354A]"
          strokeWidth="1.25"
        />
        <path
          d="M8.5 14H14M14 14L19.5 9.5M14 14L19.5 18.5"
          stroke="#6366F1"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="8" cy="14" r="2.6" fill="#22D3EE" />
        <circle cx="14" cy="14" r="2.2" fill="#6366F1" />
        <circle cx="20" cy="9.2" r="2.3" fill="#F1F5F9" />
        <circle cx="20" cy="18.8" r="2.3" fill="#94A3B8" />
      </svg>
      {!compact && (
        <span className="text-[15px] font-semibold tracking-[-0.02em] text-slate-900 dark:text-[#F1F5F9]">
          ChainReaction
        </span>
      )}
    </span>
  );
}
