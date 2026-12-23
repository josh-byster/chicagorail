/** Waits: how long until a train, and the L's board as each line's next few trains to each place */

import type { BoardRow } from '@/types/transit';
import { expected, expectedMs, isOff } from './liveTime';
import { formatTime } from './time';

/** Trains shown after the next one */
const MORE = 2;
/** This far off, a clock time says more than a wait, as on the train's own page */
const SOON_MINUTES = 60;

/** Around it and back out is one trip, in one direction */
const LOOP = 'Loop';

const minutesUntil = (time: string, now: number) => Math.floor((Date.parse(time) - now) / 60_000);

/** "Now" / "4 min" for a train soon enough to count down to, else null */
export function shortWait(time: string, now: number): string | null {
  const minutes = minutesUntil(time, now);
  return minutes < 1 ? 'Now' : minutes >= SOON_MINUTES ? null : `${minutes} min`;
}

export interface Countdown {
  key: string;
  next: BoardRow;
  /** Until the next one: "Due", "4 min", or a clock time when it's far off */
  wait: string;
  /** "then 11, 19 min", or null when none is soon */
  then: string | null;
}

export function countdowns(rows: readonly BoardRow[], now: number): Countdown[] {
  const groups = new Map<string, BoardRow[]>();
  for (const row of rows) {
    // The answer can be a minute old: trains that have gone since are left out
    if (isOff(row.call) || expectedMs(row.call) < now) continue;
    const key = `${row.route.route_id}|${row.place}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const minutes = (row: BoardRow) => minutesUntil(expected(row.call), now);
  // A few trains a day turn short of the end. One hours off is no use beside the next train the same way.
  const way = (row: BoardRow) => `${row.route.route_id}|${row.direction}|${row.place === LOOP}`;
  const soonWays = new Set([...groups.values()].filter(([next]) => minutes(next) < SOON_MINUTES).map(([next]) => way(next)));
  return [...groups]
    .filter(([, [next]]) => minutes(next) < SOON_MINUTES || !soonWays.has(way(next)))
    .map(([key, [next, ...later]]) => {
      const first = minutes(next);
      const soon = later.slice(0, MORE).map(minutes).filter((m) => m < SOON_MINUTES);
      return {
        key,
        next,
        wait: first < 1 ? 'Due' : first >= SOON_MINUTES ? formatTime(expected(next.call)) : `${first} min`,
        then: soon.length > 0 ? `then ${soon.join(', ')} min` : null,
      };
    })
    // By line and place, not by time, so rows stay put as trains go by
    .sort((a, b) => a.key.localeCompare(b.key));
}

/** The same rows with each line's together, as one sign per line */
export function byLine(board: readonly Countdown[]): { row: Countdown; first: boolean; last: boolean }[] {
  const line = (row: Countdown | undefined) => row?.next.route.route_id;
  return board.map((row, i) => ({
    row,
    first: line(board[i - 1]) !== line(row),
    last: line(board[i + 1]) !== line(row),
  }));
}
