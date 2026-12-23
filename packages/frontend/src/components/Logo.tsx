import { cn } from '@/lib/utils';

/** The mark, in the colour of the text beside it. Icons (public/) have it in white on black. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="3 8 84 84" width={24} height={24} aria-hidden="true" className={cn('block shrink-0', className)}>
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth={23}
        strokeLinecap="round"
        d="M70.8 27.69A30.5 30.5 0 1 0 70.8 72.31"
      />
    </svg>
  );
}
