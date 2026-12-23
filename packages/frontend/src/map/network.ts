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

/** About 20 miles, in degrees: closer in than this, names would pile up on downtown */
const OUTLYING = 0.3;

/** The outer ends of lines: the stations worth naming when the whole network is on screen */
const termini = [
  ...new Set(
    lines.flatMap((line) => {
      const served = stations.filter((s) => s.lines.includes(line.id));
      return line.shapes.flatMap((shape) => {
        // Shapes run from the outer end to downtown
        const [[lon, lat], downtown] = [shape[0], shape[shape.length - 1]];
        if (Math.hypot(lon - downtown[0], lat - downtown[1]) < OUTLYING) return [];
        return served.reduce((a, b) =>
          Math.hypot(a.lon - lon, a.lat - lat) <= Math.hypot(b.lon - lon, b.lat - lat) ? a : b
        ).id;
      });
    })
  ),
];

export const network = {
  lines,
  stations,
  lineById: new Map(lines.map((l) => [l.id, l])),
  stationById: new Map(stations.map((s) => [s.id, s])),
  /** Ids of the stations at the outer ends of lines */
  termini,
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
