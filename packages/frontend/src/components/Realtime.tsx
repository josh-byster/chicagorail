import type { RealtimePrediction } from '@/types/transit';
import { delayLabel } from '@/lib/liveTime';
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
