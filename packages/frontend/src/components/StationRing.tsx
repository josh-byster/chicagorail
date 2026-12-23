import { lineColor, stationById } from '@/map/stations';
import { cn } from '@/lib/utils';

const R = 8;
const ROUND = 2 * Math.PI * R;

/** A station as the map draws it, its ring shared out among the colors of its lines */
export function StationRing({ stopId, className }: { stopId: string; className?: string }) {
  const lines = stationById(stopId)?.lines ?? [];
  const share = ROUND / Math.max(1, lines.length);
  return (
    <svg viewBox="0 0 20 20" fill="none" strokeWidth="4" aria-hidden="true" className={cn('size-5 shrink-0 -rotate-90', className)}>
      {lines.length === 0 && <circle cx="10" cy="10" r={R} className="stroke-muted-foreground" />}
      {lines.map((id, i) => (
        <circle
          key={id}
          cx="10"
          cy="10"
          r={R}
          className="line-stroke"
          style={{ ['--line' as string]: lineColor(id) }}
          strokeDasharray={`${share} ${ROUND - share}`}
          strokeDashoffset={-i * share}
        />
      ))}
    </svg>
  );
}
