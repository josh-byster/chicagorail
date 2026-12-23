/**
 * An L station's trains, like the countdown signs on its platforms. They come
 * every few minutes and nobody rides "the 5:12", so instead of a timetable: a
 * sign for each line, with where it goes from here and how long until its next
 * few trains. A dot marks a wait counted from where the train really is; the
 * rest are the timetable's.
 */

import type { CSSProperties } from 'react';
import { useAhead } from '@/hooks/useAhead';
import { useSteps } from '@/hooks/useSteps';
import { useFlip } from '@/hooks/useFlip';
import { useNow } from '@/hooks/useNow';
import { trainPath } from '@/lib/links';
import { byLine, countdowns } from '@/lib/countdowns';
import { cn } from '@/lib/utils';
import type { BoardRow } from '@/types/transit';
import { LiveDot } from './Realtime';
import { Ticker } from './Ticker';
import { Wait } from './Wait';

/** One height for every row, so a line's name can sit in the middle of its sign */
const ROW = 'h-[68px]';

export function LBoard({ rows, contextSearch }: { rows: BoardRow[]; contextSearch: string }) {
  const now = useNow();
  const { go } = useSteps();
  const ahead = useAhead();
  const list = useFlip<HTMLUListElement>();
  return (
    <ul ref={list} aria-label="Destination" className="relative">
      {byLine(countdowns(rows, now)).map(({ row: { key, next, wait, then }, first, last, size }) => (
        <li
          key={key}
          data-flip={key}
          className={cn('relative flex bg-card transition-colors hover:bg-accent active:bg-accent', ROW, first && 'mt-2.5 rounded-t-2xl first:mt-0', last && 'rounded-b-2xl')}
        >
          <span
            aria-hidden="true"
            className="relative w-21 shrink-0"
            style={{ '--line': `#${next.route.route_color}` } as CSSProperties}
          >
            {/* One bar down the whole sign, however many rows it has */}
            <span className={cn('line-fill absolute inset-y-0 left-4 w-1', first && 'top-3.5 rounded-t-full', last && 'bottom-3.5 rounded-b-full')} />
            {first && (
              <span
                className="absolute top-0 right-0 left-7.5 z-[1] flex items-center text-sm font-semibold tracking-tight"
                style={{ height: `${size * 100}%` }}
              >
                {next.route.route_short_name}
              </span>
            )}
          </span>
          <button
            type="button"
            {...ahead({ type: 'openTrain', tripId: next.tripId, serviceDate: next.serviceDate })}
            onClick={() => go(trainPath(next.tripId, next.serviceDate, contextSearch), { viewTransition: true })}
            className={cn(
              'pressable grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-3 pr-4 pl-2 text-left outline-none',
              // The whole row is the button, its line's colour included
              'after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-[3px] focus-visible:after:ring-ring',
              !first && 'border-t'
            )}
          >
            <span className={cn('line-clamp-2 text-[17px] leading-5.5 font-semibold tracking-tight text-balance', !then && 'row-span-2')}>
              {next.place}
            </span>
            <span className="sr-only">{next.route.route_long_name}</span>
            <span className="col-start-2 row-span-2 row-start-1 flex items-center gap-2">
              {next.call.live && <LiveDot />}
              <Wait className="text-[30px]">{wait}</Wait>
            </span>
            {then && (
              <span className="col-start-1 row-start-2 truncate text-[13px] text-muted-foreground tabular-nums">
                <Ticker>{then}</Ticker>
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The same shape, while the board loads: a sign for each line here, both ways */
export function LBoardLoading({ lines }: { lines: number }) {
  return (
    <div role="status" aria-label="Loading Destination" className="trip-loading flex flex-col gap-2.5">
      {Array.from({ length: Math.max(1, lines) }, (_, i) => (
        <div key={i} className="flex overflow-hidden rounded-2xl bg-card">
          <div className="w-21 py-3.5 pl-4"><div className="h-full w-1 rounded-full bg-muted" /></div>
          <div className="flex-1 divide-y">
            {[0, 1].map((way) => (
              <div key={way} className={cn('flex items-center justify-between pr-4 pl-2', ROW)}>
                <div className="flex flex-col gap-2">
                  <div className="h-4 w-28 rounded bg-muted" />
                  <div className="h-3 w-20 rounded bg-muted" />
                </div>
                <div className="h-7 w-14 rounded-lg bg-muted" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
