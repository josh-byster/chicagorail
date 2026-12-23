/** A rider's next train, as a few words */

import type { BoardRow, DirectTrip, LiveCall } from '@/types/transit';
import { expected, expectedMs, isOff, tripTrouble } from './liveTime';
import { formatClock, formatTime } from './time';

/** "12 min", "Now", or the clock time once a wait in minutes stops meaning much */
export function waitFor(call: LiveCall, now: number): { text: string; isWait: boolean } {
  const minutes = Math.floor((expectedMs(call) - now) / 60_000);
  if (minutes >= 60) return { text: formatTime(expected(call)), isWait: false };
  return { text: minutes < 1 ? 'Now' : `${minutes} min`, isWait: true };
}

/** The next train on a board that's really stopping there and hasn't gone */
export const nextDeparture = (rows: readonly BoardRow[], now: number): BoardRow | null =>
  rows.find((row) => !isOff(row.call) && expectedMs(row.call) > now - 60_000) ?? null;

/** Trains called off before the next one (or before any), which a rider may be counting on */
export const calledOff = (trips: readonly DirectTrip[], next: DirectTrip | null, now: number): DirectTrip[] =>
  trips.filter((trip) => {
    const due = Date.parse(trip.departure.scheduled);
    return tripTrouble(trip) !== null && due > now && (!next || due < expectedMs(next.departure));
  });

/** "5:30 canceled", or "5:30 not stopping" for one that runs but skips either end */
export const offLabel = (trip: DirectTrip): string =>
  `${formatClock(trip.departure.scheduled)} ${tripTrouble(trip)?.realtime.status === 'skipped' ? 'not stopping' : 'canceled'}`;

/** Trains to catch after the next one */
export const laterTrips = (trips: readonly DirectTrip[], next: DirectTrip, count: number): DirectTrip[] =>
  trips.filter((trip) => !tripTrouble(trip) && expectedMs(trip.departure) > expectedMs(next.departure)).slice(0, count);
