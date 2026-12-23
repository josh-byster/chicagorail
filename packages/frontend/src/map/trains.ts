/**
 * The trains as they're drawn at any moment: gliding along their track to where they were last
 * reported, growing as they appear, shrinking as they go. No map and no clock in here.
 */

import type { RunningTrain } from '@/types/transit';
import { cruise, headTo, isMoving, resting, valueOf, type Tween } from './motion';
import { headingOf, moveTo, placeOf, pointAt, spotAlong, type Place, type Point, type Track, type Way } from './rail';

/** Just under the time between two questions to the API, so a train is there before it can be somewhere else */
const GLIDE_MS = 14_000;
/** Off the track there's nothing to follow, so it doesn't dawdle across country */
const STRAIGHT_MS = 1_200;
const APPEAR_MS = 360;
const LEAVE_MS = 200;
const OPEN_MS = 480;
const TOUCH_MS = 160;
/** How much bigger a train is under the pointer, and when it's open */
const TOUCHED = 0.16;
const OPENED = 0.12;

interface Glide {
  start: number;
  ms: number;
  km: number;
  at: (share: number) => Place;
  heading: Point | null;
}

interface Drawn {
  train: RunningTrain;
  track: Track;
  reported: Point;
  place: Place;
  heading: Point | null;
  glide: Glide | null;
  presence: Tween;
  open: Tween;
  touch: Tween;
}

/** A train as it stands at one moment */
export interface Pose {
  key: string;
  train: RunningTrain;
  point: Point;
  /** Its size, around 1 */
  size: number;
  /** 0 to 1 as it's opened: its ring closing in */
  open: number;
}

export interface Fleet {
  /** What's reported now. `instantly`, everything is simply where it's reported. */
  report(trains: readonly RunningTrain[], now: number, instantly: boolean): void;
  open(key: string | null, now: number, instantly: boolean): void;
  touch(key: string | null, now: number, instantly: boolean): void;
  /** Where one is on the ground, if it's still running */
  pointOf(key: string): Point | undefined;
  /** Every train as it is now, on the line as drawn at a level of detail */
  poses(now: number, level: number): Pose[];
  /** Whether any is appearing, leaving, opening or touched right now */
  isChanging(now: number): boolean;
  /** The speed, in km per ms, of the fastest gliding train that passes; 0 when all are still */
  speed(now: number, counts: (point: Point, train: RunningTrain) => boolean): number;
  /** Finish everything under way at once */
  settle(): void;
}

/** CTA sometimes reports a train at 0, 0 when it has lost it: anywhere this far from Chicago says nothing */
const isPlausible = ([lon, lat]: Point) => Math.abs(lat - 41.9) < 1.5 && Math.abs(lon + 87.8) < 2;
const reportedAt = ({ position }: RunningTrain): Point => [position.lon, position.lat];

function glideAlong(way: Way, start: number): Glide {
  const at = (share: number): Place => {
    const spot = spotAlong(way, way.km * share);
    return { spot, point: pointAt(spot) };
  };
  return { start, ms: GLIDE_MS, km: way.km, at, heading: headingOf(way, way.km) };
}

function glideStraight({ point: from }: Place, to: Place, start: number): Glide {
  const at = (share: number): Place =>
    share >= 1
      ? to
      : { spot: null, point: [from[0] + (to.point[0] - from[0]) * share, from[1] + (to.point[1] - from[1]) * share] };
  return { start, ms: STRAIGHT_MS, km: 0, at, heading: null };
}

export function createFleet(keyOf: (train: RunningTrain) => string, trackOf: (lineId: string) => Track): Fleet {
  const drawn = new Map<string, Drawn>();
  /** Bring one's place up to date */
  const advance = (d: Drawn, now: number) => {
    if (!d.glide) return;
    const t = (now - d.glide.start) / d.glide.ms;
    d.place = d.glide.at(cruise(t));
    if (t < 1) return;
    d.heading = d.glide.heading;
    d.glide = null;
  };
  const turn = (d: Drawn, part: 'open' | 'touch' | 'presence', to: number, now: number, ms: number) => {
    d[part] = ms > 0 ? headTo(d[part], to, now, ms) : resting(to);
  };

  return {
    report(trains, now, instantly) {
      const running = new Set<string>();
      for (const train of trains) {
        const key = keyOf(train);
        running.add(key);
        const before = drawn.get(key);
        const claimed = reportedAt(train);
        // Lost, it stays where it was last seen
        const reported = isPlausible(claimed) ? claimed : before?.reported;
        if (!reported) continue;
        if (!before) {
          const track = trackOf(train.route.route_id);
          drawn.set(key, {
            train,
            track,
            reported,
            place: placeOf(track, reported),
            heading: null,
            glide: null,
            presence: instantly ? resting(1) : { from: 0, to: 1, start: now, ms: APPEAR_MS },
            open: resting(0),
            touch: resting(0),
          });
          continue;
        }
        before.train = train;
        turn(before, 'presence', 1, now, instantly ? 0 : APPEAR_MS);
        const isNews = before.reported[0] !== reported[0] || before.reported[1] !== reported[1];
        before.reported = reported;
        if (instantly) {
          if (!isNews && !before.glide) continue;
          before.glide = null;
          before.heading = null;
          before.place = placeOf(before.track, reported);
          continue;
        }
        if (!isNews) continue;
        advance(before, now);
        // Mid-glide, the way it's going is the way it's gone
        const heading = before.glide?.heading ?? before.heading;
        const move = moveTo(before.track, before.place, reported, heading);
        before.heading = heading;
        before.glide = null;
        if (move.how === 'along') before.glide = glideAlong(move.way, now);
        else if (move.how === 'straight') before.glide = glideStraight(before.place, move.to, now);
        else if (move.how === 'jump') {
          before.place = move.to;
          before.heading = null;
          before.presence = { from: 0, to: 1, start: now, ms: APPEAR_MS };
        }
      }
      for (const [key, d] of drawn) {
        if (running.has(key)) continue;
        if (instantly) drawn.delete(key);
        else turn(d, 'presence', 0, now, LEAVE_MS);
      }
    },
    open(key, now, instantly) {
      for (const [k, d] of drawn) turn(d, 'open', k === key ? 1 : 0, now, instantly ? 0 : k === key ? OPEN_MS : LEAVE_MS);
    },
    touch(key, now, instantly) {
      for (const [k, d] of drawn) turn(d, 'touch', k === key ? 1 : 0, now, instantly ? 0 : TOUCH_MS);
    },
    pointOf(key) {
      const d = drawn.get(key);
      return d && d.presence.to > 0 ? d.place.point : undefined;
    },
    poses(now, level) {
      return [...drawn].flatMap(([key, d]) => {
        advance(d, now);
        const presence = valueOf(d.presence, now);
        if (presence <= 0 && d.presence.to === 0) {
          drawn.delete(key);
          return [];
        }
        const open = valueOf(d.open, now);
        const { spot, point } = d.place;
        return {
          key,
          train: d.train,
          point: spot ? pointAt(spot, level) : point,
          size: presence * (1 + TOUCHED * valueOf(d.touch, now) + OPENED * open),
          open,
        };
      });
    },
    isChanging(now) {
      for (const d of drawn.values()) {
        if ([d.presence, d.open, d.touch].some((tween) => isMoving(tween, now)) || d.glide?.ms === STRAIGHT_MS) return true;
      }
      return false;
    },
    speed(now, counts) {
      let fastest = 0;
      for (const { glide, place, train } of drawn.values()) {
        if (glide && now - glide.start < glide.ms && counts(place.point, train)) fastest = Math.max(fastest, glide.km / glide.ms);
      }
      return fastest;
    },
    settle() {
      for (const [key, d] of drawn) {
        if (d.presence.to === 0) drawn.delete(key);
        advance(d, Infinity);
        for (const part of ['presence', 'open', 'touch'] as const) d[part] = resting(d[part].to);
      }
    },
  };
}
