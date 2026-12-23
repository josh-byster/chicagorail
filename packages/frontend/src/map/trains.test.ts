import { beforeEach, expect, it } from 'vitest';
import type { RunningTrain } from '@/types/transit';
import { layTrack } from './rail';
import { createFleet, type Fleet } from './trains';

const E = 1 / (111.2 * Math.cos((41.9 * Math.PI) / 180));
/** A train this many kilometres along a line running east, and this many off it */
const train = (id: string, km: number, off = 0) =>
  ({ trip_id: id, route: { route_id: 'X' }, position: { lon: -88 + km * E, lat: 41.9 + off / 111.2, bearing: null } }) as RunningTrain;
const track = layTrack([{ path: [[-88, 41.9], [-88 + 30 * E, 41.9]] }]);

let fleet: Fleet;
beforeEach(() => {
  fleet = createFleet((t) => t.trip_id, () => track);
});
const kmOf = (key: string, now: number) => {
  fleet.poses(now, 0);
  return (fleet.pointOf(key)![0] + 88) / E;
};
const sizeOf = (key: string, now: number) => fleet.poses(now, 0).find((pose) => pose.key === key)?.size;

it('glides a train from report to report, never past the last one', () => {
  fleet.report([train('a', 1)], 0, false);
  expect(kmOf('a', 0)).toBeCloseTo(1);
  fleet.report([train('a', 2)], 30_000, false);
  const seen = [30_000, 34_000, 37_000, 40_000, 44_000, 60_000, 90_000].map((now) => kmOf('a', now));
  expect(seen[0]).toBeCloseTo(1);
  expect(seen[2]).toBeCloseTo(1.5);
  expect(seen).toEqual([...seen].sort((a, b) => a - b));
  expect(seen.slice(-3)).toEqual([expect.closeTo(2), expect.closeTo(2), expect.closeTo(2)]);
  expect(fleet.speed(90_000, () => true)).toBe(0);
});

it('carries on from where it is when news comes on the way, and holds still rather than go back', () => {
  fleet.report([train('a', 1)], 0, false);
  fleet.report([train('a', 2)], 10_000, false);
  // The same report again isn't news
  fleet.report([train('a', 2)], 12_000, false);
  const midway = kmOf('a', 17_000);
  fleet.report([train('a', 3)], 17_000, false);
  expect(kmOf('a', 17_000)).toBeCloseTo(midway);
  expect(kmOf('a', 31_000)).toBeCloseTo(3);
  fleet.report([train('a', 2.85)], 40_000, false);
  expect(kmOf('a', 50_000)).toBeCloseTo(3);
});

it('grows a train that appears and shrinks one that leaves, then forgets it', () => {
  fleet.report([train('a', 1)], 0, false);
  expect(sizeOf('a', 0)).toBe(0);
  expect(sizeOf('a', 50)).toBeGreaterThan(0);
  expect(sizeOf('a', 1000)).toBe(1);
  expect(fleet.isChanging(1000)).toBe(false);
  fleet.report([], 2000, false);
  expect(fleet.pointOf('a')).toBeUndefined();
  expect(sizeOf('a', 2050)).toBeLessThan(1);
  expect(fleet.isChanging(2050)).toBe(true);
  expect(sizeOf('a', 3000)).toBeUndefined();
  expect(fleet.isChanging(3000)).toBe(false);
});

it('does nothing but put trains where they are when nothing should move', () => {
  fleet.report([train('a', 1), train('b', 1)], 0, true);
  fleet.open('a', 0, true);
  expect(fleet.poses(0, 0).map(({ size, open }) => [size > 1, open])).toEqual([[true, 1], [false, 0]]);
  fleet.report([train('a', 4)], 1000, true);
  expect(kmOf('a', 1000)).toBeCloseTo(4);
  expect(fleet.poses(1000, 0)).toHaveLength(1);
  expect(fleet.isChanging(1000)).toBe(false);
});

it('finishes what is under way when nobody is looking', () => {
  fleet.report([train('a', 1), train('b', 1)], 0, false);
  fleet.report([train('a', 2)], 1000, false);
  fleet.settle();
  expect(fleet.poses(1001, 0).map(({ size }) => size)).toEqual([1]);
  expect(kmOf('a', 1001)).toBeCloseTo(2);
});

it('jumps, and grows again there, when how it got there is unknowable', () => {
  fleet.report([train('a', 1)], 0, false);
  fleet.report([train('a', 20)], 30_000, false);
  expect(kmOf('a', 30_000)).toBeCloseTo(20);
  expect(sizeOf('a', 30_000)).toBe(0);
});

it('leaves a train where it was last seen when it is reported at 0, 0', () => {
  const lost = { ...train('a', 1), position: { lat: 0, lon: 0, bearing: null } };
  fleet.report([lost], 0, false);
  expect(fleet.poses(1000, 0)).toEqual([]);
  fleet.report([train('a', 1)], 1000, false);
  fleet.report([lost], 5000, false);
  expect(kmOf('a', 9000)).toBeCloseTo(1);
  expect(sizeOf('a', 9000)).toBe(1);
});
