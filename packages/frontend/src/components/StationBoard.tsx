/**
 * One station's board: its name, live status, refresh, a line filter and the
 * trains a rider can catch there.
 */

import { RefreshCw } from 'lucide-react';
import { LineAlerts } from './Alerts';
import { LBoard, LBoardLoading } from './LBoard';
import { LiveStatus } from './LiveStatus';
import { RouteFilterButtons } from './RouteFilterButtons';
import { ScheduleBoard } from './ScheduleBoard';
import { useStationBoard } from '@/hooks/useStationBoard';
import { isL } from '@/map/cta';
import { stationById } from '@/map/stations';
import { stationTitle } from '@/lib/stationTitle';
import type { Stop } from '@/types/transit';

interface StationBoardProps {
  stopId: string;
  stop: Stop | null | undefined;
  routeId: string | undefined;
  onRouteChange: (routeId: string | undefined) => void;
  date: string;
  dateLabel: string;
  isToday: boolean;
  /** The current query, so a train opened from the board comes back to it */
  contextSearch: string;
}

export function StationBoard({
  stopId,
  stop,
  routeId,
  onRouteChange,
  date,
  dateLabel,
  isToday,
  contextSearch,
}: StationBoardProps) {
  const board = useStationBoard(stopId, { date, routeId });
  const { lines } = board;

  // Known without the board, so the filter's place is kept while it loads
  const here = stationById(stopId)?.lines.length ?? 0;

  return (
    <section className="flex flex-col gap-4" aria-label="Departures">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h2 className="text-[28px] leading-[1.1] font-semibold tracking-tight text-balance">
            {stop ? stationTitle(stop.stop_name) : board.notFound ? 'Station not found' : '…'}
          </h2>
          <div className="flex min-h-5 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            {isToday ? <LiveStatus updatedAt={board.updatedAt} live={board.live} /> : <p>{dateLabel}</p>}
            {/* One line isn't worth a filter, but is worth naming */}
            {lines.length === 1 && (
              <p className="flex items-center gap-2">
                <span aria-hidden="true">&middot;</span>
                {lines[0].route_long_name}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => board.refetch()}
          aria-label="Refresh"
          className="pressable -mt-1 flex size-11 shrink-0 items-center justify-center rounded-full bg-card hover:bg-accent"
        >
          <RefreshCw className={`size-4 ${board.isFetching ? 'motion-safe:animate-spin' : ''}`} />
        </button>
      </div>

      {lines.length > 1 || routeId ? (
        <RouteFilterButtons routes={lines} selectedRoute={routeId} onFilterChange={onRouteChange} />
      ) : (
        board.isLoading && here > 1 && <div className="h-9" />
      )}

      <LineAlerts alerts={board.alerts} />

      {isL(stopId) && isToday && board.isLoading ? (
        <LBoardLoading lines={routeId ? 1 : here} />
      ) : isL(stopId) && isToday && board.rows.length > 0 ? (
        <LBoard key={routeId} rows={board.rows} contextSearch={contextSearch} />
      ) : (
        <ScheduleBoard
          rows={board.rows}
          placeHeading="Destination"
          isLoading={board.isLoading}
          isError={board.isError}
          error={board.notFound ? 'That station is not in the current schedule. An old link can stop working.' : board.error}
          emptyMessage={
            `${isToday ? 'No more departures' : 'No departures'} ${
              // Only the chosen line's are missing
              routeId && lines.length > 0 ? 'on this line' : 'from this station'
            } ${isToday ? 'today' : 'that day'}`
          }
          isToday={isToday}
          contextSearch={contextSearch}
        />
      )}
    </section>
  );
}
