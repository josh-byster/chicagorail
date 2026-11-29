/**
 * A train's run as one bar, from first departure to last arrival.
 *
 * The travelled part is filled in the line's colour with a dot where the train
 * is now. When it's running late, the stretch past the scheduled arrival is
 * amber, so the length of that gap is the delay.
 */

import * as utils from '@/lib/time';
import { formatDuration, journeyFraction } from '@/lib/trainInfo';

interface JourneyBarProps {
  departScheduled: string;
  departExpected: string;
  arriveScheduled: string;
  arriveExpected: string;
  /** Line colour, as #rrggbb */
  color: string;
  now: number;
  /** Only a train on its way gets a dot */
  running: boolean;
}

const ms = (iso: string) => new Date(iso).getTime();
/** A minute either way isn't worth drawing */
const MATTERS_MS = 90_000;

export function JourneyBar({
  departScheduled,
  departExpected,
  arriveScheduled,
  arriveExpected,
  color,
  now,
  running,
}: JourneyBarProps) {
  // The bar runs from the expected departure to the expected arrival, early or late
  const start = ms(departExpected);
  const end = ms(arriveExpected);
  const at = (t: number) => journeyFraction(start, end, t) * 100;

  const late = ms(arriveExpected) - ms(arriveScheduled) >= MATTERS_MS;
  const departShifted = Math.abs(ms(departExpected) - ms(departScheduled)) >= MATTERS_MS;
  const arriveShifted = Math.abs(ms(arriveExpected) - ms(arriveScheduled)) >= MATTERS_MS;
  const progress = running ? at(now) : ms(arriveExpected) <= now ? 100 : 0;
  const rideMinutes = Math.round((ms(arriveExpected) - ms(departExpected)) / 60000);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative h-2 rounded-full bg-muted" aria-hidden="true" data-progress={Math.round(progress)}>
        {/* Where it should be by now, then the run still ahead */}
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${progress}%`, background: color }} />
        {late && (
          <span
            className="absolute inset-y-0 rounded-r-full bg-amber-400/70 dark:bg-amber-500/60"
            style={{ left: `${at(ms(arriveScheduled))}%`, right: `${100 - at(ms(arriveExpected))}%` }}
          />
        )}
        {running && (
          <span
            className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-[3px] ring-card"
            style={{ left: `${progress}%`, background: color }}
          />
        )}
      </div>
      <div className="flex items-start justify-between gap-4 text-sm tabular-nums">
        <Time expected={departExpected} scheduled={departShifted ? departScheduled : null} />
        <span className="pt-0.5 text-xs text-muted-foreground">{formatDuration(rideMinutes)}</span>
        <Time expected={arriveExpected} scheduled={arriveShifted ? arriveScheduled : null} alignEnd />
      </div>
    </div>
  );
}

function Time({ expected, scheduled, alignEnd }: { expected: string; scheduled: string | null; alignEnd?: boolean }) {
  return (
    <span className={`flex items-baseline gap-1.5 ${alignEnd ? 'flex-row-reverse' : ''}`}>
      <span className="font-heading font-bold">{utils.formatTime(expected)}</span>
      {scheduled && <span className="text-xs text-muted-foreground line-through">{utils.formatTime(scheduled)}</span>}
    </span>
  );
}
