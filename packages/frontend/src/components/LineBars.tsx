import { cn } from '@/lib/utils';
import { cta } from '@/map/cta';
import { lineColor, stationById } from '@/map/stations';

/** The lines that stop at a station: a small bar of each one's color, then their names */
export function LineBars({ stopId, className }: { stopId: string; className?: string }) {
  const lines = stationById(stopId)?.lines ?? [];
  if (lines.length === 0) return null;
  // Several of the L's stations share a name with one of Metra's
  const onL = cta.stationById.has(stopId);
  const names = lines.map((id) => cta.lineById.get(id)?.name.replace(/ Line$/, '') ?? id);
  return (
    <span className={cn('flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1', className)}>
      <span aria-hidden="true" className="flex shrink-0 gap-[3px]">
        {lines.map((id) => (
          <span key={id} className="line-fill h-[5px] w-4 rounded-full" style={{ ['--line' as string]: lineColor(id) }} />
        ))}
      </span>
      <span className="text-[13px] leading-tight text-muted-foreground">
        {onL && 'L · '}
        {names.join(', ')}
      </span>
    </span>
  );
}
