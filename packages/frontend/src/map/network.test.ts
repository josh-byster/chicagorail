import { describe, expect, it } from 'vitest';
import { linesThrough } from './network';

describe('the network', () => {
  it('finds the lines a trip could be on', () => {
    expect(linesThrough([])).toBeNull();
    expect(linesThrough(['NAPERVILLE'])).toEqual(['BNSF']);
    expect(linesThrough(['CUS', 'NAPERVILLE'])).toEqual(['BNSF']);
    // No line in common: every line at either
    expect(linesThrough(['NBROOK', 'NAPERVILLE'])).toEqual(['MD-N', 'BNSF']);
  });
});
