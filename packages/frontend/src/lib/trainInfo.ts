/**
 * How far along its run a train is, and what to say about it first.
 */

import type { GetTripDetailsResponse, TripProgress, TripStop } from '@/types/transit';
import { expected, expectedMs, isOff, isOverdue } from './liveTime';
import { formatTime } from './time';

/**
 * How far along its run a train is, 0..1, by time: from when it left (or
 * leaves) its first stop to when it's now expected at its last. The live list
 * and the train view both use this, so their bars agree.
 */
export function journeyFraction(departMs: number, arriveMs: number, now: number = Date.now()): number {
  return Math.min(1, Math.max(0, (now - departMs) / Math.max(1, arriveMs - departMs)));
}

/** Where a train is on its list of stops: `fraction` of the way from the stop at `index` to the one after */
export interface Place {
  index: number;
  fraction: number;
}

/** The usual time between stops on this run, ms, from legs whose ends are both live or both timetable */
function usualLeg(stops: readonly TripStop[]): number {
  const legs = stops
    .slice(1)
    .flatMap(({ call }, i) => (!!call.live === !!stops[i].call.live ? [expectedMs(call) - expectedMs(stops[i].call)] : []))
    .sort((a, b) => a - b);
  return legs[Math.floor(legs.length / 2)] ?? Infinity;
}

/**
 * When the train left the stop it last made. A stop behind it has only its
 * timetable time, which for a late train is far too early: assume it was as
 * late there as it will be next. An L train's lateness isn't known, so count
 * back a usual leg from when it's coming.
 */
function leftAt(stops: readonly TripStop[], last: number, next: number): number {
  const behind = stops[last].call;
  const ahead = stops[next].call;
  if (behind.realtime?.predicted_time || behind.live) return expectedMs(behind);
  if (ahead.live) return Math.max(expectedMs(behind), expectedMs(ahead) - usualLeg(stops) * (next - last));
  return expectedMs(behind) + expectedMs(ahead) - Date.parse(ahead.scheduled);
}

/**
 * Where to draw a train heading for `nextIndex`: between the last stop it made
 * and that one, by the clock. It waits at the next stop, never beyond, until
 * the API says it has moved on. Stops it skips in between are passed evenly.
 */
export function placeBetween(stops: readonly TripStop[], nextIndex: number, now: number): Place {
  let last = nextIndex - 1;
  while (last > 0 && isOff(stops[last].call)) last--;
  if (last < 0) return { index: 0, fraction: 0 };
  const along = journeyFraction(leftAt(stops, last, nextIndex), expectedMs(stops[nextIndex].call), now) * (nextIndex - last);
  const whole = Math.min(Math.floor(along), nextIndex - last - 1);
  return { index: last + whole, fraction: along - whole };
}

/** Passed stops worth folding away; one or two are quicker to read than to open */
const FOLD_FROM = 3;

/** How many of the first stops to fold away, keeping the last one the train made in view */
export const foldedStops = (passed: number): number => (passed - 1 >= FOLD_FROM ? passed - 1 : 0);

/** The one thing to know about a train: what happens next, where, and when */
export interface Headline {
  label: string;
  /** The station it's about; none when it's about the whole train */
  stop?: TripStop;
  value: string;
  unit?: string;
}

/** "11" + "min", "Now", or the time itself when it's an hour or more away */
export function waitFigure(time: string, now: number): { value: string; unit?: string } {
  const minutes = Math.floor((Date.parse(time) - now) / 60_000);
  if (minutes < 1) return { value: 'Now' };
  return minutes < 60 ? { value: String(minutes), unit: 'min' } : clockFigure(time);
}

/** "5:34" + "PM" */
function clockFigure(time: string): { value: string; unit?: string } {
  const [value, unit] = formatTime(time).split(/\s/);
  return { value, unit };
}

/** The stops before the one it's heading for; all of them once it's in */
export const hasPassed = ({ state, stop_index }: TripProgress, index: number): boolean =>
  state === 'finished' || (state === 'running' && stop_index !== null && index < stop_index);

/**
 * The newest answer about a train, with when it gets to its last stop as last
 * heard. Metra takes that back as the train comes in, just when it's wanted.
 */
export function withLastWord(
  before: GetTripDetailsResponse | undefined,
  trip: GetTripDetailsResponse,
  now: number
): GetTripDetailsResponse {
  const end = trip.stops.length - 1;
  const last = trip.stops[end];
  const heard = before?.service_date === trip.service_date ? before.stops[end]?.call : undefined;
  if (!last || !heard || last.call.realtime || last.call.live || !(heard.realtime?.predicted_time || heard.live)) return trip;
  const { state, stop_index } = trip.progress;
  // Done by the timetable alone, a train last heard of as further off hasn't been seen to arrive
  const applies = state === 'finished' ? expectedMs(heard) < now + 60_000 : state === 'running' && stop_index === end;
  return applies ? { ...trip, stops: [...trip.stops.slice(0, end), { ...last, call: heard }] } : trip;
}

/** `located` is false when nobody knows where the train is: then only the timetable is quoted */
export function headline(trip: GetTripDetailsResponse, located: boolean, now: number): Headline {
  const { state, stop_index } = trip.progress;
  const first = trip.stops[0];
  const last = trip.stops[trip.stops.length - 1];
  if (trip.canceled) return { label: 'This train', value: 'Canceled' };
  if (state === 'not_started') {
    return { label: 'Leaves', stop: first, ...waitFigure(expected(first.call), now) };
  }
  if (state === 'finished') {
    // Without a word from the railroad, that it got there is only the timetable's guess
    const known = !!last.call.realtime || !!last.call.live;
    return { label: known ? 'Arrived' : 'Was due', stop: last, ...clockFigure(expected(last.call)) };
  }
  const next = located && stop_index !== null ? trip.stops[stop_index] : undefined;
  if (!next) return { label: 'Scheduled arrival', stop: last, ...clockFigure(last.call.scheduled) };
  if (isOverdue(next.call, now)) return { label: 'Was due', stop: next, ...clockFigure(expected(next.call)) };
  const wait = waitFigure(expected(next.call), now);
  return { label: wait.unit ? (next === last ? 'Last stop' : 'Next stop') : 'Arriving', stop: next, ...wait };
}
