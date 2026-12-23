/**
 * Builds src/map/geo.json from the committed GTFS schedule: each Metra line's
 * real track (its inbound shapes, simplified to a few metres) and every station
 * with the lines that call there.
 *
 *   pnpm --filter ./packages/frontend geo
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { read, simplify, type P } from './gtfs.ts';

const SCHEDULE = fileURLToPath(new URL('../../../schedule/', import.meta.url));
const OUT = fileURLToPath(new URL('../src/map/geo.json', import.meta.url));

const routes = read(SCHEDULE + 'routes.txt');
const trips = read(SCHEDULE + 'trips.txt');
const shapesById = new Map<string, Array<[number, P]>>();
for (const s of read(SCHEDULE + 'shapes.txt')) {
  const list = shapesById.get(s.shape_id) ?? [];
  list.push([Number(s.shape_pt_sequence), [Number(s.shape_pt_lon), Number(s.shape_pt_lat)]]);
  shapesById.set(s.shape_id, list);
}

const routeOfTrip = new Map(trips.map((t) => [t.trip_id, t.route_id]));
const linesAtStop = new Map<string, Set<string>>();
for (const st of read(SCHEDULE + 'stop_times.txt')) {
  const route = routeOfTrip.get(st.trip_id);
  if (!route) continue;
  const set = linesAtStop.get(st.stop_id) ?? new Set();
  set.add(route);
  linesAtStop.set(st.stop_id, set);
}

const lines = routes.map((r) => {
  const shapeIds = [...new Set(trips.filter((t) => t.route_id === r.route_id).map((t) => t.shape_id))]
    .filter((id) => id.includes('_IB_'))
    .sort();
  const shapes = shapeIds.map((id) =>
    simplify((shapesById.get(id) ?? []).sort((a, b) => a[0] - b[0]).map(([, p]) => p))
  );
  return { id: r.route_id, name: r.route_long_name, color: `#${r.route_color}`, shapes };
});

const stations = read(SCHEDULE + 'stops.txt')
  .filter((s) => linesAtStop.has(s.stop_id))
  .map((s) => ({
    id: s.stop_id,
    name: s.stop_name,
    lon: +Number(s.stop_lon).toFixed(5),
    lat: +Number(s.stop_lat).toFixed(5),
    lines: [...linesAtStop.get(s.stop_id)!].sort(),
  }));

writeFileSync(OUT, JSON.stringify({ lines, stations }));
const points = lines.reduce((n, l) => n + l.shapes.reduce((m, s) => m + s.length, 0), 0);
console.log(`Wrote ${lines.length} lines (${points} points), ${stations.length} stations to ${OUT}`);
