/**
 * Where trains are along their track, and how one gets from where it's drawn to where it's now
 * reported: along the rails, never across country, and never back and forth with the noise in its reports.
 */

export type Point = readonly [lon: number, lat: number];

const KM_PER_DEGREE = 111.2;
/** East-west degrees are this much shorter than north-south ones around Chicago */
const SQUEEZE = Math.cos((41.9 * Math.PI) / 180);
const kmBetween = (a: Point, b: Point) => {
  const [east, north] = [(a[0] - b[0]) * SQUEEZE, a[1] - b[1]];
  return Math.sqrt(east * east + north * north) * KM_PER_DEGREE;
};
const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** One stretch of track */
interface Rail {
  path: readonly Point[];
  /** Kilometres from the start to each point of `path` */
  along: readonly number[];
  /** The same stretch smoothed, one per level of detail, its points evenly far apart along `path` */
  smoothed: readonly (readonly Point[])[];
}

/** A line's track: stretches that meet where their ends do */
export type Track = readonly Rail[];

/** A place on a line's track */
export interface Spot {
  rail: Rail;
  km: number;
}

/** Where a train is. Without a spot, it's reported too far from its line to be on it, so it's drawn where it was reported. */
export interface Place {
  point: Point;
  spot: Spot | null;
}

/** A way along the track, over one stretch after another */
export interface Way {
  km: number;
  legs: readonly { rail: Rail; from: number; to: number }[];
}

export function layTrack(paths: readonly { path: readonly Point[]; smoothed?: readonly (readonly Point[])[] }[]): Track {
  return paths.map(({ path, smoothed = [] }) => {
    const along = [0];
    for (let i = 1; i < path.length; i++) along.push(along[i - 1] + kmBetween(path[i - 1], path[i]));
    return { path, along, smoothed };
  });
}

const lengthOf = (rail: Rail) => rail.along[rail.along.length - 1];

/** Where on the ground a spot is; with a level of detail, where that puts it on the line as drawn */
export function pointAt({ rail, km }: Spot, level?: number): Point {
  const { path, along } = rail;
  const drawn = level === undefined ? undefined : rail.smoothed[level];
  if (drawn) {
    const at = (km / (lengthOf(rail) || 1)) * (drawn.length - 1);
    const i = Math.min(drawn.length - 2, Math.max(0, Math.floor(at)));
    return mix(drawn[i], drawn[i + 1], at - i);
  }
  let i = 1;
  while (i < path.length - 1 && along[i] < km) i++;
  return mix(path[i - 1], path[i], (km - along[i - 1]) / (along[i] - along[i - 1] || 1));
}

/** The closest spot to a point on each stretch within reach of it, closest first */
export function spotsNear(track: Track, point: Point, reachKm: number): (Spot & { off: number })[] {
  return track
    .map((rail) => {
      const { path, along } = rail;
      const [lon, lat] = point;
      // Thousands of times over for every report, so in plain numbers, and squares until the end
      let [closest, km] = [Infinity, 0];
      let [lonA, latA] = path[0];
      for (let i = 1; i < path.length; i++) {
        const lonB = path[i][0];
        const latB = path[i][1];
        const east = (lonB - lonA) * SQUEEZE;
        const north = latB - latA;
        const toEast = (lon - lonA) * SQUEEZE;
        const toNorth = lat - latA;
        const t = (toEast * east + toNorth * north) / (east * east + north * north || 1);
        const within = t < 0 ? 0 : t > 1 ? 1 : t;
        const offEast = toEast - east * within;
        const offNorth = toNorth - north * within;
        const off = offEast * offEast + offNorth * offNorth;
        if (off < closest) {
          closest = off;
          km = along[i - 1] + (along[i] - along[i - 1]) * within;
        }
        lonA = lonB;
        latA = latB;
      }
      return { rail, km, off: Math.sqrt(closest) * KM_PER_DEGREE };
    })
    .filter(({ off }) => off <= reachKm)
    .sort((a, b) => a.off - b.off);
}

const junction = ([lon, lat]: Point) => `${lon.toFixed(5)},${lat.toFixed(5)}`;
const endsOf = (rail: Rail) => [
  { km: 0, at: junction(rail.path[0]) },
  { km: lengthOf(rail), at: junction(rail.path[rail.path.length - 1]) },
];

/** The shortest way along the track between two spots, or null if its stretches don't meet */
export function wayBetween(track: Track, from: Spot, to: Spot): Way | null {
  if (from.rail === to.rail) {
    return { km: Math.abs(to.km - from.km), legs: [{ rail: from.rail, from: from.km, to: to.km }] };
  }
  // Dijkstra's over the junctions, of which a line has a dozen at most
  const reached = new Map<string, Way>();
  const done = new Set<string>();
  const offer = (at: string, before: Way, rail: Rail, start: number, end: number) => {
    const km = before.km + Math.abs(end - start);
    if (km < (reached.get(at)?.km ?? Infinity)) reached.set(at, { km, legs: [...before.legs, { rail, from: start, to: end }] });
  };
  for (const end of endsOf(from.rail)) offer(end.at, { km: 0, legs: [] }, from.rail, from.km, end.km);
  for (;;) {
    let next: [string, Way] | null = null;
    for (const entry of reached) if (!done.has(entry[0]) && entry[1].km < (next?.[1].km ?? Infinity)) next = entry;
    if (!next) break;
    const [here, way] = next;
    done.add(here);
    for (const rail of track) {
      const [first, last] = endsOf(rail);
      if (first.at === here) offer(last.at, way, rail, first.km, last.km);
      if (last.at === here) offer(first.at, way, rail, last.km, first.km);
    }
  }
  return endsOf(to.rail).reduce<Way | null>((best, end) => {
    const way = reached.get(end.at);
    const km = way ? way.km + Math.abs(to.km - end.km) : Infinity;
    return way && km < (best?.km ?? Infinity)
      ? { km, legs: [...way.legs, { rail: to.rail, from: end.km, to: to.km }] }
      : best;
  }, null);
}

/** How far along a way you are after this many kilometres */
export function spotAlong({ legs }: Way, km: number): Spot {
  let left = Math.max(0, km);
  for (const { rail, from, to } of legs) {
    const length = Math.abs(to - from);
    if (left <= length) return { rail, km: from + Math.sign(to - from) * left };
    left -= length;
  }
  const last = legs[legs.length - 1];
  return { rail: last.rail, km: last.to };
}

/** Reported this close to its line, a train is on it. The L's reports are within 5 m; Metra's track is drawn within 50 m. */
const ON_TRACK_KM = 0.25;
/** Moves shorter than this are a parked train's reports wandering */
const PARKED_KM = 0.02;
/** A train reported this little way back hasn't turned round: its last report overshot */
const OVERSHOT_KM = 0.25;
/** Farther than this between reports, how it got there is anyone's guess */
const FARTHEST_KM = 5;
const FARTHEST_OFF_TRACK_KM = 1;

/** A train's place when nothing is known of where it was */
export function placeOf(track: Track, reported: Point): Place {
  const spot = spotsNear(track, reported, ON_TRACK_KM)[0] ?? null;
  return { point: spot ? pointAt(spot) : reported, spot };
}

export type Move =
  | { how: 'stay' }
  | { how: 'along'; way: Way; to: Place }
  | { how: 'straight' | 'jump'; to: Place };

/** How a train drawn in one place gets to where it's now reported. `heading` is the way it last went. */
export function moveTo(track: Track, shown: Place, reported: Point, heading: Point | null): Move {
  const to = placeOf(track, reported);
  const crow = kmBetween(shown.point, to.point);
  if (crow < PARKED_KM) return { how: 'stay' };
  if (shown.spot && to.spot) {
    // Branches are drawn over the stretch they share, so it may be on several at once: take the pair with the shortest way
    const starts = [shown.spot, ...spotsNear(track, shown.point, 0.06).filter(({ rail }) => rail !== shown.spot?.rail)];
    const ways = spotsNear(track, reported, ON_TRACK_KM).flatMap((end) =>
      end.off > ON_TRACK_KM / 2 && end.rail !== to.spot?.rail
        ? []
        : starts.flatMap((start) => wayBetween(track, start, end) ?? [])
    );
    const way = ways.sort((a, b) => a.km - b.km)[0];
    if (!way || way.km > FARTHEST_KM || way.km > crow * 2.5 + 0.5) return { how: 'jump', to };
    const start = headingOf(way, 0);
    if (heading && way.km < OVERSHOT_KM && start[0] * heading[0] + start[1] * heading[1] < 0) return { how: 'stay' };
    const spot = spotAlong(way, way.km);
    return { how: 'along', way, to: { spot, point: pointAt(spot) } };
  }
  return { how: crow <= FARTHEST_OFF_TRACK_KM ? 'straight' : 'jump', to };
}

/** Which way you're going this far along a way: east and north */
export function headingOf(way: Way, km: number): Point {
  const before = Math.max(0, Math.min(km, way.km - 0.05));
  const [a, b] = [pointAt(spotAlong(way, before)), pointAt(spotAlong(way, before + 0.05))];
  return [(b[0] - a[0]) * SQUEEZE, b[1] - a[1]];
}

/** The ground between two stations' track, for framing a ride; null when it isn't one line's */
export function pointsBetween(track: Track, from: Point, to: Point): Point[] | null {
  const [a, b] = [placeOf(track, from).spot, placeOf(track, to).spot];
  const way = a && b && wayBetween(track, a, b);
  if (!way) return null;
  return Array.from({ length: 25 }, (_, i) => pointAt(spotAlong(way, (way.km * i) / 24)));
}
