/**
 * A station's trains.
 *
 * One row per train: where it's headed and on which line, when it goes, and how
 * it's running.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as utils from '@/lib/time';
import type { BoardRow } from '@/types/transit';
import { AlertMark } from './Alerts';
import { RouteBadge, RouteTile } from './RouteBadge';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { StatusText } from './Realtime';
import { expected, isOff } from '@/lib/liveTime';
import { trainPath } from '@/lib/links';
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

/** The line's tile, where it's going, when. The time comes first when read aloud, and sits at the right */
const gridClass = 'grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3';

export function ScheduleBoard({
  rows,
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
  const navigate = useNavigate();

  if (isLoading && rows.length === 0) {
    return (
      <Card
        className="px-4 py-1"
        role="status"
        aria-label={`Loading ${placeHeading}`}
      >
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={`${gridClass} py-3.5`}>
            <div className="size-8 animate-pulse rounded-[10px] bg-muted" />
            <div className="h-4 w-32 animate-pulse rounded bg-muted" />
            <div className="h-4 w-14 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </Card>
    );
  }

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
  // Every train on one line: the filter above already says which, so rows don't
  const oneLine = new Set(rows.map((r) => r.route.route_id)).size === 1;

  return (
    <div className="flex flex-col gap-2">
      {split && <DirectionSwitch inbound={inbound} onChange={setInbound} counts={counts} />}
      <div>
        <ul aria-label={placeHeading} className="-mx-2">
          {shown.map((row) => (
            // An L train can call twice, on its way to the Loop and back
            <li key={`${row.tripId}-${row.serviceDate}-${row.call.scheduled}`}>
              <button
                type="button"
                onClick={() =>
                  navigate(trainPath(row.tripId, row.serviceDate, contextSearch), { viewTransition: true })
                }
                className={`${gridClass} rounded-2xl px-2 py-2.5 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50`}
              >
                <span className="col-start-3 row-start-1 flex flex-col items-end gap-0.5">
                  <span
                    className={`font-heading text-base font-semibold whitespace-nowrap tabular-nums ${row.call.realtime?.status === 'canceled' ? 'text-muted-foreground line-through' : ''}`}
                  >
                    {utils.formatTime(expected(row.call))}
                  </span>
                  {/* How far off schedule it is, right under the live time */}
                  {row.call.realtime && row.call.realtime.status !== 'on_time' && (
                    <StatusText realtime={row.call.realtime} />
                  )}
                </span>
                <RouteTile route={row.route} className="col-start-1 row-start-1" />
                <span className="col-start-2 row-start-1 flex min-w-0 flex-col gap-0.5">
                  <span className="flex min-w-0 items-center gap-2 text-base font-semibold tracking-tight">
                    <span className="truncate">{row.place}</span>
                    <AlertMark alerts={row.alerts} />
                  </span>
                  <span className="flex min-h-5 items-center gap-2 text-[13px] text-muted-foreground tabular-nums">
                    {!oneLine && <RouteBadge route={row.route} />}
                    {isToday && !isOff(row.call) && (
                      <span className="whitespace-nowrap">{utils.relativeDeparture(expected(row.call), now)}</span>
                    )}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        <div className="flex min-h-10 items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground tabular-nums">
            Showing {shown.length} of {pool.length}
          </span>
          {shown.length < pool.length && (
            <Button
              variant="secondary"
              size="sm"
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
