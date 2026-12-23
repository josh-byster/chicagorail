/**
 * Builds src/map/cta.json from `schedule-cta/`: the L's stations, and its track cut into stretches
 * with the lines that share each one, so they can be drawn side by side.
 *
 *   pnpm --filter ./packages/frontend geo:cta
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { read, simplify, type P } from './gtfs.ts';

const SCHEDULE = fileURLToPath(new URL('../../../schedule-cta/', import.meta.url));
const OUT = fileURLToPath(new URL('../src/map/cta.json', import.meta.url));
/** Side by side in this order. The first line on a stretch also says which way it runs. */
const ORDER = ['Red', 'Brn', 'P', 'Org', 'Pink', 'G', 'Blue', 'Y'];

const routes = read(SCHEDULE + 'routes.txt').sort((a, b) => ORDER.indexOf(a.route_id) - ORDER.indexOf(b.route_id));
if (routes.length !== ORDER.length || routes.some((r) => !ORDER.includes(r.route_id))) {
  throw new Error(`Lines have changed: ${routes.map((r) => r.route_id).join(', ')}`);
}
const stops = new Map(read(SCHEDULE + 'stops.txt').map((s) => [s.stop_id, s]));
const stationOf = (platform: string) => stops.get(platform)!.parent_station || platform;

/** Points along each shape, with how far along they are */
const shapes = new Map<string, { at: number; point: P }[]>();
for (const s of read(SCHEDULE + 'shapes.txt')) {
  const list = shapes.get(s.shape_id) ?? [];
  list.push({ at: Number(s.shape_dist_traveled), point: [Number(s.shape_pt_lon), Number(s.shape_pt_lat)] });
  shapes.set(s.shape_id, list);
}
for (const points of shapes.values()) points.sort((a, b) => a.at - b.at);

/** The track between two distances along a shape */
function slice(shape: string, from: number, to: number): P[] {
  const points = shapes.get(shape)!;
  const pointAt = (at: number): P => {
    const i = Math.max(1, points.findIndex((p) => p.at >= at));
    const [a, b] = [points[i - 1], points[i]];
    const t = b.at === a.at ? 0 : Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at)));
    return [a.point[0] + (b.point[0] - a.point[0]) * t, a.point[1] + (b.point[1] - a.point[1]) * t];
  };
  return [pointAt(from), ...points.filter((p) => p.at > from && p.at < to).map((p) => p.point), pointAt(to)];
}

type Call = { station: string; at: number };
/** The different ways each line's trains run, busiest first */
const callsByTrip = new Map<string, (Call & { sequence: number })[]>();
const linesAt = new Map<string, Set<string>>();
const trips = new Map(read(SCHEDULE + 'trips.txt').map((t) => [t.trip_id, t]));
for (const st of read(SCHEDULE + 'stop_times.txt')) {
  const station = stationOf(st.stop_id);
  const calls = callsByTrip.get(st.trip_id) ?? [];
  calls.push({ station, at: Number(st.shape_dist_traveled), sequence: Number(st.stop_sequence) });
  callsByTrip.set(st.trip_id, calls);
  linesAt.set(station, (linesAt.get(station) ?? new Set()).add(trips.get(st.trip_id)!.route_id));
}
type Pattern = { line: string; shape: string; calls: Call[]; trips: number };
const patterns = new Map<string, Pattern>();
for (const [id, calls] of callsByTrip) {
  const { route_id: line, shape_id: shape } = trips.get(id)!;
  calls.sort((a, b) => a.sequence - b.sequence);
  const key = [line, shape, ...calls.map((c) => c.station)].join('|');
  const known = patterns.get(key);
  if (known) known.trips++;
  else patterns.set(key, { line, shape, calls, trips: 1 });
}
const ways = [...patterns.values()].sort(
  (a, b) => ORDER.indexOf(a.line) - ORDER.indexOf(b.line) || b.trips - a.trips || a.shape.localeCompare(b.shape)
);

/** Stations another train calls at on the same track, where an express runs past them */
function between(a: Call, b: Call): string[] {
  let found: string[] = [];
  for (const { calls } of ways) {
    for (let i = 0; i < calls.length; i++) {
      if (calls[i].station !== a.station && calls[i].station !== b.station) continue;
      const end = calls[i].station === a.station ? b.station : a.station;
      const j = calls.findIndex((c, k) => k > i && c.station === end);
      if (j - i - 1 <= found.length) continue;
      const length = calls[j].at - calls[i].at;
      if (Math.abs(length / (b.at - a.at) - 1) > 0.05) continue;
      const passed = calls.slice(i + 1, j).map((c) => c.station);
      found = end === b.station ? passed : passed.reverse();
    }
  }
  return found;
}

type Stretch = { from: string; to: string; lines: Set<string>; path: P[] };
const stretches = new Map<string, Stretch>();
const keyOf = (a: string, b: string) => [a, b].sort().join('|');
const hops = ways.flatMap(({ line, shape, calls }) =>
  calls.slice(1).map((b, i) => ({ line, shape, a: calls[i], b, passed: between(calls[i], b) }))
);
for (const { line, shape, a, b, passed } of hops) {
  if (passed.length > 0) continue;
  const key = keyOf(a.station, b.station);
  const known = stretches.get(key);
  if (known) known.lines.add(line);
  else stretches.set(key, { from: a.station, to: b.station, lines: new Set([line]), path: slice(shape, a.at, b.at) });
}
// Then the trains that run past stations on that same track
for (const { line, a, b, passed } of hops) {
  if (passed.length === 0) continue;
  const via = [a.station, ...passed, b.station];
  for (let i = 1; i < via.length; i++) stretches.get(keyOf(via[i - 1], via[i]))!.lines.add(line);
}

/** Joined end to end while the same lines share them */
const tracks: { lines: string[]; path: P[] }[] = [];
let last: { to: string; key: string } | null = null;
for (const { from, to, lines, path } of stretches.values()) {
  const shared = ORDER.filter((id) => lines.has(id));
  const key = shared.join('|');
  if (last && last.to === from && last.key === key) tracks[tracks.length - 1].path.push(...path.slice(1));
  else tracks.push({ lines: shared, path: [...path] });
  last = { to, key };
}

const lines = routes.map((r) => ({ id: r.route_id, name: r.route_long_name, color: `#${r.route_color}` }));
const stations = [...linesAt].map(([id, at]) => {
  const s = stops.get(id)!;
  return {
    id,
    name: s.stop_name,
    lon: +Number(s.stop_lon).toFixed(5),
    lat: +Number(s.stop_lat).toFixed(5),
    lines: ORDER.filter((l) => at.has(l)),
  };
}).sort((a, b) => a.id.localeCompare(b.id));

const simplified = tracks.map((t) => ({ ...t, path: simplify(t.path) }));
writeFileSync(OUT, JSON.stringify({ lines, stations, tracks: simplified }));
console.log(`Wrote ${lines.length} lines, ${stations.length} stations, ${tracks.length} stretches to ${OUT}`);
for (const t of tracks) console.log(` ${t.lines.join(' ')}`);
