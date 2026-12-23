import { expect, it } from 'vitest';
import { dayBreak } from './dayBreak';

it('names the new day at the first train after midnight in Chicago, and only there', () => {
  expect(dayBreak('2026-11-27T23:30:00-06:00', '2026-11-28T00:16:00-06:00')).toBe('Saturday');
  expect(dayBreak('2026-11-28T00:16:00-06:00', '2026-11-28T00:46:00-06:00')).toBeNull();
});

it('goes by Chicago’s date, not UTC’s', () => {
  // Midnight in UTC is 6 PM in Chicago
  expect(dayBreak('2026-11-27T23:50:00Z', '2026-11-28T00:10:00Z')).toBeNull();
});

it('says nothing above the first train', () => {
  expect(dayBreak(undefined, '2026-11-28T00:16:00-06:00')).toBeNull();
});
