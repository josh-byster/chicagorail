/**
 * Values the design shows that GTFS exposes only indirectly.
 */

import * as utils from '@/lib/time';
import { effectiveTime } from '@/lib/liveTime';
import type { GetTripDetailsResponse } from '@/types/transit';

/** "5:21" — the meridiem is dropped where surrounding context already carries it */
export function formatClock(isoTime: string): string {
  return utils.formatTime(isoTime).replace(/\s?[AP]M$/i, '');
}

export function minutesUntil(isoTime: string, now: Date = new Date()): number {
  return Math.round((new Date(isoTime).getTime() - now.getTime()) / 60000);
}

/** "Now" / "in 4 min" / "in 1 hr 5 min" */
export function relativeDeparture(isoTime: string): string {
  const relative = utils.getRelativeTime(isoTime);
  return relative === 'Now' ? 'Now' : `in ${relative}`;
}

/** "38 min" / "1 hr 12 min" */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

/**
 * Link that opens a train in place on the home page, keeping the planner's
 * query. The service date says which day's run of the train this is; after
 * midnight it is the previous calendar day.
 */
export function trainPath(tripId: string, serviceDate: string, contextSearch = ''): string {
  const params = new URLSearchParams(contextSearch.startsWith('?') ? contextSearch.slice(1) : contextSearch);
  params.set('train', tripId);
  params.set('service_date', serviceDate);
  return `/?${params}`;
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
 * and whether it's running at all. Its own reported position wins over the clock.
 */
export function tripProgress(trip: GetTripDetailsResponse, now: number): { nextIndex: number; isRunning: boolean } {
  const stops = trip.stops;
  const origin = stops[0];
  const terminus = stops[stops.length - 1];
  if (!origin || !terminus) return { nextIndex: -1, isRunning: false };
  const vehicle = trip.vehicle;
  const reportedIndex = vehicle?.current_stop_sequence
    ? stops.findIndex((stop) => stop.stop_sequence === vehicle.current_stop_sequence)
    : -1;
  if (reportedIndex >= 0) return { nextIndex: reportedIndex, isRunning: true };
  const nextIndex = stops.findIndex(
    (stop) => new Date(effectiveTime(stop.arrival_time, stop.realtime)).getTime() >= now
  );
  // Stop times are exact instants, so this holds past midnight too
  const startMs = new Date(origin.departure_time).getTime();
  const endMs = new Date(terminus.arrival_time).getTime();
  return { nextIndex, isRunning: now >= startMs && now <= endMs && nextIndex !== -1 };
}

/**
 * How far along its run a train is, 0..1, by time: from when it left (or
 * leaves) its first stop to when it's now expected at its last. The live list
 * and the train view both use this, so their bars agree.
 */
export function journeyFraction(departMs: number, arriveMs: number, now: number = Date.now()): number {
  return Math.min(1, Math.max(0, (now - departMs) / Math.max(1, arriveMs - departMs)));
}
