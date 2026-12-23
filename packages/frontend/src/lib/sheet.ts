/** How the phone sheet moves under a finger, and where it comes to rest. Heights in px, speeds in px/ms, up is positive. */

/** Faster than this on release is a flick */
const FLICK = 0.45;
/** How far a release coasts, as ms of its speed */
const COAST = 180;
/** How much of a pull past the end shows; the rest is resistance */
const GIVE = 0.35;
/** The slope `--ease-move` sets off with: what makes a settle carry on at the finger's speed */
const EASE_START = 0.7 / 0.3;
/** Only the finger's last moments say how fast it let go */
const RECENT = 80;

/** Which of `heights` (low to high) a sheet let go at `height` settles on */
export function settle(heights: readonly number[], height: number, velocity: number): number {
  const nearestTo = (at: number) =>
    heights.reduce((best, h, i) => (Math.abs(h - at) < Math.abs(heights[best] - at) ? i : best), 0);
  if (Math.abs(velocity) <= FLICK) return nearestTo(height);
  const coasted = nearestTo(height + velocity * COAST);
  // A flick always gets at least to the next height in its direction
  if (velocity > 0) {
    const above = heights.findIndex((h) => h > height);
    return above === -1 ? heights.length - 1 : Math.max(above, coasted);
  }
  const below = heights.filter((h) => h < height).length - 1;
  return Math.max(0, Math.min(below, coasted));
}

/** Where the sheet shows for a finger at `height`: exactly there between the ends, and pulling back past them */
export function rubberBand(height: number, min: number, max: number): number {
  // Eases toward a limit, so it never comes loose however far the finger goes
  const past = (by: number) => (by * GIVE) / (1 + (by * GIVE) / 80);
  if (height > max) return max + past(height - max);
  if (height < min) return min - past(min - height);
  return height;
}

/** How long to take over `distance` so the sheet leaves at the speed the finger had */
export function settleMs(distance: number, velocity: number): number {
  const fastest = 160;
  const longest = 340;
  if (velocity === 0) return longest;
  return Math.min(longest, Math.max(fastest, (EASE_START * Math.abs(distance)) / Math.abs(velocity)));
}

export interface Sample {
  y: number;
  t: number;
}

/** The finger's speed as it lets go at `now`; none if it had stopped first */
export function releaseSpeed(samples: readonly Sample[], now: number): number {
  const recent = samples.filter((s) => now - s.t <= RECENT);
  if (recent.length < 2) return 0;
  const [first, last] = [recent[0], recent[recent.length - 1]];
  return (first.y - last.y) / Math.max(1, last.t - first.t);
}
