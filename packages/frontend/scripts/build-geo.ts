/**
 * Builds src/map/geo.json from the committed GTFS schedule: each Metra line's
 * real track (its inbound shapes, simplified to a few metres) and every station
 * with the lines that call there.
 *
 *   pnpm --filter ./packages/frontend geo
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SCHEDULE = fileURLToPath(new URL('../../../schedule/', import.meta.url));
const OUT = fileURLToPath(new URL('../src/map/geo.json', import.meta.url));
/** Simplification tolerance, in degrees (about 4 m) */
const TOLERANCE = 0.00004;

/** RFC 4180 rows, keyed by trimmed header */
function read(file: string): Array<Record<string, string>> {
  const text = readFileSync(SCHEDULE + file, 'utf8').replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((r) => r.some((f) => f.trim()));
  const keys = header.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

type P = [number, number];

function simplify(points: P[]): P[] {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const len = Math.hypot(bx - ax, by - ay) || 1e-12;
    let worst = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      const d = Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst > TOLERANCE) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return points.filter((_, i) => keep[i]).map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)]);
}

const routes = read('routes.txt');
const trips = read('trips.txt');
const shapesById = new Map<string, Array<[number, P]>>();
for (const s of read('shapes.txt')) {
  const list = shapesById.get(s.shape_id) ?? [];
  list.push([Number(s.shape_pt_sequence), [Number(s.shape_pt_lon), Number(s.shape_pt_lat)]]);
  shapesById.set(s.shape_id, list);
}

const routeOfTrip = new Map(trips.map((t) => [t.trip_id, t.route_id]));
const linesAtStop = new Map<string, Set<string>>();
for (const st of read('stop_times.txt')) {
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

const stations = read('stops.txt')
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
