/** Metra's lines as the map draws them, and which way they run at a point */

import { network } from './network';
import { smooth } from './smooth';

type Point = readonly [lon: number, lat: number];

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
  let direction: Point | null = null;
  for (const track of tracks) {
    for (let i = 0; i < track.length; i++) {
      const distance = Math.hypot((track[i][0] - lon) * squeeze, track[i][1] - lat);
      if (distance >= closest) continue;
      closest = distance;
      const [a, b] = [track[Math.max(0, i - 2)], track[Math.min(track.length - 1, i + 2)]];
      direction = [(b[0] - a[0]) * squeeze, b[1] - a[1]];
    }
  }
  return direction;
}

/**
 * Which way a train on a line is pointing at each level of detail, in degrees clockwise from north;
 * null when it's not known which way it's going.
 */
export function headings(at: Point, lineId: string, direction: 'inbound' | 'outbound' | null): number[] | null {
  const drawn = LINE_SHAPES.filter(({ line }) => line.id === lineId);
  if (direction === null || drawn.length === 0) return null;
  return drawn.map(({ shapes }) => {
    const [east, north] = directionAt(at, shapes) ?? [0, 1];
    const inbound = (Math.atan2(east, north) * 180) / Math.PI;
    return (inbound + (direction === 'inbound' ? 360 : 180)) % 360;
  });
}
