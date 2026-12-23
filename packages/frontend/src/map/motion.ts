/** How things on the map change over time. No clock of its own: everything is told what time it is. */

/** A CSS cubic-bezier timing function, for what CSS can't animate */
export function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const curve = (s: number, a: number, b: number) => 3 * s * (1 - s) ** 2 * a + 3 * s ** 2 * (1 - s) * b + s ** 3;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let [low, high] = [0, 1];
    for (let i = 0; i < 20; i++) {
      const middle = (low + high) / 2;
      if (curve(middle, x1, x2) < t) low = middle;
      else high = middle;
    }
    return curve((low + high) / 2, y1, y2);
  };
}

/** `--ease-out` and `--ease-move` in index.css */
export const easeOut = bezier(0.16, 1, 0.3, 1);
export const easeMove = bezier(0.3, 0.7, 0.1, 1);
/** For the camera, which moves the whole screen: it has to be seen to set off */
export const easeCamera = bezier(0.45, 0.05, 0.15, 1);

/** How much of a train's glide it spends picking up speed, and slowing down again */
const RAMP = 0.15;
/** A train's: steady, with a gentle start and stop, so one glide after another reads as one ride */
export function cruise(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const top = 1 / (1 - RAMP);
  if (t < RAMP) return (top * t * t) / (2 * RAMP);
  if (t > 1 - RAMP) return 1 - (top * (1 - t) ** 2) / (2 * RAMP);
  return top * (t - RAMP / 2);
}

/** A number on its way from one value to another */
export interface Tween {
  from: number;
  to: number;
  start: number;
  ms: number;
}

export const resting = (value: number): Tween => ({ from: value, to: value, start: 0, ms: 0 });

export function valueOf({ from, to, start, ms }: Tween, now: number): number {
  const t = ms > 0 ? (now - start) / ms : 1;
  return t >= 1 ? to : from + (to - from) * easeOut(Math.max(0, t));
}

export const isMoving = ({ from, to, start, ms }: Tween, now: number): boolean => from !== to && now - start < ms;

/** Head somewhere else from wherever it is now; carries on undisturbed if it's already going there */
export const headTo = (tween: Tween, to: number, now: number, ms: number): Tween =>
  tween.to === to ? tween : { from: valueOf(tween, now), to, start: now, ms };

/** How far a train may jump between two drawings before it looks like jumping, in pixels */
const STEP_PX = 0.3;
/** How long the next drawing can wait when the fastest thing on screen goes this fast: a slow crawl needs few */
export const drawAgainIn = (pxPerMs: number): number => Math.min(500, STEP_PX / Math.max(pxPerMs, 1e-9));
