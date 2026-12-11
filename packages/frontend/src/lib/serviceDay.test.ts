import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calendarDate, chicagoHour, dayFrom, dayLabel, dayOf, inService, tomorrow, windowFor } from './serviceDay';

describe('service day, for someone in New York at 12:30 AM', () => {
  const zone = process.env.TZ;
  beforeEach(() => {
    process.env.TZ = 'America/New_York';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-28T05:30:00Z')); // 11:30 PM on the 27th in Chicago
  });
  afterEach(() => {
    vi.useRealTimers();
    process.env.TZ = zone;
  });

  it("is Chicago's day", () => {
    expect(new Date().getDate()).toBe(28);
    expect(dayFrom(null)).toBe('2026-11-27');
    expect(dayLabel('2026-11-27')).toBe('Today');
    expect(dayLabel(tomorrow())).toBe('Tomorrow');
    expect(chicagoHour()).toBe(23);
    expect(windowFor(dayFrom(null))).toEqual({ before: '2026-11-28T04:00:00-06:00' });
  });

  it('survives the calendar and back', () => {
    expect(dayOf(calendarDate('2026-11-27'))).toBe('2026-11-27');
  });
});

describe('service day', () => {
  it('ignores a date that is not one', () => {
    expect(dayFrom('2026-11-20')).toBe('2026-11-20');
    expect(dayFrom('2026-02-30')).toBe(dayFrom(null));
    expect(dayFrom('soon')).toBe(dayFrom(null));
  });

  it("leaves out the next day's service", () => {
    expect([{ service_date: '2026-07-04' }, { service_date: '2026-07-05' }].filter(inService('2026-07-04'))).toHaveLength(1);
  });
});
