/**
 * Builds src/map/network.json: Metra's lines laid out as a schematic map.
 *
 * Each line follows a hand-drawn octilinear guide (below). Its stations, in
 * order from the API's most complete outbound pattern, are spread along the
 * guide between pinned stations, half evenly and half by real distance, so the
 * city's close-set stops stay readable without losing the shape of the line.
 * Each station keeps its coordinates, so the site can place live trains on the
 * map by projecting their GPS position onto the line.
 *
 *   node scripts/build-network.ts [api base, default https://api.chicagorail.app/v1]
 */
import { writeFileSync } from 'node:fs';

type Point = readonly [number, number];

const BASE = process.argv[2] ?? 'https://api.chicagorail.app/v1';
const OUT = new URL('../src/map/network.json', import.meta.url);
const WIDTH = 1200;
const HEIGHT = 780;
/** Radius of the rounded bends */
const BEND = 20;
/** Share of each station's spacing that follows real distance rather than even steps */
const GEO_WEIGHT = 0.5;

/** The Loop: every line starts here */
const HUB = { x: 958, y: 428, w: 84, h: 74, r: 26 };

/** Lake Michigan; runs well past the layout so it can bleed off the edge of the page */
const LAKE: ReadonlyArray<Point> = [
  [4000, -2000], [905, -2000], [905, 110], [1060, 265], [1060, 400], [1092, 432],
  [1092, 548], [1160, 616], [4000, 616],
];

interface LineLayout {
  /** Guide for the most complete outbound pattern, from the Loop out */
  readonly main: ReadonlyArray<Point>;
  /** Stations fixed to a point on the guide: branch points, shared stations */
  readonly pins?: Readonly<Record<string, Point>>;
  /** Guides for branches, keyed by the branch's first station of its own; each starts (and, if it rejoins, ends) at a pinned station */
  readonly branches?: Readonly<Record<string, ReadonlyArray<Point>>>;
}

const JOLIET: Point = [660, 724];
const VERMONT: Point = [1004, 652];

const LAYOUT: Record<string, LineLayout> = {
  'UP-N': { main: [[1018, 440], [1018, 350], [880, 212], [880, 36]] },
  'MD-N': {
    main: [[994, 440], [994, 372], [836, 214], [530, 214]],
    pins: { PRAIRIEXNG: [640, 214] },
  },
  NCS: {
    main: [[966, 446], [936, 416], [812, 416], [700, 304], [640, 244], [640, 110]],
    pins: { PRAIRIEXNG: [640, 214] },
  },
  'UP-NW': {
    main: [[964, 460], [876, 460], [800, 384], [600, 384], [520, 304], [300, 304], [236, 240], [80, 240]],
    pins: { PINGREE: [410, 304] },
    branches: { MCHENRY: [[410, 304], [410, 244]] },
  },
  'MD-W': { main: [[964, 474], [650, 474], [606, 430], [340, 430]] },
  'UP-W': { main: [[964, 488], [210, 488]] },
  BNSF: { main: [[964, 500], [770, 500], [734, 536], [370, 536]] },
  HC: {
    main: [[972, 500], [916, 556], [790, 556], [660, 686], JOLIET],
    pins: { JOLIET },
  },
  SWS: { main: [[984, 500], [984, 544], [940, 588], [860, 588], [740, 708], [740, 752]] },
  RI: {
    main: [[1004, 500], VERMONT, [970, 686], [698, 686], JOLIET],
    pins: { GRESHAM: [1004, 556], VERMONT, JOLIET },
    branches: { LONGWOOD: [[1004, 556], [986, 574], [986, 634], VERMONT] },
  },
  ME: {
    main: [[1028, 500], [1050, 522], [1050, 676], [968, 758], [930, 758]],
    pins: { '63RD-UP': [1050, 560], KENSINGTN: [1050, 628] },
    branches: {
      STONYISLND: [[1050, 560], [1114, 624]],
      STATEST: [[1050, 628], [1026, 652], VERMONT],
    },
  },
};

interface ApiStop { stop_id: string; name: string; lat: number; lon: number }
interface ApiPattern { direction_id: 0 | 1 | null; headsign: string | null; trip_count: number; stops: Array<{ stop_id: string; name: string }> }

const get = async <T>(path: string): Promise<T> => {
  const res = await fetch(`${BASE}${path}`, { headers: { 'User-Agent': 'chicagorail-build/1.0 (+https://chicagorail.app)' } });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
};

const round = (n: number) => Math.round(n * 10) / 10;
const dist = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** The guide as a polyline with rounded bends */
const smooth = (guide: ReadonlyArray<Point>): Point[] => {
  const out: Point[] = [guide[0]!];
  for (let i = 1; i < guide.length - 1; i++) {
    const [p, c, n] = [guide[i - 1]!, guide[i]!, guide[i + 1]!];
    const r = Math.min(BEND, dist(p, c) / 2, dist(c, n) / 2);
    const a: Point = [c[0] + ((p[0] - c[0]) * r) / dist(p, c), c[1] + ((p[1] - c[1]) * r) / dist(p, c)];
    const b: Point = [c[0] + ((n[0] - c[0]) * r) / dist(c, n), c[1] + ((n[1] - c[1]) * r) / dist(c, n)];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      out.push([
        (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t ** 2 * b[0],
        (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t ** 2 * b[1],
      ]);
    }
  }
  out.push(guide[guide.length - 1]!);
  return out;
};

const cumulative = (points: ReadonlyArray<Point>) =>
  points.reduce<number[]>((acc, p, i) => [...acc, i === 0 ? 0 : acc[i - 1]! + dist(points[i - 1]!, p)], []);

/** Arc length along the polyline of the point closest to p */
const arcOf = (points: ReadonlyArray<Point>, p: Point): number => {
  const cum = cumulative(points);
  let best = { d: Infinity, s: 0 };
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const len = dist(a, b);
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len ** 2));
    const d = dist(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    if (d < best.d) best = { d, s: cum[i - 1]! + t * len };
  }
  if (best.d > 6) throw new Error(`Pin (${p.join(', ')}) is ${best.d.toFixed(1)} off its guide`);
  return best.s;
};

const pointAt = (points: ReadonlyArray<Point>, s: number): Point => {
  const cum = cumulative(points);
  for (let i = 1; i < points.length; i++) {
    if (s <= cum[i]! || i === points.length - 1) {
      const t = Math.max(0, Math.min(1, (s - cum[i - 1]!) / (cum[i]! - cum[i - 1]! || 1)));
      const [a, b] = [points[i - 1]!, points[i]!];
      return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    }
  }
  return points[points.length - 1]!;
};

const geoMeters = (a: ApiStop, b: ApiStop) => {
  const k = Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot((b.lat - a.lat) * 111_320, (b.lon - a.lon) * 111_320 * k);
};

/** Places `ids` along the guide: first at its start, last at its end, pins fixed, the rest spread between */
const place = (
  route: string,
  ids: ReadonlyArray<string>,
  guide: ReadonlyArray<Point>,
  pins: Readonly<Record<string, Point>>,
  stops: ReadonlyMap<string, ApiStop>,
) => {
  const points = smooth(guide);
  const arcsOfGuide = cumulative(points);
  const total = arcsOfGuide[arcsOfGuide.length - 1]!;
  const anchors = new Map<number, number>([[0, 0], [ids.length - 1, total]]);
  ids.forEach((id, i) => {
    const pin = pins[id];
    if (pin && i > 0 && i < ids.length - 1) anchors.set(i, arcOf(points, pin));
  });
  const order = [...anchors.keys()].sort((a, b) => a - b);
  const geo = ids.reduce<number[]>(
    (acc, id, i) => [...acc, i === 0 ? 0 : acc[i - 1]! + geoMeters(stops.get(ids[i - 1]!)!, stops.get(id)!)],
    [],
  );
  const arcs = ids.map((_, i) => {
    const hi = order.find((a) => a >= i)!;
    const lo = [...order].reverse().find((a) => a <= i)!;
    if (lo === hi) return anchors.get(i)!;
    const even = (i - lo) / (hi - lo);
    const real = (geo[i]! - geo[lo]!) / (geo[hi]! - geo[lo]! || 1);
    return anchors.get(lo)! + (anchors.get(hi)! - anchors.get(lo)!) * ((1 - GEO_WEIGHT) * even + GEO_WEIGHT * real);
  });
  arcs.forEach((s, i) => {
    if (i > 0 && s <= arcs[i - 1]!) throw new Error(`${route}: ${ids[i]} is not after ${ids[i - 1]} on its guide`);
  });
  return {
    points: points.map(([x, y]) => [round(x), round(y)]),
    stops: ids.map((id, i) => {
      const [x, y] = pointAt(points, arcs[i]!);
      return [id, round(x), round(y), round(arcs[i]!)] as const;
    }),
  };
};

const main = async () => {
  const [{ routes }, { stops: stopList }] = await Promise.all([
    get<{ routes: Array<{ route_id: string; short_name: string | null; long_name: string | null; color: string | null }> }>('/routes'),
    get<{ stops: ApiStop[] }>('/stops'),
  ]);
  const stops = new Map(stopList.map((s) => [s.stop_id, s]));
  const used = new Set<string>();

  const lines = await Promise.all(
    routes.map(async (route) => {
      const layout = LAYOUT[route.route_id];
      if (!layout) throw new Error(`No layout for route ${route.route_id}`);
      const { patterns } = await get<{ patterns: ApiPattern[] }>(`/routes/${encodeURIComponent(route.route_id)}`);
      const outbound = patterns.filter((p) => p.direction_id === 0);
      const mainPattern = outbound.reduce((a, b) => (b.stops.length > a.stops.length ? b : a));
      const mainIds = mainPattern.stops.map((s) => s.stop_id);
      const pins = layout.pins ?? {};
      const paths = [place(route.route_id, mainIds, layout.main, pins, stops)];

      const drawn = new Set<string>();
      for (const p of [...outbound].sort((a, b) => b.stops.length - a.stops.length)) {
        const ids = p.stops.map((s) => s.stop_id);
        const first = ids.findIndex((id) => !mainIds.includes(id));
        if (first < 1) continue;
        const key = ids[first]!;
        if (drawn.has(key)) continue;
        drawn.add(key);
        const guide = layout.branches?.[key];
        const end = ids.findIndex((id, i) => i > first && mainIds.includes(id));
        const branchIds = ids.slice(first - 1, end === -1 ? undefined : end + 1);
        if (!guide) {
          console.warn(`${route.route_id}: skipping branch at ${key} (${branchIds.join(' ')})`);
          continue;
        }
        paths.push(place(route.route_id, branchIds, guide, pins, stops));
      }
      for (const path of paths) for (const [id] of path.stops) used.add(id);
      return {
        id: route.route_id,
        name: route.long_name ?? route.short_name ?? route.route_id,
        color: `#${route.color ?? '71717A'}`,
        paths,
      };
    }),
  );

  const network = {
    source: BASE,
    width: WIDTH,
    height: HEIGHT,
    hub: HUB,
    lake: LAKE,
    lines,
    stations: Object.fromEntries(
      [...used].sort().map((id) => {
        const s = stops.get(id)!;
        return [id, { name: s.name, lat: s.lat, lon: s.lon }];
      }),
    ),
  };
  writeFileSync(OUT, `${JSON.stringify(network)}\n`);
  console.log(`Wrote ${lines.length} lines, ${used.size} stations to ${OUT.pathname}`);
};

await main();
