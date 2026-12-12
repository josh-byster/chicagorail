import { cn } from '@/lib/utils';

/** The Chicago Rail mark: the C, the track and the Chicago star. */
export function Logo({ className }: { className?: string }) {
  return <img src="/logo.png" alt="" width={128} height={128} className={cn('shrink-0 rounded-full', className)} />;
}
