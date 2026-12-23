/**
 * Builds the app's map, ChicagoRailFeature/Resources/network.json, from the website's. Run it after the
 * website's changes (`pnpm geo`, `pnpm geo:cta`):
 *
 *   node packages/ios/scripts/build-map-shapes.mts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { smooth } from '../../frontend/src/map/smooth.ts';

type Point = [lon: number, lat: number];

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const metra = read('../../frontend/src/map/geo.json');
const cta = read('../../frontend/src/map/cta.json');
const OUT = new URL('../ChicagoRailPackage/Sources/ChicagoRailFeature/Resources/network.json', import.meta.url);

/**
 * How much Metra's lines are smoothed, km, and how closely they're kept to, for the whole network on screen
 * and then closer in. As on the website (`DETAIL` in track.ts); `TrackDetail` in the app has the zooms.
 */
const DETAIL = [
  { km: 3, tolerance: 0.0008 },
  { km: 0.5, tolerance: 0.0002 },
  { km: 0.12, tolerance: 0.00004 },
];
/** Stations at lines' outer ends are farther than this from downtown, in degrees: about 20 miles */
const OUTLYING = 0.3;

/** Douglas-Peucker: only the points that matter by more than `tolerance`, in degrees */
function simplify(path: Point[], tolerance: number): Point[] {
  const [a, b] = [path[0], path[path.length - 1]];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  let [worst, at] = [0, 0];
  for (let i = 1; i < path.length - 1; i++) {
    const [x, y] = [path[i][0] - a[0], path[i][1] - a[1]];
    const t = Math.min(1, Math.max(0, (x * dx + y * dy) / (dx * dx + dy * dy || 1)));
    const distance = Math.hypot(x - t * dx, y - t * dy);
    if (distance > worst) [worst, at] = [distance, i];
  }
  if (worst <= tolerance) return [a, b];
  return [...simplify(path.slice(0, at + 1), tolerance), ...simplify(path.slice(at), tolerance).slice(1)];
}

/** lon, lat, lon, lat… */
const flat = (path: Point[], digits: number) => path.flat().map((n) => Number(n.toFixed(digits)));

const termini = new Set<string>();
for (const { id, shapes } of metra.lines) {
  const served = metra.stations.filter((s: { lines: string[] }) => s.lines.includes(id));
  for (const shape of shapes as Point[][]) {
    // Shapes run from the outer end to downtown
    const [[lon, lat], downtown] = [shape[0], shape[shape.length - 1]];
    if (Math.hypot(lon - downtown[0], lat - downtown[1]) < OUTLYING) continue;
    const away = (s: { lon: number; lat: number }) => Math.hypot(s.lon - lon, s.lat - lat);
    termini.add(served.reduce((a: { lon: number; lat: number }, b: { lon: number; lat: number }) => (away(a) <= away(b) ? a : b)).id);
  }
}

const network = {
  /** Each line's shapes, once for every level of detail */
  metra: metra.lines.map(({ id, shapes }: { id: string; shapes: Point[][] }) => ({
    line: id,
    detail: DETAIL.map(({ km, tolerance }) => shapes.map((shape) => flat(simplify(smooth(shape, km), tolerance), 5))),
  })),
  /** Stretches of the L's track, each with the lines that run side by side on it */
  l: cta.tracks.map(({ lines, path }: { lines: string[]; path: Point[] }) => ({ lines, path: flat(path, 5) })),
  /** The stations at the outer ends of Metra's lines, named when the whole network is on screen */
  termini: [...termini].sort(),
};
writeFileSync(OUT, JSON.stringify(network) + '\n');
