import { expect, it } from 'vitest';
import { lieOf, lies } from './labels';
import { network } from './network';

it('says how track lies, whichever way along it you look', () => {
  for (const way of [1, -1]) {
    expect(lieOf([way, 0])).toBe('level');
    expect(lieOf([0, way])).toBe('steep');
    expect(lieOf([way * 2, way])).toBe('climbing');
    expect(lieOf([way * 2, -way])).toBe('falling');
  }
});

it('knows how the track runs at real stations', () => {
  const at = lies(network.stations, network.lines);
  expect(at.size).toBe(network.stations.length);
  expect(['level', 'climbing']).toContain(at.get('ROUTE59')); // BNSF, nearly level
  expect(['steep', 'falling']).toContain(at.get('NBROOK')); // Milwaukee North
});
