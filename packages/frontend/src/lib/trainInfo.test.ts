import { describe, expect, it } from 'vitest';
import type { GetTripDetailsResponse, RealtimePrediction } from '@/types/transit';
import { createMockRoute, createMockStop } from '@/test/utils/factories';
import { tripProgress } from './trainInfo';

const at = (time: string) => Date.parse(`2026-11-27T${time}:00-06:00`);
const late = (time: string): RealtimePrediction => ({ status: 'late', delay_seconds: 1200, predicted_time: `2026-11-27T${time}:00-06:00` });

const trip = (overrides: Partial<GetTripDetailsResponse>, realtime: Record<number, RealtimePrediction> = {}): GetTripDetailsResponse => ({
  trip_id: 'T',
  train_number: '1',
  route: createMockRoute(),
  trip_headsign: 'C',
  service_date: '2026-11-27',
  canceled: false,
  direction: 'outbound',
  stop_index: null,
  stops: ['17:00', '17:20', '17:40'].map((time, i) => ({
    stop: createMockStop({ stop_id: String(i) }),
    arrival_time: `2026-11-27T${time}:00-06:00`,
    departure_time: `2026-11-27T${time}:00-06:00`,
    stop_sequence: i + 1,
    realtime: realtime[i],
  })),
  ...overrides,
});

describe('where a train is', () => {
  it('is where it says it is', () => {
    expect(tripProgress(trip({ stop_index: 1 }), at('17:50'))).toEqual({ nextIndex: 1, isRunning: true });
  });

  it('goes by the clock when it does not say', () => {
    expect(tripProgress(trip({}), at('16:50')).isRunning).toBe(false);
    expect(tripProgress(trip({}), at('17:10'))).toEqual({ nextIndex: 1, isRunning: true });
    expect(tripProgress(trip({}), at('17:50')).isRunning).toBe(false);
  });

  it('is still running past its scheduled arrival while it is late', () => {
    expect(tripProgress(trip({}, { 2: late('18:00') }), at('17:50'))).toEqual({ nextIndex: 2, isRunning: true });
  });

  it('is not on its way to a stop it skips, or anywhere when canceled', () => {
    expect(tripProgress(trip({}, { 1: { status: 'skipped', delay_seconds: 0 } }), at('17:10')).nextIndex).toBe(2);
    expect(tripProgress(trip({ canceled: true, stop_index: 1 }), at('17:10')).isRunning).toBe(false);
  });
});
