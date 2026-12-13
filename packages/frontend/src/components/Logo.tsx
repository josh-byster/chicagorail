import { cn } from '@/lib/utils';

export function Logo({ className }: { className?: string }) {
  return <img src="/logo.svg" alt="" width={24} height={24} className={cn('block shrink-0', className)} />;
}
