import { expect, it } from 'vitest';
import { cta } from './cta';
import { network } from './network';
import { spotsNear } from './rail';
import { detailAt, LINE_SHAPES, trackOf, withoutRepeats } from './track';

it('has the track under every station, for each line that stops there', () => {
  for (const { lon, lat, lines } of [...network.stations, ...cta.stations]) {
    for (const line of lines) expect(spotsNear(trackOf(line), [lon, lat], 0.1).length).toBeGreaterThan(0);
  }
  expect(trackOf('nowhere')).toEqual([]);
});

it('knows which detail is on screen', () => {
  expect([7, 9, 10.9, 11, 15].map(detailAt)).toEqual([0, 1, 1, 2, 2]);
});

it('keeps shared track once, and joins the branches to it', () => {
  const trunk: [number, number][] = [[-87.9, 41.9], [-87.8, 41.9], [-87.7, 41.9], [-87.6, 41.9]];
  const branch: [number, number][] = [[-87.8, 42.1], [-87.8, 42], [-87.7, 41.9], [-87.6, 41.9]];
  expect(withoutRepeats([trunk, branch])).toEqual([trunk, branch.slice(0, 3)]);
  // Leaves and comes back
  const siding: [number, number][] = [[-87.9, 41.9], [-87.8, 41.9], [-87.75, 41.8], [-87.7, 41.9], [-87.6, 41.9]];
  expect(withoutRepeats([trunk, siding])).toEqual([trunk, siding.slice(1, 4)]);
  for (const { shapes } of LINE_SHAPES) expect(withoutRepeats(shapes).length).toBeGreaterThanOrEqual(1);
});
