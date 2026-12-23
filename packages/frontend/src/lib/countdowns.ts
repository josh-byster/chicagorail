/** The L's board: each line's next few trains to each place, as waits */

import type { BoardRow } from '@/types/transit';
import { expected, expectedMs, isOff } from './liveTime';
import { formatTime } from './time';

/** Trains shown after the next one */
const MORE = 2;
/** Further off than this, a clock time says more than a wait */
const SOON_MINUTES = 60;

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
  const minutes = (row: BoardRow) => Math.floor((expectedMs(row.call) - now) / 60_000);
  return [...groups]
    .map(([key, [next, ...later]]) => {
      const first = minutes(next);
      const soon = later.slice(0, MORE).map(minutes).filter((m) => m <= SOON_MINUTES);
      return {
        key,
        next,
        wait: first < 1 ? 'Due' : first > SOON_MINUTES ? formatTime(expected(next.call)) : `${first} min`,
        then: soon.length > 0 ? `then ${soon.join(', ')} min` : null,
      };
    })
    // By line and place, not by time, so rows stay put as trains go by
    .sort((a, b) => a.key.localeCompare(b.key));
}
