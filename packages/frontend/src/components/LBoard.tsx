/**
 * An L station's trains, like the countdown signs on its platforms. They come
 * every few minutes and nobody rides "the 5:12", so instead of a timetable: a
 * sign for each line, with where it goes from here and how long until its next
 * few trains. A dot marks a wait counted from where the train really is; the
 * rest are the timetable's.
 */

import { useAhead } from '@/hooks/useAhead';
import { useSteps } from '@/hooks/useSteps';
import { useFlip } from '@/hooks/useFlip';
import { useNow } from '@/hooks/useNow';
import { trainPath } from '@/lib/links';
import { byLine, countdowns } from '@/lib/countdowns';
import { cn } from '@/lib/utils';
import type { BoardRow } from '@/types/transit';
import { LiveDot } from './Realtime';
import { LineBar } from './RouteBadge';
import { Ticker } from './Ticker';
import { Wait } from './Wait';

/** One height for every row, with one train to say or three */
const ROW = 'h-[68px]';

export function LBoard({ rows, contextSearch }: { rows: BoardRow[]; contextSearch: string }) {
  const now = useNow();
  const { go } = useSteps();
  const ahead = useAhead();
  const list = useFlip<HTMLUListElement>();
  return (
    <ul ref={list} aria-label="Destination" className="relative">
      {byLine(countdowns(rows, now)).map(({ row: { key, next, wait, then }, first, last }) => (
        <li
          key={key}
          data-flip={key}
          className={cn('relative bg-card', first && 'mt-2.5 rounded-t-2xl first:mt-0', last && 'rounded-b-2xl pb-1.5')}
        >
          {first && (
            <span aria-hidden="true" className="flex items-center gap-2.5 px-4 pt-3.5 pb-1 text-sm leading-5 font-semibold tracking-tight">
              <LineBar route={next.route} className="h-4" />
              {next.route.route_short_name}
            </span>
          )}
          <button
            type="button"
            {...ahead({ type: 'openTrain', tripId: next.tripId, serviceDate: next.serviceDate })}
            onClick={() => go(trainPath(next.tripId, next.serviceDate, contextSearch), { viewTransition: true })}
            className={cn(
              'pressable relative mx-1.5 grid w-[calc(100%-0.75rem)] grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-3 rounded-xl px-2.5 text-left outline-none',
              'transition-colors hover:bg-accent active:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring',
              ROW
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
        <div key={i} className="rounded-2xl bg-card pb-1.5">
          <div className="flex items-center gap-2.5 px-4 pt-3.5 pb-1">
            <div className="h-4 w-1 rounded-full bg-muted" />
            <div className="my-0.5 h-4 w-12 rounded bg-muted" />
          </div>
          <div>
            {[0, 1].map((way) => (
              <div key={way} className={cn('flex items-center justify-between px-4', ROW)}>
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
