/**
 * A saved trip, showing its next real departure and the ones after it.
 */

import { Link } from 'react-router-dom';
import { useNow } from '@/hooks/useNow';
import type { SavedTrip } from '@/hooks/useSavedTrips';
import { useDirectTrips } from '@/hooks/useTrips';
import { homePath } from '@/lib/links';
import { expected, isShifted, nextTrip, rideMinutes } from '@/lib/liveTime';
import { chicagoToday, formatClock, formatDuration, formatTime } from '@/lib/time';
import { calledOff, laterTrips, offLabel, waitFor } from '@/lib/upNext';
import { RouteTile } from './RouteBadge';
import { Ticker } from './Ticker';
import { Running } from './UpNext';

export function SavedTripCard({ trip }: { trip: SavedTrip }) {
  const now = useNow();
  const { origin, destination } = trip;
  const { trips, error } = useDirectTrips(origin.stop_id, destination.stop_id, chicagoToday());

  const next = trips && nextTrip(trips, now);
  const wait = next && waitFor(next.departure, now);
  const off = trips ? calledOff(trips, next, now) : [];
  const later = trips && next ? laterTrips(trips, next, 2) : [];
  const instead = error && !trips ? 'Couldn’t check for trains' : trips ? 'No more direct trains today' : 'Checking the schedule…';

  return (
    <Link
      to={homePath({ from: origin.stop_id, to: destination.stop_id })}
      className="pressable flex flex-col gap-3 rounded-2xl bg-card p-4 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="text-[17px] leading-snug font-semibold tracking-tight text-balance">
        {origin.stop_name} &rarr; {destination.stop_name}
      </span>
      {next && wait ? (
        <>
          <span className="flex items-end gap-3">
            <RouteTile route={next.route} className="size-10 rounded-xl" />
            <span className="text-[34px] leading-none font-semibold tracking-tight tabular-nums">
              {wait.isWait && wait.text !== 'Now' && <span className="sr-only">in </span>}
              <Ticker>{wait.text}</Ticker>
            </span>
            <span className="ml-auto flex flex-col items-end gap-0.5">
              {wait.isWait && (
                <span className="text-[15px] leading-tight font-semibold tabular-nums">
                  {isShifted(next.departure) && (
                    <s className="mr-1.5 text-[13px] font-normal text-muted-foreground">
                      {formatClock(next.departure.scheduled)}
                    </s>
                  )}
                  <Ticker>{formatTime(expected(next.departure))}</Ticker>
                </span>
              )}
              <Running call={next.departure} />
            </span>
          </span>
          <span className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[13px] text-muted-foreground tabular-nums">
            <span>
              {`${next.route.route_short_name} · arrives ${formatTime(expected(next.arrival))} · ${formatDuration(rideMinutes(next))}`}
            </span>
            {later.length > 0 && (
              <span>{`then ${later.map((after) => formatClock(expected(after.departure))).join(', ')}`}</span>
            )}
          </span>
        </>
      ) : (
        <span className="flex min-h-10 items-center gap-3 text-sm text-muted-foreground">
          <span aria-hidden="true">—</span>
          {instead}
        </span>
      )}
      {off.length > 0 && (
        <span className="-mt-1.5 text-[13px] font-medium text-destructive">
          {off.map(offLabel).join(', ')}
        </span>
      )}
    </Link>
  );
}
