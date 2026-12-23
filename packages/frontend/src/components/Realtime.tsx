import type { RealtimePrediction } from '@/types/transit';
import { delayLabel } from '@/lib/liveTime';
import { cn } from '@/lib/utils';
import { Badge } from './ui/badge';

const variant = {
  on_time: 'success',
  early: 'success',
  late: 'warning',
  canceled: 'destructive',
  skipped: 'destructive',
} as const;

/** "On time" / "4 min late" / "Canceled", coloured by how much it matters */
export function StatusBadge({ realtime }: { realtime: RealtimePrediction }) {
  return <Badge variant={variant[realtime.status]}>{delayLabel(realtime)}</Badge>;
}

const ink = { success: 'text-success', warning: 'text-warning', destructive: 'text-destructive' };

/** The same as plain coloured text, where a row already has enough boxes */
export function StatusText({ realtime, className }: { realtime: RealtimePrediction; className?: string }) {
  return (
    <span className={cn('text-[13px] font-medium whitespace-nowrap', ink[variant[realtime.status]], className)}>
      {delayLabel(realtime)}
    </span>
  );
}
