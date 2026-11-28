/**
 * The schematic network (built by scripts/build-network.ts) and the geometry
 * to put live trains on it: a train's GPS position is projected onto the
 * closest stretch between two stations of its line, and drawn at the same
 * fraction of that stretch on the schematic.
 */
import data from './network.json';

export type Point = readonly [number, number];
/** [stop_id, x, y, arc length along the path] */
export type PathStop = readonly [string, number, number, number];

export interface LinePath {
  readonly points: ReadonlyArray<Point>;
  readonly stops: ReadonlyArray<PathStop>;
}

export interface Line {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly paths: ReadonlyArray<LinePath>;
}

export interface Network {
  readonly width: number;
  readonly height: number;
  readonly hub: { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly r: number };
  readonly lake: ReadonlyArray<Point>;
  readonly lines: ReadonlyArray<Line>;
  readonly stations: Readonly<Record<string, { readonly name: string; readonly lat: number; readonly lon: number }>>;
}

export const network = data as unknown as Network;

/** The four downtown terminals, drawn as the Loop */
export const TERMINALS = new Set(['OTC', 'CUS', 'LSS', 'MILLENNIUM']);

const cumulative = (points: ReadonlyArray<Point>) => {
  const out = [0];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    out.push(out[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return out;
};

const arcs = new WeakMap<LinePath, number[]>();
const arcsOf = (path: LinePath) => {
  let a = arcs.get(path);
  if (!a) arcs.set(path, (a = cumulative(path.points)));
  return a;
};

/** Point and heading (degrees) at arc length `s` along a path */
export function pointAt(path: LinePath, s: number): { x: number; y: number; angle: number } {
  const cum = arcsOf(path);
  const { points } = path;
  let i = 1;
  while (i < points.length - 1 && cum[i] < s) i++;
  const [a, b] = [points[i - 1], points[i]];
  const t = Math.max(0, Math.min(1, (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)));
  return {
    x: a[0] + t * (b[0] - a[0]),
    y: a[1] + t * (b[1] - a[1]),
    angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI,
  };
}

/** Where a train at (lat, lon) on `routeId` sits on the schematic, or null when it's off its line */
export function placeOnMap(routeId: string, lat: number, lon: number) {
  const line = network.lines.find((l) => l.id === routeId);
  if (!line) return null;
  const k = Math.cos((lat * Math.PI) / 180);
  let best: { meters: number; path: LinePath; s: number } | null = null;
  for (const path of line.paths) {
    for (let i = 1; i < path.stops.length; i++) {
      const sa = network.stations[path.stops[i - 1][0]];
      const sb = network.stations[path.stops[i][0]];
      if (!sa || !sb) continue;
      // Local flat projection in meters, centred on the train
      const ax = (sa.lon - lon) * k * 111_320;
      const ay = (sa.lat - lat) * 111_320;
      const dx = (sb.lon - sa.lon) * k * 111_320;
      const dy = (sb.lat - sa.lat) * 111_320;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
      const meters = Math.hypot(ax + t * dx, ay + t * dy);
      if (!best || meters < best.meters) {
        best = { meters, path, s: path.stops[i - 1][3] + t * (path.stops[i][3] - path.stops[i - 1][3]) };
      }
    }
  }
  // More than 3 km from its own line: a bad fix or a deadhead move, so don't draw it
  if (!best || best.meters > 3000) return null;
  return pointAt(best.path, best.s);
}
