/**
 * When things are actually happening, from the schedule and Metra's live word.
 */

import type { DirectTrip, LiveCall, RealtimePrediction } from '@/types/transit';

/** The time a rider should actually plan around */
export const expected = (call: LiveCall): string => call.realtime?.predicted_time ?? call.scheduled;

/** The same, in epoch ms */
export const expectedMs = (call: LiveCall): number => Date.parse(expected(call));

/** The last time anyone gave for it has gone by with nothing newer: it isn't "now", only when it was due */
export const isOverdue = (call: LiveCall, now: number): boolean =>
  !call.live && expectedMs(call) <= now - 60_000;

/** Far enough off schedule (a minute) that both times are worth showing */
export const isShifted = (call: LiveCall): boolean =>
  Math.abs(expectedMs(call) - Date.parse(call.scheduled)) >= 60_000;

/** Metra says the train won't be there */
export const isOff = (call: LiveCall): boolean =>
  call.realtime?.status === 'canceled' || call.realtime?.status === 'skipped';

/**
 * How a realtime prediction should read, e.g. "On time" / "4 min late".
 * The minutes are the difference between the two times as shown. Those drop the
 * seconds, so rounding the delay itself would put "2 min early" beside 5:16 and 5:13.
 */
export function delayLabel(realtime: RealtimePrediction): string {
  if (realtime.status === 'canceled') return 'Canceled';
  if (realtime.status === 'skipped') return 'Not stopping';
  if (realtime.status === 'on_time') return 'On time';
  const predicted = realtime.predicted_time === undefined ? 0 : Date.parse(realtime.predicted_time);
  const shownMinute = (ms: number) => Math.floor(ms / 60_000);
  const minutes = Math.max(
    1,
    Math.abs(shownMinute(predicted) - shownMinute(predicted - realtime.delay_seconds * 1000)),
  );
  return `${minutes} min ${realtime.status === 'late' ? 'late' : 'early'}`;
}

/** Why a rider can't take this trip: it's canceled, or skips either end */
export function tripTrouble(trip: DirectTrip): { realtime: RealtimePrediction; at: 'origin' | 'destination' } | null {
  if (trip.departure.realtime && isOff(trip.departure)) return { realtime: trip.departure.realtime, at: 'origin' };
  if (trip.arrival.realtime && isOff(trip.arrival)) return { realtime: trip.arrival.realtime, at: 'destination' };
  return null;
}

/** "Train 1251", or "MD-N 2101" where trains of more than one line make the trip */
export function nameOf(trip: DirectTrip, oneLine: boolean): string {
  if (!trip.train_number) return trip.route.route_long_name;
  return `${oneLine ? 'Train' : trip.route.route_short_name} ${trip.train_number}`;
}

/** Minutes between two calls' times as they're shown, without their seconds, so that they add up */
export const minutesBetween = (from: LiveCall, to: LiveCall): number =>
  Math.max(0, Math.floor(expectedMs(to) / 60000) - Math.floor(expectedMs(from) / 60000));

/** Minutes on board: as it's running when both ends are predicted, else as scheduled */
export function rideMinutes(trip: DirectTrip): number {
  if (!trip.departure.realtime?.predicted_time || !trip.arrival.realtime?.predicted_time) return trip.duration_minutes;
  return minutesBetween(trip.departure, trip.arrival);
}

/** The next train a rider can take: not canceled or skipping them, and not already gone */
export function nextTrip(trips: readonly DirectTrip[], now: number): DirectTrip | null {
  return trips.find((trip) => !tripTrouble(trip) && expectedMs(trip.departure) > now - 60_000) ?? null;
}

/** Trains that have left the origin and not yet reached the destination, most recently departed first */
export function tripsUnderway(trips: readonly DirectTrip[], now: number): DirectTrip[] {
  return trips
    .filter((trip) => !tripTrouble(trip) && expectedMs(trip.departure) <= now && expectedMs(trip.arrival) > now)
    .sort((a, b) => expectedMs(b.departure) - expectedMs(a.departure));
}
