/**
 * Values the design shows that GTFS exposes only indirectly.
 */

import * as utils from '@/lib/time';
import { effectiveTime, isOff } from '@/lib/liveTime';
import type { GetTripDetailsResponse, RealtimePrediction } from '@/types/transit';

/** "5:21" — the meridiem is dropped where surrounding context already carries it */
export function formatClock(isoTime: string): string {
  return utils.formatTime(isoTime).replace(/\s?[AP]M$/i, '');
}

export function minutesUntil(isoTime: string, now: Date = new Date()): number {
  return Math.round((new Date(isoTime).getTime() - now.getTime()) / 60000);
}

/** "Now" / "in 4 min" / "in 1 hr 5 min" */
export function relativeDeparture(isoTime: string, now: number): string {
  const relative = utils.getRelativeTime(isoTime, new Date(now));
  return relative === 'Now' ? 'Now' : `in ${relative}`;
}

/** "38 min" / "1 hr 12 min" */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

export function secondsAgo(timestamp: number, now: number = Date.now()): number {
  return Math.max(0, Math.round((now - timestamp) / 1000));
}

/** "12s ago" / "3m ago" */
export function formatAgo(seconds: number): string {
  if (seconds < 60) return `${seconds}s ago`;
  return `${Math.floor(seconds / 60)}m ago`;
}

/**
 * Where a train is along its run: the index of the stop it's at or heading to,
 * and whether it's running at all. Where it says it is wins over the clock;
 * by the clock, it's when things are expected that counts.
 */
export function tripProgress(trip: GetTripDetailsResponse, now: number): { nextIndex: number; isRunning: boolean } {
  const { stops } = trip;
  const origin = stops[0];
  const terminus = stops[stops.length - 1];
  if (!origin || !terminus || trip.canceled) return { nextIndex: -1, isRunning: false };
  if (trip.stop_index !== null) return { nextIndex: trip.stop_index, isRunning: true };
  const at = (scheduled: string, realtime: RealtimePrediction | undefined) => Date.parse(effectiveTime(scheduled, realtime));
  const nextIndex = stops.findIndex((stop) => !isOff(stop.realtime) && at(stop.arrival_time, stop.realtime) >= now);
  return { nextIndex, isRunning: nextIndex !== -1 && now >= at(origin.departure_time, origin.realtime) };
}

/**
 * How far along its run a train is, 0..1, by time: from when it left (or
 * leaves) its first stop to when it's now expected at its last. The live list
 * and the train view both use this, so their bars agree.
 */
export function journeyFraction(departMs: number, arriveMs: number, now: number = Date.now()): number {
  return Math.min(1, Math.max(0, (now - departMs) / Math.max(1, arriveMs - departMs)));
}
