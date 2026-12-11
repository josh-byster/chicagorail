/**
 * One station's board: live status, its name, refresh, a line filter and the
 * departures or arrivals themselves.
 */

import { RefreshCw } from 'lucide-react';
import { LineAlerts } from './Alerts';
import { LiveStatus } from './LiveStatus';
import { RouteFilterButtons } from './RouteFilterButtons';
import { ScheduleBoard } from './ScheduleBoard';
import { useStationBoard } from '@/hooks/useStationBoard';
import { stationTitle } from '@/lib/stationTitle';
import type { BoardKind, Stop } from '@/types/transit';

const HEADINGS = {
  departures: { label: 'Departures', time: 'Departs', place: 'Destination', noun: 'departures from' },
  arrivals: { label: 'Arrivals', time: 'Arrives', place: 'From', noun: 'arrivals into' },
} as const;

interface StationBoardProps {
  mode: BoardKind;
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
  mode,
  stopId,
  stop,
  routeId,
  onRouteChange,
  date,
  dateLabel,
  isToday,
  contextSearch,
}: StationBoardProps) {
  const board = useStationBoard(mode, stopId, { date, routeId });
  const { lines } = board;
  const heading = HEADINGS[mode];

  return (
    // Keyed so the results animate again when the question changes
    <section
      key={`board-${mode}-${stopId}-${date}`}
      className="animate-results flex flex-col gap-3"
      aria-label={heading.label}
    >
      <div className="flex items-end justify-between gap-4 pt-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {isToday && <LiveStatus updatedAt={board.updatedAt} live={board.live} />}
          <h2 className="truncate text-xl font-semibold tracking-tight">{stop ? stationTitle(stop.stop_name) : '…'}</h2>
          <p className="text-sm text-muted-foreground">
            {dateLabel}
            {lines.length > 0 && mode === 'departures'
              ? ` · ${lines.length} ${lines.length === 1 ? 'line' : 'lines'}`
              : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => board.refetch()}
          aria-label="Refresh"
          className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-background text-muted-foreground shadow-xs transition-colors hover:bg-accent hover:text-accent-foreground dark:bg-input/30"
        >
          <RefreshCw className={`size-4 ${board.isFetching ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {lines.length > 0 && (
        <RouteFilterButtons routes={lines} selectedRoute={routeId} onFilterChange={onRouteChange} />
      )}

      {isToday && <LineAlerts alerts={board.alerts} />}

      <ScheduleBoard
        rows={board.rows}
        timeHeading={heading.time}
        placeHeading={heading.place}
        isLoading={board.isLoading}
        isError={board.isError}
        error={board.error}
        emptyMessage={isToday ? `No more ${heading.noun} this station today` : `No ${heading.noun} this station that day`}
        isToday={isToday}
        contextSearch={contextSearch}
      />
    </section>
  );
}
