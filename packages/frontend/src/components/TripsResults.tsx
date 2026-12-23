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
import { JourneyBar } from './JourneyBar';
import { Card, CardFooter, CardHeader } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { AlertMark, LineAlerts, TrainAlerts } from './Alerts';
import { LiveStatus } from './LiveStatus';
import { useDirectTrips, useTripsUnderway } from '@/hooks/useTrips';
import { useSavedTrips } from '@/hooks/useSavedTrips';
import { expected, expectedMs, isShifted, rideMinutes, tripTrouble, tripsUnderway } from '@/lib/liveTime';
import { isL } from '@/map/cta';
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
  const { trips, alerts, error, updatedAt, live, retry, isFetching } = useDirectTrips(from, to, date);
  const now = useNow();
  // (Not on the L, where the next one matters more and there are too many of them on the way.)
  // A train that has just left drops off the list, but the rider on it still wants to see it
  const underway = tripsUnderway(useTripsUnderway(from, to, isToday && !isL(from)), now).filter(
    (t) => !routeId || t.route.route_id === routeId
  );
  const openTrain = (trip: DirectTrip) =>
    navigate(trainPath(trip.trip_id, trip.service_date, contextSearch), { viewTransition: true });
  const onTheWay = underway.map((trip) => (
    <UnderwayCard
      key={`${trip.trip_id}-${trip.service_date}`}
      trip={trip}
      toStop={toStop}
      now={now}
      onOpen={() => openTrain(trip)}
    />
  ));

  // A failed refresh keeps the last answer (and says how old it is); only no answer is an error
  if (!trips && error) {
    return (
      <Card className="border border-destructive/40 p-4 text-sm text-destructive" role="alert">
        <p>{error}</p>
        <Button className="mt-3" variant="outline" disabled={isFetching} onClick={() => retry()}>
          {isFetching ? 'Retrying…' : 'Try again'}
        </Button>
      </Card>
    );
  }

  if (!trips) {
    return (
      <div role="status" aria-label="Finding trains" className="trip-loading">
        <Card className="flex min-h-60 flex-col gap-5 p-4 sm:p-5">
          <p className="text-sm text-muted-foreground">Finding trains…</p>
          <div className="flex gap-6 motion-safe:animate-pulse" aria-hidden="true">
            {['origin', 'destination'].map(end => (
              <div key={end} className="flex w-2/5 flex-col gap-2">
                <div className="h-3 w-14 rounded bg-muted" />
                <div className="h-8 rounded bg-muted" />
                <div className="h-3 w-3/4 rounded bg-muted" />
              </div>
            ))}
          </div>
          <div className="mt-auto border-t pt-4">
            <div className="h-8 w-32 rounded-md bg-muted" />
          </div>
        </Card>
      </div>
    );
  }

  if (trips.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <LineAlerts alerts={alerts} />
        {onTheWay}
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
      </div>
    );
  }

  const lines = Array.from(new Map(trips.map((t) => [t.route.route_id, t.route])).values());
  const shown = routeId ? trips.filter((t) => t.route.route_id === routeId) : trips;
  if (shown.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <LineAlerts alerts={alerts} />
        {onTheWay}
        <div role="status" className="flex flex-col items-start gap-3 text-sm">
          No direct trains on this line for the selected day.
          <Button variant="outline" onClick={() => onRouteChange(undefined)}>Show all lines</Button>
        </div>
      </div>
    );
  }
  const [next, ...later] = shown;
  const lastTrip = shown[shown.length - 1];

  return (
    <div className="flex flex-col gap-3">
      {isToday && <LiveStatus updatedAt={updatedAt} live={live} onlyWhenStale />}
      <LineAlerts alerts={alerts} />
      {onTheWay}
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
          onOpen={() => openTrain(next)}
        />
      )}

      {later.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader className="pb-1">
            <h3 className="text-lg font-semibold tracking-tight">{isToday ? 'Later today' : 'More trains'}</h3>
            {/* The L's list is only its next trains */}
            {lastTrip && !isL(from) && (
              <span className="text-xs text-muted-foreground tabular-nums">
                Last train {utils.formatTime(expected(lastTrip.departure))}
              </span>
            )}
          </CardHeader>
          <ul>
            {later.slice(0, visibleLater).map((trip) => (
              <li key={`${trip.trip_id}-${trip.service_date}`}>
                <button
                  type="button"
                  onClick={() => openTrain(trip)}
                  className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent sm:px-5"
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
            <CardFooter className="justify-center border-t-0 pt-0 pb-2">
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

interface UnderwayCardProps {
  trip: DirectTrip;
  toStop: Stop | null;
  now: number;
  onOpen: () => void;
}

/** A train that has left the origin and is still on its way: how far along, and when it gets in */
function UnderwayCard({ trip, toStop, now, onOpen }: UnderwayCardProps) {
  const leftMinutes = Math.max(0, Math.floor((now - expectedMs(trip.departure)) / 60000));
  const arriving = expectedMs(trip.arrival) - now < 60_000;
  return (
    <Card
      role="group"
      aria-label={`${trip.train_number ? `Train ${trip.train_number}` : trip.route.route_short_name} on its way`}
      className="flex flex-col gap-4 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <RouteBadge route={trip.route} />
        <span className="min-w-0 truncate text-sm text-muted-foreground">
          On its way{trip.train_number ? ` · Train ${trip.train_number}` : ''}
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          <TripBadge trip={trip} />
          <Badge variant="secondary" className="tabular-nums">
            {arriving ? 'Arriving now' : `Arrives ${utils.relativeDeparture(expected(trip.arrival), now)}`}
          </Badge>
        </span>
      </div>
      <JourneyBar departs={trip.departure} arrives={trip.arrival} color={`#${trip.route.route_color}`} now={now} running />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <span className="text-sm text-muted-foreground">
          Left {leftMinutes === 0 ? 'just now' : `${utils.formatDuration(leftMinutes)} ago`}
          {toStop ? ` · to ${toStop.stop_name}` : ''}
        </span>
        <Button size="sm" variant="outline" onClick={onOpen}>
          Follow this train
          <ChevronRight />
        </Button>
      </div>
    </Card>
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
    <Card className="@container flex flex-col gap-5 p-4 sm:p-5">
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

      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-x-2 @min-[350px]:gap-x-4 @min-[480px]:grid-cols-[auto_auto_auto] @min-[480px]:justify-start @min-[480px]:gap-x-6">
        <TimeBlock label="Departs" time={departs} place={fromStop?.stop_name} canceled={off} />
        <ArrowRight className="mt-6 size-4 text-muted-foreground @min-[350px]:mt-7 @min-[350px]:size-5" />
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

      <div className="flex flex-wrap gap-2">
        <Button size="lg" onClick={onOpen}>
          View all stops
          <ChevronRight />
        </Button>
        <Button size="lg" variant="secondary" onClick={toggleSaved} disabled={!fromStop || !toStop} aria-pressed={saved}>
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
        className={`font-heading text-[clamp(1.25rem,8.3cqw,2.25rem)] leading-tight font-semibold tracking-tight whitespace-nowrap tabular-nums ${muted ? 'text-foreground/70' : ''} ${canceled ? 'text-muted-foreground line-through' : ''}`}
      >
        {utils.formatTime(time)}
      </span>
      <span className="max-w-[12rem] text-xs break-words text-muted-foreground">{place ?? ' '}</span>
    </div>
  );
}
