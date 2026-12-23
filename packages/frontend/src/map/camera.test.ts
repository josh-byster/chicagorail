import { expect, it } from 'vitest';
import { kmPerPixel, middleOf, moveMs, zoomAround } from './camera';

it('zooms just far enough to keep everything in the window', () => {
  // At zoom 10 the world is 512 * 1024 px wide, so 1 degree of longitude is about 1456 px
  const zoom = zoomAround([-87.6, 41.9], [[-87.6 + 200 / 1456.36, 41.9]], { width: 400, height: 100 });
  expect(zoom).toBeCloseTo(10, 3);
  expect(zoomAround([-87.6, 41.9], [[-87.5, 41.9], [-87.6, 42.2]], { width: 400, height: 400 })).toBeLessThan(10);
});

it('centres on the middle of the map, not of the degrees', () => {
  const [lon, lat] = middleOf([[-88, 41], [-87, 43]]);
  expect(lon).toBe(-87.5);
  expect(lat).toBeGreaterThan(42);
  expect(lat).toBeLessThan(42.02);
});

it('knows how big a pixel is', () => {
  expect(kmPerPixel(10) / kmPerPixel(11)).toBeCloseTo(2);
  expect(kmPerPixel(12)).toBeCloseTo(0.0142, 4);
});

it('never keeps anyone waiting a full second', () => {
  expect(moveMs(0, 0)).toBeLessThan(500);
  expect(moveMs(2, 6)).toBe(900);
});
