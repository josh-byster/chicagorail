import { expect, it } from 'vitest';
import { cta, withoutLines } from './cta';
import { network } from './network';

it('has every L line and station, under ids no Metra line or station uses', () => {
  expect(cta.lines).toHaveLength(8);
  expect(cta.stations.length).toBeGreaterThan(140);
  expect(cta.lines.filter((l) => network.lineById.has(l.id))).toEqual([]);
  expect(cta.stations.filter((s) => network.stationById.has(s.id))).toEqual([]);
});

it('shortens only names that end in lines', () => {
  expect(withoutLines("Western (Blue - O'Hare Branch)")).toBe('Western');
  expect(withoutLines('Belmont (Red/Brown/Purple)')).toBe('Belmont');
  expect(withoutLines('Lake (Subway)')).toBe('Lake (Subway)');
  expect(network.stations.filter((s) => withoutLines(s.name) !== s.name)).toEqual([]);
});

it('runs lines that share track side by side, centred on it', () => {
  // The Wabash side of the Loop
  const wabash = cta.tracks.find((t) => t.lines.length === 5)!;
  expect([...wabash.lines].sort()).toEqual(['Brn', 'G', 'Org', 'P', 'Pink']);
  expect(cta.lanes.filter((l) => l.path === wabash.path).map((l) => l.place)).toEqual([-2, -1, 0, 1, 2]);
});

it('takes every line past every station it stops at', () => {
  for (const station of cta.stations) {
    for (const line of station.lines) {
      const paths = cta.tracks.filter((t) => t.lines.includes(line)).map((t) => t.path);
      const gap = Math.min(
        ...paths.flatMap((path) =>
          path.slice(1).map((b, i) => {
            const a = path[i];
            const [x, y] = [(station.lon - a[0]) * 0.745, station.lat - a[1]];
            const [dx, dy] = [(b[0] - a[0]) * 0.745, b[1] - a[1]];
            const t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)));
            return Math.hypot(x - dx * t, y - dy * t);
          })
        )
      );
      // About 200 m
      expect(gap, `${station.name} on ${line}`).toBeLessThan(0.0018);
    }
  }
});
