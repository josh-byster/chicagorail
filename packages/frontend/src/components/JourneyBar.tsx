/**
 * A train's run as one bar, from first departure to last arrival.
 *
 * The travelled part is filled in the line's colour with a dot where the train
 * is now. When it's running late, the stretch past the scheduled arrival is
 * amber (outlined on a slab of the line's colour, where amber may not show),
 * so the length of that gap is the delay.
 */

import { expected, expectedMs, isShifted } from '@/lib/liveTime';
import { formatDuration, formatTime } from '@/lib/time';
import { journeyFraction } from '@/lib/trainInfo';
import type { LiveCall } from '@/types/transit';

interface JourneyBarProps {
  departs: LiveCall;
  arrives: LiveCall;
  /** Line colour, as #rrggbb */
  color: string;
  now: number;
  /** Only a train on its way gets a dot */
  running: boolean;
  /** On a slab of the line's colour: everything in one ink */
  onSlab?: boolean;
}

export function JourneyBar({
  departs,
  arrives,
  color,
  now,
  running,
  onSlab = false,
}: JourneyBarProps) {
  // The bar runs from the expected departure to the expected arrival, early or late
  const start = expectedMs(departs);
  const end = expectedMs(arrives);
  const at = (t: number) => journeyFraction(start, end, t) * 100;

  const due = Date.parse(arrives.scheduled);
  const late = isShifted(arrives) && end > due;
  const progress = running ? at(now) : end <= now ? 100 : 0;

  return (
    <div className="flex flex-col gap-2">
      <div className="relative h-2 rounded-full bg-foreground/15" aria-hidden="true" data-progress={Math.round(progress)}>
        {/* Where it should be by now, then the run still ahead */}
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${progress}%`, background: color }} />
        {late && (
          <span
            className={
              onSlab
                ? 'absolute inset-y-0 rounded-r-full border-2 border-foreground bg-(--line)'
                : 'absolute inset-y-0 rounded-r-full bg-amber-400/70 dark:bg-amber-500/60'
            }
            style={{ left: `${at(due)}%`, right: 0 }}
          />
        )}
        {running && (
          <span
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ${
              onSlab ? 'size-5 border-4 border-(--line)' : 'size-3.5'
            }`}
            style={{ left: `${progress}%` }}
          />
        )}
      </div>
      <div className="flex items-start justify-between gap-3 text-sm whitespace-nowrap tabular-nums">
        <Time call={departs} />
        <span className="pt-0.5 text-xs text-muted-foreground">{formatDuration(Math.round((end - start) / 60000))}</span>
        <Time call={arrives} alignEnd />
      </div>
    </div>
  );
}

function Time({ call, alignEnd }: { call: LiveCall; alignEnd?: boolean }) {
  return (
    <span className={`flex items-baseline gap-1.5 ${alignEnd ? 'flex-row-reverse' : ''}`}>
      <span className="font-heading font-bold">{formatTime(expected(call))}</span>
      {isShifted(call) && (
        <span className="text-xs text-muted-foreground line-through">{formatTime(call.scheduled)}</span>
      )}
    </span>
  );
}
