/**
 * A train's run as one bar, from first departure to last arrival.
 *
 * The travelled part is filled in the line's colour with a dot where the train
 * is now. Being late isn't drawn on it: a marked stretch at the end read as
 * something else, and the crossed-out time below already says it.
 */

import { expected, expectedMs, isShifted } from '@/lib/liveTime';
import { formatDuration, formatTime } from '@/lib/time';
import { journeyFraction } from '@/lib/trainInfo';
import { RunBar } from './RunBar';
import type { LiveCall } from '@/types/transit';

interface JourneyBarProps {
  departs: LiveCall;
  arrives: LiveCall;
  /** Line colour, as #rrggbb */
  color: string;
  now: number;
  /** Only a train on its way gets a dot */
  running: boolean;
}

export function JourneyBar({
  departs,
  arrives,
  color,
  now,
  running,
}: JourneyBarProps) {
  // The bar runs from the expected departure to the expected arrival, early or late
  const start = expectedMs(departs);
  const end = expectedMs(arrives);
  const progress = running ? journeyFraction(start, end, now) : end <= now ? 1 : 0;

  return (
    <div className="flex flex-col gap-2">
      <RunBar className="h-1.5" fraction={progress} color={color} running={running} />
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
