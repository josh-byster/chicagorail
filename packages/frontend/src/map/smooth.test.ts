import { expect, it } from 'vitest';
import { smooth } from './smooth';

/** A staircase about 22 km long, heading north-east */
const stairs = Array.from({ length: 21 }, (_, i): [number, number] => [
  -88 + Math.ceil(i / 2) * 0.01,
  41.9 + Math.floor(i / 2) * 0.01,
]);

const sharpestTurn = (path: [number, number][]) => {
  const headings = path.slice(1).map((p, i) => Math.atan2(p[1] - path[i][1], p[0] - path[i][0]));
  return Math.max(...headings.slice(1).map((h, i) => Math.abs(h - headings[i])));
};

it('irons out corners and keeps both ends in place', () => {
  const curve = smooth(stairs, 1.5);
  expect(sharpestTurn(stairs)).toBeCloseTo(Math.PI / 2);
  expect(sharpestTurn(curve)).toBeLessThan(0.2);
  for (const [end, was] of [[curve[0], stairs[0]], [curve[curve.length - 1], stairs[stairs.length - 1]]]) {
    expect(end[0]).toBeCloseTo(was[0], 9);
    expect(end[1]).toBeCloseTo(was[1], 9);
  }
});

it('leaves a path with nothing to bend alone', () => {
  expect(smooth(stairs.slice(0, 2), 1)).toEqual(stairs.slice(0, 2));
});
