import { expect, it } from 'vitest';
import { network } from './network';
import { DETAIL, headings } from './track';

const at = (id: string): [number, number] => {
  const { lon, lat } = network.stationById.get(id)!;
  return [lon, lat];
};

it('points trains the way they are going', () => {
  const inbound = headings(at('NAPERVILLE'), 'BNSF', 'inbound')!;
  const outbound = headings(at('NAPERVILLE'), 'BNSF', 'outbound')!;
  expect(inbound).toHaveLength(DETAIL.length);
  inbound.forEach((heading, i) => {
    // Downtown is east of Naperville
    expect(heading).toBeGreaterThan(45);
    expect(heading).toBeLessThan(135);
    expect(Math.abs(outbound[i] - heading)).toBeCloseTo(180);
  });
});

it("doesn't guess", () => {
  expect(headings(at('NAPERVILLE'), 'BNSF', null)).toBeNull();
  expect(headings(at('NAPERVILLE'), 'NOPE', 'inbound')).toBeNull();
});
