/**
 * When things are actually happening, from the schedule and Metra's live word.
 */

import type { DirectTrip, LiveCall, RealtimePrediction } from '@/types/transit';

/** The time a rider should actually plan around */
export function effectiveTime(scheduled: string, realtime?: RealtimePrediction): string {
  return realtime?.predicted_time ?? scheduled;
}

export const expected = (call: LiveCall): string => effectiveTime(call.scheduled, call.realtime);

/** Metra says this train won't be here */
export const isOff = (realtime?: RealtimePrediction): boolean =>
  realtime?.status === 'canceled' || realtime?.status === 'skipped';

/**
 * How a realtime prediction should read, e.g. "On time" / "4 min late".
 * Rounds to the nearest minute, since the feed's second-level precision is
 * more than a rider needs.
 */
export function delayLabel(realtime: RealtimePrediction): string {
  if (realtime.status === 'canceled') return 'Canceled';
  if (realtime.status === 'skipped') return 'Not stopping';
  if (realtime.status === 'on_time') return 'On time';
  const minutes = Math.max(1, Math.round(Math.abs(realtime.delay_seconds) / 60));
  return `${minutes} min ${realtime.status === 'late' ? 'late' : 'early'}`;
}

/** Why a rider can't take this trip: it's canceled, or skips either end */
export function tripTrouble(trip: DirectTrip): { realtime: RealtimePrediction; at: 'origin' | 'destination' } | null {
  if (trip.realtime && isOff(trip.realtime)) return { realtime: trip.realtime, at: 'origin' };
  if (trip.realtime_arrival && isOff(trip.realtime_arrival)) return { realtime: trip.realtime_arrival, at: 'destination' };
  return null;
}

/** Minutes on board: as it's running when both ends are predicted, else as scheduled */
export function rideMinutes(trip: DirectTrip): number {
  const departs = trip.realtime?.predicted_time;
  const arrives = trip.realtime_arrival?.predicted_time;
  if (!departs || !arrives) return trip.duration_minutes;
  return Math.max(0, Math.round((Date.parse(arrives) - Date.parse(departs)) / 60000));
}
