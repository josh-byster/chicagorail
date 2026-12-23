import { expect, it } from 'vitest';
import { headingOf, layTrack, moveTo, placeOf, pointAt, pointsBetween, spotAlong, spotsNear, wayBetween, type Point } from './rail';

/** About a kilometre, in degrees north and east */
const [N, E] = [1 / 111.2, 1 / (111.2 * Math.cos((41.9 * Math.PI) / 180))];
/** Kilometres east and north of a corner */
const at = (east: number, north: number): Point => [-87.7 + east * E, 41.9 + north * N];

/** 4 km east, then 4 km north */
const corner = layTrack([{ path: [at(0, 0), at(4, 0), at(4, 4)] }]);
/** A stem 3 km long into a square loop 1 km a side, in two halves */
const loop = layTrack([
  { path: [at(0, 0), at(3, 0)] },
  { path: [at(3, 0), at(3, 1), at(4, 1)] },
  { path: [at(3, 0), at(4, 0), at(4, 1)] },
]);

const expectNear = (point: Point | undefined, [lon, lat]: Point) => {
  expect(point?.[0]).toBeCloseTo(lon, 5);
  expect(point?.[1]).toBeCloseTo(lat, 5);
};

it('finds the spot on the track nearest a point, and the point of a spot', () => {
  const [spot] = spotsNear(corner, at(2, 0.1), 0.25);
  expect(spot.km).toBeCloseTo(2);
  expect(spot.off).toBeCloseTo(0.1);
  expectNear(pointAt(spot), at(2, 0));
  expect(spotsNear(corner, at(2, 0.3), 0.25)).toEqual([]);
  expect(spotsNear(corner, at(4, 1.5), 0.25)[0].km).toBeCloseTo(5.5);
});

it('puts a spot on the line as it is drawn, as far along the smoothed one', () => {
  const track = layTrack([{ path: [at(0, 0), at(1, 0), at(4, 0)], smoothed: [[at(0, 1), at(2, 1), at(4, 1)]] }]);
  expectNear(pointAt({ rail: track[0], km: 3 }, 0), at(3, 1));
  expectNear(pointAt({ rail: track[0], km: 4 }, 0), at(4, 1));
});

it('goes round a corner, not across it', () => {
  const move = moveTo(corner, placeOf(corner, at(3, 0)), at(4.05, 1), null);
  if (move.how !== 'along') throw new Error(move.how);
  expect(move.way.km).toBeCloseTo(2);
  expectNear(pointAt(spotAlong(move.way, 1)), at(4, 0));
  expectNear(move.to.point, at(4, 1));
  expect(headingOf(move.way, move.way.km)[1]).toBeGreaterThan(0);
});

it('crosses from one stretch of track to the next, the short way round a loop', () => {
  const way = wayBetween(loop, spotsNear(loop, at(2, 0), 0.1)[0], spotsNear(loop, at(4, 0.5), 0.1)[0]);
  expect(way?.km).toBeCloseTo(2.5);
  expectNear(way ? pointAt(spotAlong(way, 1.5)) : undefined, at(3.5, 0));
  const elsewhere = layTrack([{ path: [at(9, 9), at(9, 8)] }])[0];
  expect(wayBetween([...loop, elsewhere], { rail: loop[0], km: 1 }, { rail: elsewhere, km: 0 })).toBeNull();
});

it('follows a branch from the stretch it shares with another', () => {
  const branches = layTrack([{ path: [at(0, 0), at(2, 0), at(4, 0)] }, { path: [at(0, 0), at(2, 0), at(2, 2)] }]);
  // Drawn on the first branch, then reported up the second
  const move = moveTo(branches, { point: at(1, 0), spot: { rail: branches[0], km: 1 } }, at(2, 1), null);
  if (move.how !== 'along') throw new Error(move.how);
  expect(move.way.km).toBeCloseTo(2);
});

it('ignores the wandering of a parked train, and an overshoot taken back', () => {
  const shown = placeOf(corner, at(2, 0));
  const east: Point = [1, 0];
  expect(moveTo(corner, shown, at(2.01, 0.03), east).how).toBe('stay');
  expect(moveTo(corner, shown, at(1.85, 0), east).how).toBe('stay');
  expect(moveTo(corner, shown, at(2.15, 0), east).how).toBe('along');
  // A real way back, or a train that wasn't known to be going anywhere, is believed
  expect(moveTo(corner, shown, at(1, 0), east).how).toBe('along');
  expect(moveTo(corner, shown, at(1.85, 0), null).how).toBe('along');
});

it('draws a train where it was reported when that is not on its line, and gets it there directly', () => {
  const astray = at(2, 0.6);
  expect(placeOf(corner, astray)).toEqual({ point: astray, spot: null });
  expect(moveTo(corner, placeOf(corner, at(2, 0)), astray, null)).toEqual({ how: 'straight', to: { point: astray, spot: null } });
  expect(moveTo(corner, placeOf(corner, astray), at(2.2, 0), null).how).toBe('straight');
  expect(moveTo(corner, placeOf(corner, at(2, 0)), at(2, 3), null).how).toBe('jump');
  expect(moveTo([], placeOf([], at(0, 0)), at(0.5, 0), null).how).toBe('straight');
});

it('does not guess how a train got too far, or somewhere its track only leads the long way', () => {
  const long = layTrack([{ path: [at(0, 0), at(20, 0)] }]);
  expect(moveTo(long, placeOf(long, at(1, 0)), at(7, 0), null).how).toBe('jump');
  const hairpin = layTrack([{ path: [at(0, 0), at(2, 0), at(2, 1), at(0, 1)] }]);
  expect(moveTo(hairpin, placeOf(hairpin, at(0.5, 0)), at(0.5, 1), null).how).toBe('jump');
});

it('knows the ground a ride covers', () => {
  const points = pointsBetween(corner, at(1, 0), at(4, 3));
  expect(points).toHaveLength(25);
  expect(Math.max(...points!.map(([lon]) => lon))).toBeCloseTo(at(4, 0)[0], 4);
  expect(pointsBetween(corner, at(1, 0), at(1, 3))).toBeNull();
});
