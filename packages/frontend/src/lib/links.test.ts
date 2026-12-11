import { describe, expect, it } from 'vitest';
import { forStations, homePath, trainPath } from './links';

describe('links', () => {
  it('change only the parts asked', () => {
    expect(homePath({ from: 'A' })).toBe('/?from=A');
    expect(homePath({ to: null, date: undefined }, '?from=A&to=B&date=2026-11-27')).toBe('/?from=A&date=2026-11-27');
    expect(homePath({ from: null }, '?from=A')).toBe('/');
    expect(trainPath('T 1', '2026-11-27', '?from=A')).toBe('/?from=A&train=T+1&service_date=2026-11-27');
  });

  it('close the open train and line when asking about another station', () => {
    expect(homePath(forStations({ from: 'B' }), '?from=A&to=C&route=R&train=T&service_date=2026-11-27&date=2026-11-28')).toBe(
      '/?from=B&to=C&date=2026-11-28'
    );
  });
});
