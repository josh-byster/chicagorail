/**
 * Trip results
 *
 * A trip is a single-answer question, so the next train gets the whole card
 * and everything after it is a compact list underneath.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bookmark, BookmarkCheck, ChevronRight, TrainTrack } from 'lucide-react';
import type { DirectTrip, Route, Stop } from '@/types/transit';
import * as utils from '@/lib/time';
import { RouteFilterButtons } from './RouteFilterButtons';
import { RouteBadge } from './RouteBadge';
import { Card, CardFooter, CardHeader } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { useSavedTrips } from '@/hooks/useSavedTrips';
import {
  delayLabel,
  effectiveTime,
  formatDuration,
  relativeDeparture,
  trainNumber,
  trainPath,
} from '@/lib/trainInfo';
import { RealtimeNote, StatusBadge } from './Realtime';

/** Later trains are a fallback, not the answer — only a few earn a row up front */
const LATER_SHOWN = 5;

interface TripsResultsProps {
  trips: DirectTrip[];
  filteredTrips: DirectTrip[];
  tripRoutes: Route[];
  isLoading: boolean;
  error: string | null;
  selectedRoute: string | undefined;
  onRouteFilterChange: (routeId: string | undefined) => void;
  fromStop: Stop | null;
  toStop: Stop | null;
  dateLabel: string;
  isToday: boolean;
  /** Carried into train links so the detail page can offer a way back */
  contextSearch?: string;
}

export function TripsResults({
  trips,
  filteredTrips,
  tripRoutes,
  isLoading,
  error,
  selectedRoute,
  onRouteFilterChange,
  fromStop,
  toStop,
  dateLabel,
  isToday,
  contextSearch = '',
}: TripsResultsProps) {
  const navigate = useNavigate();
  const [visibleLater, setVisibleLater] = useState(LATER_SHOWN);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3" role="status" aria-label="Finding trains">
        <div className="h-[212px] animate-pulse rounded-xl border bg-muted/50" />
        <div className="h-40 animate-pulse rounded-xl border bg-muted/50" />
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-destructive/40 p-4 text-sm text-destructive" role="alert">
        {error}
      </Card>
    );
  }

  if (trips.length === 0) {
    return (
      <Card className="flex flex-col items-center gap-2 px-6 py-10 text-center">
        <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-muted">
          <TrainTrack className="size-5 text-muted-foreground" />
        </div>
        <h3 className="text-sm font-semibold">No direct trains</h3>
        <p className="max-w-sm text-sm text-muted-foreground">
          {isToday
            ? 'No more trains run straight through between these stations today.'
            : `Nothing runs straight through between these stations ${dateLabel.toLowerCase()}.`}{' '}
          You may need to transfer downtown.
        </p>
      </Card>
    );
  }

  const [next, ...later] = filteredTrips;
  const lastTrip = filteredTrips[filteredTrips.length - 1];
  const onlyRoute = tripRoutes.length === 1 ? tripRoutes[0] : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {tripRoutes.length > 1 && (
          <RouteFilterButtons
            routes={tripRoutes}
            selectedRoute={selectedRoute}
            onFilterChange={onRouteFilterChange}
            allLabel="All lines"
          />
        )}
        <span className="text-sm text-muted-foreground sm:ml-auto">
          {filteredTrips.length} direct {filteredTrips.length === 1 ? 'train' : 'trains'}
          {onlyRoute ? ` on ${onlyRoute.route_short_name}` : ''}
        </span>
      </div>

      {next && (
        <NextTrainCard
          trip={next}
          fromStop={fromStop}
          toStop={toStop}
          isToday={isToday}
          onOpen={() => navigate(trainPath(next.trip_id, next.service_date, contextSearch))}
        />
      )}

      {later.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader className="border-b">
            <h3 className="text-sm font-medium">Later {isToday ? 'today' : dateLabel.toLowerCase()}</h3>
            {lastTrip && (
              <span className="text-xs text-muted-foreground tabular-nums">
                Last train {utils.formatTime(lastTrip.origin_departure)}
              </span>
            )}
          </CardHeader>
          <ul className="divide-y">
            {later.slice(0, visibleLater).map((trip) => (
              <li key={`${trip.trip_id}-${trip.origin_departure}`}>
                <button
                  type="button"
                  onClick={() => navigate(trainPath(trip.trip_id, trip.service_date, contextSearch))}
                  className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 sm:px-5"
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="text-sm font-semibold tabular-nums">
                      {utils.formatTime(effectiveTime(trip.origin_departure, trip.realtime))}
                    </span>
                    <ArrowRight className="size-3.5 text-muted-foreground" />
                    <span className="text-sm tabular-nums text-muted-foreground">
                      {utils.formatTime(effectiveTime(trip.destination_arrival, trip.realtime_arrival))}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      &middot; {formatDuration(trip.duration_minutes)}
                    </span>
                    {trip.realtime && <StatusBadge realtime={trip.realtime} />}
                  </span>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                    {trainNumber(trip.trip_id) && <span className="font-mono">#{trainNumber(trip.trip_id)}</span>}
                    <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {later.length > visibleLater && (
            <CardFooter className="justify-center py-1.5">
              <Button variant="ghost" size="sm" onClick={() => setVisibleLater(later.length)}>
                Show all {later.length}
              </Button>
            </CardFooter>
          )}
        </Card>
      )}
    </div>
  );
}

interface NextTrainCardProps {
  trip: DirectTrip;
  fromStop: Stop | null;
  toStop: Stop | null;
  isToday: boolean;
  onOpen: () => void;
}

function NextTrainCard({ trip, fromStop, toStop, isToday, onOpen }: NextTrainCardProps) {
  const { saveTrip, removeTrip, isSaved } = useSavedTrips();
  const saved = !!fromStop && !!toStop && isSaved(fromStop.stop_id, toStop.stop_id);
  const number = trainNumber(trip.trip_id);
  const departs = effectiveTime(trip.origin_departure, trip.realtime);
  const arrives = effectiveTime(trip.destination_arrival, trip.realtime_arrival);
  const canceled = trip.realtime?.status === 'canceled';

  const toggleSaved = () => {
    if (!fromStop || !toStop) return;
    if (saved) {
      removeTrip(fromStop.stop_id, toStop.stop_id);
    } else {
      saveTrip({ origin: fromStop, destination: toStop });
    }
  };

  return (
    <Card className="flex flex-col gap-5 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <RouteBadge route={trip.route} />
        <span className="min-w-0 truncate text-sm text-muted-foreground">
          {number ? `Train ${number} · ` : ''}
          {trip.route.route_long_name}
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          {trip.realtime && <StatusBadge realtime={trip.realtime} />}
          {isToday && !canceled && <Badge variant="secondary" className="tabular-nums">{relativeDeparture(departs)}</Badge>}
        </span>
      </div>

      <div className="grid grid-cols-[auto_auto_auto] items-end justify-start gap-x-4 sm:gap-x-6">
        <TimeBlock label="Departs" time={departs} place={fromStop?.stop_name} canceled={canceled} />
        <ArrowRight className="mb-7 size-5 text-muted-foreground" />
        <TimeBlock label="Arrives" time={arrives} place={toStop?.stop_name} canceled={canceled} muted />
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        <span>{formatDuration(trip.duration_minutes)} ride</span>
        {trip.realtime && trip.realtime.status !== 'on_time' && !canceled && (
          <>
            <span aria-hidden="true">&middot;</span>
            <RealtimeNote realtime={trip.realtime} scheduled={trip.origin_departure} />
          </>
        )}
        {canceled && (
          <>
            <span aria-hidden="true">&middot;</span>
            <span className="text-destructive">{delayLabel(trip.realtime!)}: check the next train</span>
          </>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-t pt-4">
        <Button size="sm" onClick={onOpen}>
          View all stops
          <ChevronRight />
        </Button>
        <Button size="sm" variant="outline" onClick={toggleSaved} disabled={!fromStop || !toStop} aria-pressed={saved}>
          {saved ? <BookmarkCheck /> : <Bookmark />}
          {saved ? 'Saved' : 'Save trip'}
        </Button>
      </div>
    </Card>
  );
}

function TimeBlock({
  label,
  time,
  place,
  canceled,
  muted = false,
}: {
  label: string;
  time: string;
  place?: string;
  canceled: boolean;
  muted?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span
        className={`text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl ${muted ? 'text-foreground/70' : ''} ${canceled ? 'text-muted-foreground line-through' : ''}`}
      >
        {utils.formatTime(time)}
      </span>
      <span className="max-w-[9rem] truncate text-xs text-muted-foreground sm:max-w-[12rem]">{place ?? ' '}</span>
    </div>
  );
}
