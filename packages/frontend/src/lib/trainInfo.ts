/**
 * Where a train is along its run.
 */

import { expectedMs, isOff } from '@/lib/liveTime';
import type { GetTripDetailsResponse } from '@/types/transit';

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
  const nextIndex = stops.findIndex(({ call }) => !isOff(call) && expectedMs(call) >= now);
  return { nextIndex, isRunning: nextIndex !== -1 && now >= expectedMs(origin.call) };
}

/**
 * How far along its run a train is, 0..1, by time: from when it left (or
 * leaves) its first stop to when it's now expected at its last. The live list
 * and the train view both use this, so their bars agree.
 */
export function journeyFraction(departMs: number, arriveMs: number, now: number = Date.now()): number {
  return Math.min(1, Math.max(0, (now - departMs) / Math.max(1, arriveMs - departMs)));
}
