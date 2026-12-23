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

/** Darker than the tokens on light surfaces, where those are too pale to read as small text */
const ink = {
  success: 'text-[color-mix(in_oklab,var(--success)_80%,black)] dark:text-success',
  warning: 'text-[color-mix(in_oklab,var(--warning)_78%,black)] dark:text-warning',
  destructive: 'text-[color-mix(in_oklab,var(--destructive)_90%,black)] dark:text-destructive',
};

/** "On time" / "4 min late" / "Canceled", coloured by how much it matters */
export function StatusBadge({ realtime }: { realtime: RealtimePrediction }) {
  const kind = variant[realtime.status];
  return <Badge variant={kind} className={ink[kind]}>{delayLabel(realtime)}</Badge>;
}

/** The same as plain coloured text, where a row already has enough boxes */
export function StatusText({
  realtime,
  place,
  className,
}: {
  realtime: RealtimePrediction;
  /** Where it isn't stopping, when it's skipping one of a rider's two stations */
  place?: string;
  className?: string;
}) {
  return (
    <span className={cn('text-[13px] font-medium whitespace-nowrap', ink[variant[realtime.status]], className)}>
      {delayLabel(realtime)}
      {realtime.status === 'skipped' && place && ` at ${place}`}
    </span>
  );
}

/** This time comes from where the train is. Still, unlike the one by the heading: a list of them pulsing is a distraction */
export function LiveDot() {
  return <span className="size-2 shrink-0 rounded-full bg-success" role="img" aria-label="Live" title="Live" />;
}
