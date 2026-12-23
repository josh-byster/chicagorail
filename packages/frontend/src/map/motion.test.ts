import { expect, it } from 'vitest';
import { bezier, cruise, drawAgainIn, headTo, isMoving, resting, valueOf } from './motion';

it('eases as CSS does', () => {
  const ease = bezier(0.25, 0.1, 0.25, 1);
  expect([ease(0), ease(1)]).toEqual([0, 1]);
  expect(ease(0.5)).toBeCloseTo(0.8024, 3);
  expect(bezier(0.3, 0.3, 0.7, 0.7)(0.42)).toBeCloseTo(0.42);
});

it('cruises steadily between a gentle start and stop, never backwards', () => {
  const at = Array.from({ length: 101 }, (_, i) => cruise(i / 100));
  expect([at[0], at[50], at[100]]).toEqual([0, expect.closeTo(0.5), 1]);
  expect(at.every((value, i) => i === 0 || value > at[i - 1])).toBe(true);
  expect(at[1]).toBeLessThan(0.002);
  expect(at[60] - at[59]).toBeCloseTo(at[40] - at[39]);
});

it('turns round from wherever it has got to', () => {
  const out = headTo(resting(0), 1, 1000, 200);
  expect(isMoving(out, 1100)).toBe(true);
  const back = headTo(out, 0, 1100, 200);
  expect(valueOf(back, 1100)).toBe(valueOf(out, 1100));
  expect(valueOf(back, 1300)).toBe(0);
  expect(isMoving(back, 1300)).toBe(false);
  expect(headTo(out, 1, 1100, 200)).toBe(out);
});

it('draws less often the slower things go, but not never', () => {
  expect(drawAgainIn(3 / 1000)).toBeCloseTo(100);
  expect(drawAgainIn(0)).toBe(500);
});
