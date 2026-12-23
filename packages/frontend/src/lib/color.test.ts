import { expect, it } from 'vitest';
import { inkOn } from './color';

it.each([
  ['FFE600', '#000000'], // UP-NW yellow
  ['29C233', '#000000'], // BNSF green
  ['550E0C', '#ffffff'], // Heritage Corridor maroon
  ['0042A8', '#ffffff'], // SouthWest Service blue
])('reads on #%s in %s', (color, ink) => {
  expect(inkOn(color)).toBe(ink);
});
