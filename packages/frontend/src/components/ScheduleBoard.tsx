/**
 * The dense board shared by departures and arrivals.
 *
 * One row per train: when it goes, which line, and where it's headed (or where
 * it came from).
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as utils from '@/lib/time';
import type { BoardRow } from '@/types/transit';
import { AlertMark } from './Alerts';
import { RouteBadge } from './RouteBadge';
import { Card, CardFooter } from './ui/card';
import { Button } from './ui/button';
import { StatusBadge } from './Realtime';
import { expected, isOff } from '@/lib/liveTime';
import { trainPath } from '@/lib/links';
import { useNow } from '@/hooks/useNow';
import { APP_CONFIG } from '@/config';
import { DirectionSwitch } from './DirectionSwitch';
import { defaultInbound } from '@/lib/vehicles';

interface ScheduleBoardProps {
  rows: BoardRow[];
  /** "Departs" / "Arrives" */
  timeHeading: string;
  /** "Destination" / "From" */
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

/** Time, line (as wide as the longest line name on the board; none when there's one line), destination */
const gridClass =
  'grid grid-cols-[6.75rem_var(--line-col)_minmax(0,1fr)] items-center gap-3 px-4 sm:grid-cols-[10rem_var(--line-col)_minmax(0,1fr)] sm:gap-4 sm:px-5';

export function ScheduleBoard({
  rows,
  timeHeading,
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
        className="overflow-hidden"
        role="status"
        aria-label={`Loading ${placeHeading}`}
        style={{ ['--line-col' as string]: '4.4rem' }}
      >
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={`${gridClass} border-t py-3.5 first:border-t-0`}>
            <div className="h-4 w-14 animate-pulse rounded bg-muted" />
            <div className="h-5 w-14 animate-pulse rounded bg-muted" />
            <div className="h-4 w-32 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </Card>
    );
  }

  // A failed refresh keeps the last board (its age shows above); only an empty one is an error
  if (isError && rows.length === 0) {
    return (
      <Card className="border-destructive/40 p-4 text-sm text-destructive" role="alert">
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
  // Every train on one line: the filter above already says which, so no Line column
  const oneLine = new Set(rows.map((r) => r.route.route_id)).size === 1;
  const longestLine = Math.max(...rows.map((r) => r.route.route_short_name.length));
  const lineCol = oneLine ? '0px' : `calc(1.9rem + ${longestLine} * 0.5rem)`;

  return (
    <div className="flex flex-col gap-3" style={{ ['--line-col' as string]: lineCol }}>
      {split && <DirectionSwitch inbound={inbound} onChange={setInbound} counts={counts} />}
      <Card className="overflow-hidden">
        <div className={`${gridClass} border-b bg-muted/40 py-2.5 text-xs font-medium text-muted-foreground`}>
          <div>{timeHeading}</div>
          <div className={oneLine ? 'sr-only' : ''}>Line</div>
          <div>{placeHeading}</div>
        </div>

        <ul aria-label={placeHeading} className="divide-y">
          {shown.map((row) => (
            <li key={`${row.tripId}-${row.serviceDate}`}>
              <button
                type="button"
                onClick={() =>
                  navigate(trainPath(row.tripId, row.serviceDate, contextSearch), { viewTransition: true })
                }
                className={`${gridClass} w-full py-3 text-left transition-colors hover:bg-muted/50`}
              >
                <div className="flex flex-col">
                  {/* The live time, with how far off schedule it is right beside it */}
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span
                      className={`font-heading text-[15px] font-bold whitespace-nowrap tabular-nums ${row.call.realtime?.status === 'canceled' ? 'text-muted-foreground line-through' : ''}`}
                    >
                      {utils.formatTime(expected(row.call))}
                    </span>
                    {row.call.realtime && row.call.realtime.status !== 'on_time' && (
                      <StatusBadge realtime={row.call.realtime} />
                    )}
                  </span>
                  {isToday && !isOff(row.call) && (
                    <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                      {utils.relativeDeparture(expected(row.call), now)}
                    </span>
                  )}
                </div>
                <div>{!oneLine && <RouteBadge route={row.route} />}</div>
                <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
                  <span className="truncate">{row.place}</span>
                  <AlertMark alerts={row.alerts} />
                </span>
              </button>
            </li>
          ))}
        </ul>

        <CardFooter className="bg-muted/40">
          <span className="text-xs text-muted-foreground tabular-nums">
            Showing {shown.length} of {pool.length}
          </span>
          {shown.length < pool.length && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setVisible((count) => count + APP_CONFIG.limits.departuresPageSize)}
            >
              Show more
            </Button>
          )}
        </CardFooter>
      </Card>
    </div>
  );
}
