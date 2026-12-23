import { describe, expect, it } from 'vitest';
import { releaseSpeed, rubberBand, settle, settleMs } from './sheet';

const HEIGHTS = [180, 460, 770];

describe('where the sheet settles', () => {
  it('goes to the nearest height after a slow drag', () => {
    expect(settle(HEIGHTS, 300, 0)).toBe(0);
    expect(settle(HEIGHTS, 340, 0.1)).toBe(1);
    expect(settle(HEIGHTS, 700, -0.1)).toBe(2);
  });

  it('a flick goes at least one height its way, even from close to where it started', () => {
    expect(settle(HEIGHTS, 440, -0.6)).toBe(0);
    expect(settle(HEIGHTS, 480, 0.6)).toBe(2);
    expect(settle(HEIGHTS, 200, 0.6)).toBe(1);
  });

  it('a hard flick coasts past the middle', () => {
    expect(settle(HEIGHTS, 700, -3)).toBe(0);
    expect(settle(HEIGHTS, 200, 3)).toBe(2);
  });

  it('stays at an end when flicked past it', () => {
    expect(settle(HEIGHTS, 790, 1)).toBe(2);
    expect(settle(HEIGHTS, 150, -1)).toBe(0);
  });
});

describe('the sheet under a finger', () => {
  it('follows exactly between its ends', () => {
    expect(rubberBand(333, 180, 770)).toBe(333);
  });

  it('gives less and less past them, and never comes loose', () => {
    const at = (by: number) => rubberBand(770 + by, 180, 770) - 770;
    expect(at(20)).toBeGreaterThan(0);
    expect(at(20)).toBeLessThan(20);
    expect(at(200)).toBeGreaterThan(at(100));
    expect(at(5000)).toBeLessThan(80);
    expect(180 - rubberBand(160, 180, 770)).toBeCloseTo(at(20));
  });

  it('settles sooner the faster it was going, within bounds', () => {
    expect(settleMs(200, 0)).toBe(340);
    expect(settleMs(200, 2)).toBeLessThan(settleMs(200, 1.5));
    expect(settleMs(10, 5)).toBe(160);
  });
});

describe('the speed a finger lets go at', () => {
  it('counts only its last moments', () => {
    expect(releaseSpeed([{ y: 700, t: 0 }, { y: 500, t: 200 }, { y: 460, t: 220 }], 220)).toBe(2);
  });

  it('is none once it has stopped', () => {
    expect(releaseSpeed([{ y: 700, t: 0 }, { y: 500, t: 100 }], 400)).toBe(0);
    expect(releaseSpeed([], 0)).toBe(0);
  });
});
