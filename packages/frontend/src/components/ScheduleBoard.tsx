/**
 * The dense board shared by departures and arrivals.
 *
 * One row per train: when it goes, which line, where it's headed (or where
 * it came from), and its train number.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as utils from '@/lib/time';
import type { RealtimePrediction, Route } from '@/types/transit';
import { RouteBadge } from './RouteBadge';
import { Card, CardFooter } from './ui/card';
import { Button } from './ui/button';
import { RealtimeNote, StatusBadge } from './Realtime';
import {
  effectiveTime,
  relativeDeparture,
  trainNumber,
  trainPath,
} from '@/lib/trainInfo';
import { APP_CONFIG } from '@/config';

export interface BoardRow {
  tripId: string;
  serviceDate: string;
  /** Scheduled time at this station */
  time: string;
  route: Route;
  /** Headsign for departures, origin station for arrivals */
  place: string;
  realtime?: RealtimePrediction;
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
  'grid grid-cols-[4.5rem_4.25rem_minmax(0,1fr)_auto] items-center gap-3 px-4 sm:grid-cols-[5.5rem_5rem_minmax(0,1fr)_3.5rem] sm:gap-4 sm:px-5';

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
  const navigate = useNavigate();

  if (isLoading && rows.length === 0) {
    return (
      <Card className="overflow-hidden" role="status" aria-label={`Loading ${placeHeading}`}>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={`${gridClass} border-t py-3.5 first:border-t-0`}>
            <div className="h-4 w-14 animate-pulse rounded bg-muted" />
            <div className="h-5 w-14 animate-pulse rounded bg-muted" />
            <div className="h-4 w-32 animate-pulse rounded bg-muted" />
            <div className="h-4 w-8 animate-pulse justify-self-end rounded bg-muted" />
          </div>
        ))}
      </Card>
    );
  }

  if (isError) {
    return (
      <Card className="border-destructive/40 p-4 text-sm text-destructive" role="alert">
        {error || 'Failed to load. Please try again.'}
      </Card>
    );
  }

  if (rows.length === 0) {
    return (
      <Card className="px-6 py-12 text-center text-sm text-muted-foreground">{emptyMessage}</Card>
    );
  }

  const shown = rows.slice(0, visible);

  return (
    <Card className="overflow-hidden">
      <div className={`${gridClass} border-b bg-muted/40 py-2.5 text-xs font-medium text-muted-foreground`}>
        <div>{timeHeading}</div>
        <div>Line</div>
        <div>{placeHeading}</div>
        <div className="text-right">Train</div>
      </div>

      <ul aria-label={placeHeading} className="divide-y">
        {shown.map((row) => (
          <li key={`${row.tripId}-${row.time}`}>
            <button
              type="button"
              onClick={() => navigate(trainPath(row.tripId, row.serviceDate, contextSearch))}
              className={`${gridClass} w-full py-3 text-left transition-colors hover:bg-muted/50`}
            >
              <div className="flex flex-col">
                <span
                  className={`font-heading text-[15px] font-bold whitespace-nowrap tabular-nums ${row.realtime?.status === 'canceled' ? 'text-muted-foreground line-through' : ''}`}
                >
                  {utils.formatTime(effectiveTime(row.time, row.realtime))}
                </span>
                {isToday && (
                  <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                    {relativeDeparture(effectiveTime(row.time, row.realtime))}
                  </span>
                )}
              </div>
              <div>
                <RouteBadge route={row.route} wide />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="truncate text-sm font-medium">{row.place}</span>
                {row.realtime && (
                  <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <StatusBadge realtime={row.realtime} />
                    <span className="truncate">
                      <RealtimeNote realtime={row.realtime} scheduled={row.time} />
                    </span>
                  </span>
                )}
              </div>
              <div className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                {trainNumber(row.tripId) ?? '—'}
              </div>
            </button>
          </li>
        ))}
      </ul>

      <CardFooter className="bg-muted/40">
        <span className="text-xs text-muted-foreground tabular-nums">
          Showing {shown.length} of {rows.length}
        </span>
        {shown.length < rows.length && (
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
  );
}
