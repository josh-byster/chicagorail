/** Metra's lines and stations on the ground, from the GTFS shapes (geo.json, built by `pnpm geo`) */

import geoData from './geo.json';

type Point = [lon: number, lat: number];

export interface NetworkLine {
  id: string;
  name: string;
  /** #rrggbb */
  color: string;
  shapes: Point[][];
}

export interface NetworkStation {
  id: string;
  name: string;
  lon: number;
  lat: number;
  /** Ids of the lines that stop here */
  lines: string[];
}

const { lines, stations } = geoData as unknown as { lines: NetworkLine[]; stations: NetworkStation[] };

const bounds = ((): [Point, Point] => {
  const all = lines.flatMap((l) => l.shapes.flat());
  const lons = all.map(([lon]) => lon);
  const lats = all.map(([, lat]) => lat);
  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ];
})();

export const network = {
  lines,
  stations,
  lineById: new Map(lines.map((l) => [l.id, l])),
  stationById: new Map(stations.map((s) => [s.id, s])),
  /** South-west and north-east corners */
  bounds,
};

/** The lines that stop at every one of these stations, or at any if none stops at all; null without stations */
export function linesThrough(stationIds: readonly string[]): string[] | null {
  if (stationIds.length === 0) return null;
  const each = stationIds.map((id) => network.stationById.get(id)?.lines ?? []);
  const shared = each[0].filter((line) => each.every((at) => at.includes(line)));
  return shared.length > 0 ? shared : each.flat();
}

/** Heading (degrees clockwise from north) of the track nearest a point on a line */
export function trackBearing(routeId: string, lon: number, lat: number): number {
  const line = network.lines.find((l) => l.id === routeId);
  if (!line) return 90;
  const k = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  let bearing = 90;
  for (const shape of line.shapes) {
    for (let i = 1; i < shape.length; i++) {
      const [ax, ay] = [shape[i - 1][0] * k, shape[i - 1][1]];
      const [bx, by] = [shape[i][0] * k, shape[i][1]];
      const [px, py] = [lon * k, lat];
      const [dx, dy] = [bx - ax, by - ay];
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(ax + t * dx - px, ay + t * dy - py);
      if (d < best) {
        best = d;
        bearing = (Math.atan2(dx, dy) * 180) / Math.PI;
      }
    }
  }
  return bearing;
}
