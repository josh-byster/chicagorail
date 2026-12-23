/** Working out where the camera should be */

import type { Point } from './rail';

/** Web Mercator, as fractions of the whole world */
export const across = (lon: number) => (lon + 180) / 360;
export const down = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
const latOf = (y: number) => (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90;
/** MapLibre's world is this wide at zoom 0 */
const WORLD_PX = 512;

export interface Size {
  width: number;
  height: number;
}

/** The middle of these points, as they lie on the map */
export function middleOf(points: readonly Point[]): Point {
  const xs = points.map(([lon]) => lon);
  const ys = points.map(([, lat]) => down(lat));
  return [(Math.min(...xs) + Math.max(...xs)) / 2, latOf((Math.min(...ys) + Math.max(...ys)) / 2)];
}

/** The closest zoom that keeps every point in a window this size centred there */
export function zoomAround([lon, lat]: Point, points: readonly Point[], { width, height }: Size): number {
  return Math.min(
    ...points.flatMap((point) => [
      Math.log2(width / 2 / WORLD_PX / Math.abs(across(point[0]) - across(lon))),
      Math.log2(height / 2 / WORLD_PX / Math.abs(down(point[1]) - down(lat))),
    ])
  );
}

/** Kilometres in a pixel around Chicago */
export const kmPerPixel = (zoom: number): number => (40_075 * Math.cos((41.9 * Math.PI) / 180)) / (WORLD_PX * 2 ** zoom);

/** How long to take over a move: a nudge is quick, crossing the map takes longer, and nothing keeps anyone waiting */
export const moveMs = (screensAway: number, zoomLevels: number): number =>
  Math.round(Math.min(900, 380 + 220 * screensAway + 130 * Math.abs(zoomLevels)));
