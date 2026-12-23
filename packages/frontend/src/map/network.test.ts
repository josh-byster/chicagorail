import { describe, expect, it } from 'vitest';
import { network } from './network';
import { linesThrough } from './stations';

describe('the network', () => {
  it('finds the lines a trip could be on', () => {
    expect(linesThrough([])).toBeNull();
    expect(linesThrough(['NAPERVILLE'])).toEqual(['BNSF']);
    expect(linesThrough(['CUS', 'NAPERVILLE'])).toEqual(['BNSF']);
    // The L's: Belmont and Howard share the Red and Purple
    expect(linesThrough(['41320', '40900'])?.sort()).toEqual(['P', 'Red']);
    // No line in common: every line at either
    expect(linesThrough(['NBROOK', 'NAPERVILLE'])).toEqual(['MD-N', 'BNSF']);
  });

  it('knows the outer ends of lines', () => {
    const names = network.termini.map((id) => network.stationById.get(id)?.name);
    expect(names).toEqual(expect.arrayContaining(['Aurora', 'Kenosha', 'University Park']));
    for (const name of ['Naperville', 'Chicago Union Station', 'Blue Island']) expect(names).not.toContain(name);
  });
});
