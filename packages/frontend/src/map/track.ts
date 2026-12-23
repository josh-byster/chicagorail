/** Metra's lines as the map draws them, and which way they run at a point */

import { cta } from './cta';
import { network } from './network';
import { layTrack, spotsNear, type Point, type Track } from './rail';
import { smooth } from './smooth';

/**
 * Lines smoothed for how much of them is on screen: sweeping with the whole network in view, true to
 * the track (within a few pixels of its stations) up close. Each is drawn from its zoom to the next's.
 */
export const DETAIL = [
  { zoom: 0, km: 3 },
  { zoom: 9, km: 0.5 },
  { zoom: 11, km: 0.12 },
];

/** Every line at every level of detail, its shapes running from the outer end to downtown */
export const LINE_SHAPES = network.lines.flatMap((line) =>
  DETAIL.map(({ zoom, km }) => ({ line, zoom, shapes: line.shapes.map((shape) => smooth(shape, km)) }))
);

/** Which way the nearest of these tracks runs as it passes a point: east and north, to the same scale */
export function directionAt([lon, lat]: Point, tracks: readonly (readonly Point[])[]): Point | null {
  const squeeze = Math.cos((lat * Math.PI) / 180);
  let closest = Infinity;
  let near: { track: readonly Point[]; i: number } | null = null;
  for (const track of tracks) {
    for (let i = 0; i < track.length; i++) {
      const east = (track[i][0] - lon) * squeeze;
      const north = track[i][1] - lat;
      const distance = east * east + north * north;
      if (distance >= closest) continue;
      closest = distance;
      near = { track, i };
    }
  }
  if (!near) return null;
  const { track, i } = near;
  const [a, b] = [track[Math.max(0, i - 2)], track[Math.min(track.length - 1, i + 2)]];
  return [(b[0] - a[0]) * squeeze, b[1] - a[1]];
}

const tracks = new Map<string, Track>([
  ...network.lines.map((line): [string, Track] => [
    line.id,
    layTrack(
      line.shapes.map((path, i) => ({
        path,
        smoothed: LINE_SHAPES.filter((drawn) => drawn.line === line).map((drawn) => drawn.shapes[i]),
      }))
    ),
  ]),
  ...cta.lines.map(({ id }): [string, Track] => [
    id,
    layTrack(cta.tracks.filter(({ lines }) => lines.includes(id)).map(({ path }) => ({ path }))),
  ]),
]);

/** The track a line's trains run on, Metra's or the L's */
export const trackOf = (lineId: string): Track => tracks.get(lineId) ?? [];

/** Which of `DETAIL` is on screen at this zoom */
export const detailAt = (zoom: number): number => DETAIL.filter((detail) => zoom >= detail.zoom).length - 1;

/** This close, two of a line's shapes are the same track */
const SAME_KM = 0.06;
const strideOf = (path: readonly unknown[]) => Math.ceil(path.length / 250);
const thinned = <P>(path: readonly P[]): P[] => path.filter((_, i) => i % strideOf(path) === 0 || i === path.length - 1);
/**
 * A line's shapes with the stretches they share kept only once. Each shape runs all the way to downtown,
 * so where branches join, a line drawn half there would be drawn two or three times over.
 */
export function withoutRepeats(shapes: readonly [lon: number, lat: number][][]): [lon: number, lat: number][][] {
  return shapes.flatMap((shape, i) => {
    if (i === 0) return [shape];
    const before = layTrack(shapes.slice(0, i).map((path) => ({ path: thinned(path) })));
    // Up close there are thousands of points, so only some are looked at, and those between go with them
    const every = strideOf(shape);
    const looked = thinned(shape).map((point) => spotsNear(before, point, SAME_KM).length > 0);
    const isShared = shape.map((_, at) => looked[Math.floor(at / every)] && (looked[Math.ceil(at / every)] ?? true));
    const parts: [number, number][][] = [];
    shape.forEach((point, at) => {
      if (isShared[at] && (isShared[at + 1] ?? true) && (isShared[at - 1] ?? true)) return;
      // The first shared point either side comes along, so the branch meets the rest
      if (at === 0 || (isShared[at] && !isShared[at + 1]) || parts.length === 0) parts.push([]);
      parts[parts.length - 1].push(point);
    });
    return parts.filter((part) => part.length > 1);
  });
}

/** What the map draws of each line, at every level of detail */
export const DRAWN_LINES = LINE_SHAPES.map(({ line, zoom, shapes }) => ({ line, zoom, shapes: withoutRepeats(shapes) }));
