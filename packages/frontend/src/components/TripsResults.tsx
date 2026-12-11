/**
 * Trip results
 *
 * A trip is a single-answer question, so the next train gets the whole card
 * and everything after it is a compact list underneath.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bookmark, BookmarkCheck, ChevronRight, TrainTrack } from 'lucide-react';
import type { DirectTrip, Stop } from '@/types/transit';
import * as utils from '@/lib/time';
import { RouteFilterButtons } from './RouteFilterButtons';
import { RouteBadge } from './RouteBadge';
import { Card, CardFooter, CardHeader } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { AlertMark, LineAlerts, TrainAlerts } from './Alerts';
import { LiveStatus } from './LiveStatus';
import { useDirectTrips } from '@/hooks/useTrips';
import { useSavedTrips } from '@/hooks/useSavedTrips';
import { expected, isShifted, rideMinutes, tripTrouble } from '@/lib/liveTime';
import { trainPath } from '@/lib/links';
import { useNow } from '@/hooks/useNow';
import { StatusBadge } from './Realtime';

/** Later trains are a fallback, not the answer — only a few earn a row up front */
const LATER_SHOWN = 5;

interface TripsResultsProps {
  from: string;
  to: string;
  fromStop: Stop | null;
  toStop: Stop | null;
  routeId: string | undefined;
  onRouteChange: (routeId: string | undefined) => void;
  date: string;
  dateLabel: string;
  isToday: boolean;
  /** The current query, so a train opened from here comes back to it */
  contextSearch: string;
}

export function TripsResults({
  from,
  to,
  fromStop,
  toStop,
  routeId,
  onRouteChange,
  date,
  dateLabel,
  isToday,
  contextSearch,
}: TripsResultsProps) {
  const navigate = useNavigate();
  const [visibleLater, setVisibleLater] = useState(LATER_SHOWN);
  const { trips, alerts, error, updatedAt, live } = useDirectTrips(from, to, date);

  // A failed refresh keeps the last answer (and says how old it is); only no answer is an error
  if (!trips && error) {
    return (
      <Card className="border-destructive/40 p-4 text-sm text-destructive" role="alert">
        {error}
      </Card>
    );
  }

  if (!trips) {
    return (
      <div className="flex flex-col gap-3" role="status" aria-label="Finding trains">
        <div className="h-[212px] animate-pulse rounded-xl border bg-muted/50" />
        <div className="h-40 animate-pulse rounded-xl border bg-muted/50" />
      </div>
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

  const lines = Array.from(new Map(trips.map((t) => [t.route.route_id, t.route])).values());
  const shown = routeId ? trips.filter((t) => t.route.route_id === routeId) : trips;
  const [next, ...later] = shown;
  const lastTrip = shown[shown.length - 1];

  return (
    <div className="flex flex-col gap-3">
      {isToday && <LiveStatus updatedAt={updatedAt} live={live} onlyWhenStale />}
      {isToday && <LineAlerts alerts={alerts} />}
      {lines.length > 1 && (
        <RouteFilterButtons
          routes={lines}
          selectedRoute={routeId}
          onFilterChange={onRouteChange}
          allLabel="All lines"
        />
      )}

      {next && (
        <NextTrainCard
          trip={next}
          fromStop={fromStop}
          toStop={toStop}
          isToday={isToday}
          onOpen={() => navigate(trainPath(next.trip_id, next.service_date, contextSearch), { viewTransition: true })}
        />
      )}

      {later.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader className="border-b">
            <h3 className="text-sm font-medium">{isToday ? 'Later today' : 'More trains'}</h3>
            {lastTrip && (
              <span className="text-xs text-muted-foreground tabular-nums">
                Last train {utils.formatTime(expected(lastTrip.departure))}
              </span>
            )}
          </CardHeader>
          <ul className="divide-y">
            {later.slice(0, visibleLater).map((trip) => (
              <li key={`${trip.trip_id}-${trip.service_date}`}>
                <button
                  type="button"
                  onClick={() => navigate(trainPath(trip.trip_id, trip.service_date, contextSearch), { viewTransition: true })}
                  className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 sm:px-5"
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="font-heading text-[15px] font-bold tabular-nums">
                      {utils.formatTime(expected(trip.departure))}
                    </span>
                    <ArrowRight className="size-3.5 text-muted-foreground" />
                    <span className="text-sm tabular-nums text-muted-foreground">
                      {utils.formatTime(expected(trip.arrival))}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      &middot; {utils.formatDuration(rideMinutes(trip))}
                    </span>
                    <TripBadge trip={trip} />
                    <AlertMark alerts={trip.alerts} />
                  </span>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                    {trip.train_number && <span className="font-mono">#{trip.train_number}</span>}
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

/** How the trip is running; trouble at either end comes first */
function TripBadge({ trip }: { trip: DirectTrip }) {
  const realtime = tripTrouble(trip)?.realtime ?? trip.departure.realtime;
  return realtime ? <StatusBadge realtime={realtime} /> : null;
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
  const now = useNow();
  const number = trip.train_number;
  const departs = expected(trip.departure);
  const arrives = expected(trip.arrival);
  const trouble = tripTrouble(trip);
  const off = trouble !== null;
  const troublePlace = trouble?.at === 'destination' ? toStop : fromStop;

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
          <TripBadge trip={trip} />
          {isToday && !off && <Badge variant="secondary" className="tabular-nums">{utils.relativeDeparture(departs, now)}</Badge>}
        </span>
      </div>

      <div className="grid grid-cols-[auto_auto_auto] items-end justify-start gap-x-4 sm:gap-x-6">
        <TimeBlock label="Departs" time={departs} place={fromStop?.stop_name} canceled={off} />
        <ArrowRight className="mb-7 size-5 text-muted-foreground" />
        <TimeBlock label="Arrives" time={arrives} place={toStop?.stop_name} canceled={off} muted />
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        <span>{utils.formatDuration(rideMinutes(trip))} ride</span>
        {isShifted(trip.departure) && !off && (
          <>
            <span aria-hidden="true">&middot;</span>
            <span className="tabular-nums">scheduled {utils.formatTime(trip.departure.scheduled)}</span>
          </>
        )}
        {trouble && (
          <>
            <span aria-hidden="true">&middot;</span>
            <span className="text-destructive">{trouble.realtime.status === 'canceled'
                ? 'Canceled'
                : `Not stopping at ${troublePlace?.stop_name ?? 'your station'}`}
              : check the next train</span>
          </>
        )}
      </div>

      <TrainAlerts alerts={trip.alerts} />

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
        className={`font-heading text-3xl font-bold tracking-tight tabular-nums sm:text-4xl ${muted ? 'text-foreground/70' : ''} ${canceled ? 'text-muted-foreground line-through' : ''}`}
      >
        {utils.formatTime(time)}
      </span>
      <span className="max-w-[9rem] truncate text-xs text-muted-foreground sm:max-w-[12rem]">{place ?? ' '}</span>
    </div>
  );
}
