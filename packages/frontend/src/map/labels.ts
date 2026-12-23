/** Which side of its dot a station's name goes on, so the track doesn't run through it */

import { smooth } from './smooth';
import { directionAt } from './track';

/** How the track runs past a station, west to east */
export type Lie = 'steep' | 'level' | 'climbing' | 'falling';
/** MapLibre's text anchors, each with its offset in ems (right and down), in order of preference */
type Placement = (string | [number, number])[];

/** Where a name goes, for each way the track can run */
export const PLACEMENT: Record<Lie, Placement> = {
  // To the right of it, else the left
  steep: ['left', [0.8, 0], 'right', [-0.8, 0]],
  // Above, else below
  level: ['bottom', [0, -0.6], 'top', [0, 0.6]],
  // In the corners the track leaves clear
  climbing: ['top-left', [0.35, 0.35], 'bottom-right', [-0.35, -0.35]],
  falling: ['bottom-left', [0.35, -0.35], 'top-right', [-0.35, 0.35]],
};

/** The same placement for a name in a pill, moved out to leave room for the pill's own edges */
export const forPill = (placement: Placement): Placement =>
  placement.map((part) => {
    if (typeof part === 'string') return part;
    const [x, y] = part;
    return [x + Math.sign(x) * 0.8, y + Math.sign(y) * 0.5];
  });

/** How track heading this far east and north lies */
export function lieOf([east, north]: readonly [number, number]): Lie {
  const slope = north / (east || 1e-9);
  if (Math.abs(slope) > 2) return 'steep';
  if (Math.abs(slope) < 0.12) return 'level';
  return slope > 0 ? 'climbing' : 'falling';
}

/** How the track lies at every station, from the lines that stop there */
export function lies(
  stations: readonly { id: string; lon: number; lat: number; lines: string[] }[],
  lines: readonly { id: string; shapes: [number, number][][] }[]
): Map<string, Lie> {
  const tracks = new Map(lines.map((line) => [line.id, line.shapes.map((shape) => smooth(shape, 0.5))]));
  return new Map(
    stations.map((s) => {
      const here = s.lines.flatMap((id) => tracks.get(id) ?? []);
      return [s.id, lieOf(directionAt([s.lon, s.lat], here) ?? [0, 1])];
    })
  );
}
