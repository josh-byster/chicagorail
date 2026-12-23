import { describe, expect, it } from 'vitest';
import type { BoardRow, DirectTrip, LiveCall } from '@/types/transit';
import { calledOff, laterTrips, nextDeparture, offLabel, waitFor } from './upNext';

const NOW = Date.parse('2026-11-27T17:00:00-06:00');
const at = (minutes: number, delay?: number): LiveCall => ({
  scheduled: new Date(NOW + minutes * 60_000).toISOString(),
  ...(delay === undefined
    ? {}
    : {
        realtime: {
          status: 'late',
          delay_seconds: delay * 60,
          predicted_time: new Date(NOW + (minutes + delay) * 60_000).toISOString(),
        },
      }),
});
const canceled = (minutes: number): LiveCall => ({ ...at(minutes), realtime: { status: 'canceled', delay_seconds: 0 } });
const row = (tripId: string, call: LiveCall) => ({ tripId, call }) as BoardRow;
const trip = (trip_id: string, departure: LiveCall) => ({ trip_id, departure, arrival: at(90) }) as DirectTrip;

describe('how long until a train', () => {
  it('is a wait, by when it’s really coming', () => {
    expect(waitFor(at(12), NOW)).toEqual({ text: '12 min', isWait: true });
    expect(waitFor(at(12, 5), NOW).text).toBe('17 min');
    expect(waitFor(at(0), NOW).text).toBe('Now');
  });

  it('is a clock time from an hour off', () => {
    expect(waitFor(at(59), NOW).text).toBe('59 min');
    expect(waitFor(at(60), NOW)).toEqual({ text: '6:00 PM', isWait: false });
  });
});

describe('the next train', () => {
  it('isn’t one that’s canceled or gone, but may be one that should have left', () => {
    const rows = [row('gone', at(-5)), row('late', at(-5, 7)), row('later', at(10))];
    expect(nextDeparture(rows, NOW)?.tripId).toBe('late');
    expect(nextDeparture([row('off', canceled(3)), row('on', at(9))], NOW)?.tripId).toBe('on');
    expect(nextDeparture([row('off', canceled(3))], NOW)).toBeNull();
  });

  it('is followed by those that can be caught after it', () => {
    const trips = [trip('a', at(5)), trip('b', canceled(10)), trip('c', at(20)), trip('d', at(30)), trip('e', at(40))];
    expect(laterTrips(trips, trips[0], 2).map((t) => t.trip_id)).toEqual(['c', 'd']);
  });

  it('comes with any called off before it', () => {
    const trips = [trip('gone', canceled(-10)), trip('off', canceled(5)), trip('on', at(20)), trip('after', canceled(30))];
    expect(calledOff(trips, trips[2], NOW).map((t) => t.trip_id)).toEqual(['off']);
    expect(calledOff([trips[1]], null, NOW)).toHaveLength(1);
    expect(offLabel(trips[1])).toBe('5:05 canceled');
    expect(offLabel({ ...trips[2], arrival: { ...at(40), realtime: { status: 'skipped', delay_seconds: 0 } } })).toBe(
      '5:20 not stopping'
    );
  });
});
