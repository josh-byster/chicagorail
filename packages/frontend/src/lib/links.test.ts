import { describe, expect, it } from 'vitest';
import { homePath, trainPath } from './links';

describe('links', () => {
  it('change only the parts asked', () => {
    expect(homePath({ from: 'A' })).toBe('/?from=A');
    expect(homePath({ to: null, date: undefined }, '?from=A&to=B&date=2026-11-27')).toBe('/?from=A&date=2026-11-27');
    expect(homePath({ from: null }, '?from=A')).toBe('/');
    expect(trainPath('T 1', '2026-11-27', '?from=A')).toBe('/?from=A&train=T+1&service_date=2026-11-27');
  });
});
