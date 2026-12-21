import { describe, expect, it } from 'vitest';
import type { RunningTrain } from '@/types/transit';
import { findRun } from './vehicles';

describe('findRun', () => {
  const today = { trip_id: 'BNSF_BN1200_V1_A', service_date: '2026-11-27' } as RunningTrain;

  it("doesn't take today's train for tomorrow's run of the same trip", () => {
    expect(findRun([today], today.trip_id, '2026-11-27')).toBe(today);
    expect(findRun([today], today.trip_id, '2026-11-30')).toBeUndefined();
  });

  it('is the run that is out while the day is not known', () => {
    expect(findRun([today], today.trip_id, null)).toBe(today);
    expect(findRun([today], null, null)).toBeUndefined();
  });
});
