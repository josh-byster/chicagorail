/**
 * A station's trains.
 *
 * One row per train: its line, where it's headed, how it's running, and the
 * answer at the right: how long until it goes, or its time once that's more than
 * an hour. The next one to catch is larger, on a tile of its own.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatTime, relativeDeparture } from '@/lib/time';
import type { BoardRow } from '@/types/transit';
import { AlertMark } from './Alerts';
import { DayDivider } from './DayDivider';
import { LineBar } from './RouteBadge';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { StatusText } from './Realtime';
import { Ticker } from './Ticker';
import { Wait } from './Wait';
import { shortWait } from '@/lib/countdowns';
import { dayBreak } from '@/lib/dayBreak';
import { expected, expectedMs, isOff } from '@/lib/liveTime';
import { trainPath } from '@/lib/links';
import { cn } from '@/lib/utils';
import { useFlip } from '@/hooks/useFlip';
import { useNow } from '@/hooks/useNow';
import { APP_CONFIG } from '@/config';
import { DirectionSwitch } from './DirectionSwitch';
import { defaultInbound } from '@/lib/vehicles';

interface ScheduleBoardProps {
  rows: BoardRow[];
  /** What `place` is, for screen readers: "Destination" */
  placeHeading: string;
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  emptyMessage: string;
  /** Countdowns and delays only make sense for today */
  isToday?: boolean;
  /** Carried into the train detail link so it can offer a way back */
  contextSearch?: string;
}

/** How long after its time a train may still be at the platform, as `nextTrip` allows */
const GONE_MS = 60_000;

export function ScheduleBoard({
  rows: answered,
  placeHeading,
  isLoading,
  isError,
  error,
  emptyMessage,
  isToday = true,
  contextSearch = '',
}: ScheduleBoardProps) {
  const [visible, setVisible] = useState<number>(APP_CONFIG.limits.departuresPageSize);
  const [inbound, setInbound] = useState(defaultInbound);
  const now = useNow();
  // The answer can be old, more so when refreshing fails: "Now" mustn't outlast the train
  const rows = isToday ? answered.filter((r) => expectedMs(r.call) > now - GONE_MS) : answered;

  if (isLoading && rows.length === 0) return <ScheduleBoardLoading label={placeHeading} />;

  // A failed refresh keeps the last board (its age shows above); only an empty one is an error
  if (isError && rows.length === 0) {
    return (
      <Card className="border border-destructive/40 p-4 text-sm text-destructive" role="alert">
        {error || 'Failed to load. Please try again.'}
      </Card>
    );
  }

  if (rows.length === 0) {
    return <Card className="px-6 py-12 text-center text-sm text-muted-foreground">{emptyMessage}</Card>;
  }

  // Split by direction when trains go both ways, as at most stations outside downtown
  const counts = {
    inbound: rows.filter((r) => r.inbound === true).length,
    outbound: rows.filter((r) => r.inbound === false).length,
  };
  const split = counts.inbound > 0 && counts.outbound > 0;
  const pool = split ? rows.filter((r) => r.inbound === inbound) : rows;
  const shown = pool.slice(0, visible);
  // Every train on one line: the heading above already says which, so rows only wear its colour
  const oneLine = new Set(rows.map((r) => r.route.route_id)).size === 1;

  return (
    <div className="flex flex-col gap-2">
      {split && <DirectionSwitch inbound={inbound} onChange={setInbound} counts={counts} />}
      <div>
        <Trains
          // Another direction or line is another list, there at once rather than arriving row by row
          key={`${split && inbound}-${oneLine && rows[0].route.route_id}`}
          label={placeHeading}
          rows={shown}
          oneLine={oneLine}
          now={isToday ? now : null}
          contextSearch={contextSearch}
        />
        <div className="flex min-h-11 items-center justify-between gap-3 pt-2 pl-4">
          <span className="text-[13px] text-muted-foreground tabular-nums">
            Showing {shown.length} of {pool.length}
          </span>
          {shown.length < pool.length && (
            <Button
              variant="secondary"
              className="pressable h-11 px-5"
              onClick={() => setVisible((count) => count + APP_CONFIG.limits.departuresPageSize)}
            >
              Show more
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

interface TrainsProps {
  label: string;
  rows: BoardRow[];
  oneLine: boolean;
  /** Null on another day, when there's nothing to count down to */
  now: number | null;
  contextSearch: string;
}

function Trains({ label, rows, oneLine, now, contextSearch }: TrainsProps) {
  const navigate = useNavigate();
  const list = useFlip<HTMLUListElement>();
  const next = now !== null ? rows.find((row) => !isOff(row.call)) : undefined;
  return (
    <ul ref={list} aria-label={label} className="relative">
      {rows.map((row, i) => {
        // An L train can call twice, on its way to the Loop and back
        const key = `${row.tripId}-${row.serviceDate}-${row.call.scheduled}`;
        const day = dayBreak(rows[i - 1] && expected(rows[i - 1].call), expected(row.call));
        return (
          <li key={key} data-flip={key} className={cn(row === next && i > 0 && 'pt-1', row === next && 'pb-1')}>
            {day && <DayDivider day={day} />}
            <Train
              row={row}
              isNext={row === next}
              oneLine={oneLine}
              now={now}
              onOpen={() => navigate(trainPath(row.tripId, row.serviceDate, contextSearch), { viewTransition: true })}
            />
          </li>
        );
      })}
    </ul>
  );
}

interface TrainProps {
  row: BoardRow;
  isNext: boolean;
  oneLine: boolean;
  now: number | null;
  onOpen: () => void;
}

function Train({ row, isNext, oneLine, now, onOpen }: TrainProps) {
  const time = expected(row.call);
  const off = isOff(row.call);
  const wait = now !== null && !off ? shortWait(time, now) : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'pressable grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
        isNext
          ? 'rounded-2xl bg-card p-4 hover:bg-accent'
          : // Set in by the tile's padding, so names and times line up with the next train's
            'min-h-16 rounded-2xl px-4 py-2 hover:bg-accent/60'
      )}
    >
      {/* The answer: first when read aloud, at the right on screen */}
      <span className="col-start-3 row-start-1 flex flex-col items-end">
        {wait ? (
          <span>
            {wait !== 'Now' && <span className="sr-only">in </span>}
            <Wait className={isNext ? 'text-[44px]' : 'text-[26px]'}>{wait}</Wait>
          </span>
        ) : (
          <time dateTime={time} className="font-heading">
            {off ? (
              <s className="text-xl leading-none font-semibold tracking-tight text-muted-foreground tabular-nums">{formatTime(time)}</s>
            ) : (
              <Wait className={isNext ? 'text-[30px]' : 'text-xl'}>{formatTime(time)}</Wait>
            )}
          </time>
        )}
      </span>
      <span className="col-start-1 row-start-1">
        <LineBar route={row.route} off={off} className={isNext ? 'h-13' : undefined} />
      </span>
      <span className="col-start-2 row-start-1 flex min-w-0 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'truncate font-semibold tracking-tight',
              isNext ? 'text-xl leading-7' : 'text-[17px] leading-6',
              off && 'text-muted-foreground'
            )}
          >
            {row.place}
          </span>
          <AlertMark alerts={row.alerts} />
        </span>
        <span className="flex flex-wrap items-center gap-x-1.5 text-[13px] leading-5 text-muted-foreground tabular-nums empty:hidden">
          {!oneLine && (
            <>
              <span title={row.route.route_long_name}>{row.route.route_short_name}</span>
              {(now !== null && !off || row.call.realtime) && <span aria-hidden="true">&middot;</span>}
            </>
          )}
          {wait ? (
            <time dateTime={time} className="font-heading font-medium text-ink-subtle">
              <Ticker>{formatTime(time)}</Ticker>
            </time>
          ) : (
            now !== null && !off && <span>{relativeDeparture(time, now)}</span>
          )}
          {row.call.realtime && (
            <>
              {now !== null && !off && <span aria-hidden="true">&middot;</span>}
              <StatusText realtime={row.call.realtime} />
            </>
          )}
        </span>
      </span>
    </button>
  );
}

/** The board's shape while it loads: the next train's tile, then rows */
function ScheduleBoardLoading({ label }: { label: string }) {
  return (
    <div role="status" aria-label={`Loading ${label}`} className="trip-loading">
      {Array.from({ length: 6 }, (_, i) => (
        <div
          key={i}
          className={cn('grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 px-4', i === 0 ? 'mb-1 h-[84px] rounded-2xl bg-card' : 'h-16')}
        >
          <div className="h-11 w-1 rounded-full bg-muted" />
          <div className="flex flex-col gap-2">
            <div className="h-4 w-32 rounded bg-muted" />
            <div className="h-3 w-20 rounded bg-muted" />
          </div>
          <div className={cn('rounded-lg bg-muted', i === 0 ? 'h-10 w-20' : 'h-6 w-16')} />
        </div>
      ))}
    </div>
  );
}
