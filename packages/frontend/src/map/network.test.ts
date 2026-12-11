import { describe, expect, it } from 'vitest';
import { linesThrough, network, trackBearing } from './network';

describe('the network', () => {
  it('finds the lines a trip could be on', () => {
    expect(linesThrough([])).toBeNull();
    expect(linesThrough(['NAPERVILLE'])).toEqual(['BNSF']);
    expect(linesThrough(['CUS', 'NAPERVILLE'])).toEqual(['BNSF']);
    // No line in common: every line at either
    expect(linesThrough(['NBROOK', 'NAPERVILLE'])).toEqual(['MD-N', 'BNSF']);
  });

  it('says which way the track runs', () => {
    const { lon, lat } = network.stationById.get('NAPERVILLE')!;
    // BNSF runs roughly east and west there: 90 or 270 degrees
    expect(Math.abs(Math.sin((trackBearing('BNSF', lon, lat) * Math.PI) / 180))).toBeGreaterThan(0.8);
  });
});
