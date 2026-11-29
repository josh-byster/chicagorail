/**
 * The dense board shared by departures and arrivals.
 *
 * One row per train: when it goes, which line, and where it's headed (or where
 * it came from).
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as utils from '@/lib/time';
import type { RealtimePrediction, Route } from '@/types/transit';
import { RouteBadge } from './RouteBadge';
import { Card, CardFooter } from './ui/card';
import { Button } from './ui/button';
import { StatusBadge } from './Realtime';
import { effectiveTime, relativeDeparture, trainPath } from '@/lib/trainInfo';
import { APP_CONFIG } from '@/config';
import { DirectionSwitch } from './DirectionSwitch';
import { defaultInbound } from '@/lib/vehicles';

export interface BoardRow {
  tripId: string;
  serviceDate: string;
  /** Scheduled time at this station */
  time: string;
  route: Route;
  /** Headsign for departures, origin station for arrivals */
  place: string;
  realtime?: RealtimePrediction;
  /** Toward downtown; when given for both directions, the board splits by it */
  inbound?: boolean;
}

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

const gridClass =
  'grid grid-cols-[6.75rem_4.25rem_minmax(0,1fr)] items-center gap-3 px-4 sm:grid-cols-[10rem_5rem_minmax(0,1fr)] sm:gap-4 sm:px-5';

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
  const navigate = useNavigate();

  if (isLoading && rows.length === 0) {
    return (
      <Card className="overflow-hidden" role="status" aria-label={`Loading ${placeHeading}`}>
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

  return (
    <div className="flex flex-col gap-3">
      {split && <DirectionSwitch inbound={inbound} onChange={setInbound} counts={counts} />}
      <Card className="overflow-hidden">
        <div className={`${gridClass} border-b bg-muted/40 py-2.5 text-xs font-medium text-muted-foreground`}>
          <div>{timeHeading}</div>
          <div>Line</div>
          <div>{placeHeading}</div>
        </div>

        <ul aria-label={placeHeading} className="divide-y">
          {shown.map((row) => (
            <li key={`${row.tripId}-${row.time}`}>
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
                      className={`font-heading text-[15px] font-bold whitespace-nowrap tabular-nums ${row.realtime?.status === 'canceled' ? 'text-muted-foreground line-through' : ''}`}
                    >
                      {utils.formatTime(effectiveTime(row.time, row.realtime))}
                    </span>
                    {row.realtime && row.realtime.status !== 'on_time' && <StatusBadge realtime={row.realtime} />}
                  </span>
                  {isToday && row.realtime?.status !== 'canceled' && row.realtime?.status !== 'skipped' && (
                    <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                      {relativeDeparture(effectiveTime(row.time, row.realtime))}
                    </span>
                  )}
                </div>
                <div>
                  <RouteBadge route={row.route} wide />
                </div>
                <span className="min-w-0 truncate text-sm font-medium">{row.place}</span>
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
