import { describe, expect, it } from 'vitest';
import { network, placeOnMap } from './network';

const line = (id: string) => network.lines.find((l) => l.id === id)!;

describe('network', () => {
  it('knows every station it draws', () => {
    for (const l of network.lines) for (const p of l.paths) for (const [id] of p.stops) expect(network.stations[id], id).toBeDefined();
  });
});

describe('placeOnMap', () => {
  it('puts a train at a station where that station is drawn', () => {
    const [id, x, y] = line('UP-NW').paths[0].stops[10];
    const { lat, lon } = network.stations[id];
    const at = placeOnMap('UP-NW', lat, lon)!;
    expect(at.x).toBeCloseTo(x, 0);
    expect(at.y).toBeCloseTo(y, 0);
  });

  it('puts a train halfway between two stations halfway along the drawn line', () => {
    const stops = line('BNSF').paths[0].stops;
    const [a, b] = [network.stations[stops[5][0]], network.stations[stops[6][0]]];
    const at = placeOnMap('BNSF', (a.lat + b.lat) / 2, (a.lon + b.lon) / 2)!;
    const between = (v: number, p: number, q: number) => v >= Math.min(p, q) - 1 && v <= Math.max(p, q) + 1;
    expect(between(at.x, stops[5][1], stops[6][1])).toBe(true);
    expect(between(at.y, stops[5][2], stops[6][2])).toBe(true);
  });

  it("doesn't draw a train far from its own line, or on a line it doesn't know", () => {
    const { lat, lon } = network.stations.KENOSHA;
    expect(placeOnMap('BNSF', lat, lon)).toBeNull();
    expect(placeOnMap('NOPE', lat, lon)).toBeNull();
  });
});
