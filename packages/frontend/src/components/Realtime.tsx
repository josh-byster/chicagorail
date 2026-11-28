import type { RealtimePrediction } from '@/types/transit';
import * as utils from '@/lib/time';
import { delayLabel } from '@/lib/trainInfo';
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

/** The scheduled time, shown when the live estimate differs from it */
export function RealtimeNote({ realtime, scheduled }: { realtime: RealtimePrediction; scheduled: string }) {
  if (realtime.status === 'on_time') return null;
  return <span className="tabular-nums">scheduled {utils.formatTime(scheduled)}</span>;
}
