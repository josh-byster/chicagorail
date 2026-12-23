import { expect, it } from 'vitest';
import type { Stop } from '@/types/transit';
import { byName, formatMiles, nearest } from './nearby';

const stop = (stop_id: string, stop_name = stop_id): Stop => ({ stop_id, stop_name, stop_desc: '', also_known_as: [] });

it('lists the stations around, closest first, and none that are far off or off the map', () => {
  // Downtown Naperville
  const near = nearest([stop('CUS'), stop('ROUTE59'), stop('NAPERVILLE'), stop('LISLE'), stop('KENOSHA'), stop('NOPE')], { lat: 41.7797, lon: -88.1455 });
  expect(near.map(({ stop: s }) => s.stop_id)).toEqual(['NAPERVILLE', 'ROUTE59', 'LISLE']);
  expect(near[0].miles).toBeLessThan(0.1);
  expect(near[1].miles).toBeGreaterThan(2);
  expect(near[1].miles).toBeLessThan(4);
});

it('says how far in few digits', () => {
  expect([0.01, 0.44, 9.96, 12.4].map(formatMiles)).toEqual(['0.1 mi', '0.4 mi', '10 mi', '12 mi']);
});

it('puts names before numbered streets, and those in order', () => {
  const names = ['103rd St.', 'Wilmette', '95th St.', 'Aurora'];
  expect(names.map((n) => stop(n)).sort(byName).map((s) => s.stop_name)).toEqual(['Aurora', 'Wilmette', '95th St.', '103rd St.']);
});
