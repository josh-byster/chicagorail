/**
 * Trip results
 *
 * A trip is a single-answer question, so the next train a rider can catch gets
 * the one filled tile. Everything else is a row, the same shape for each so they
 * compare. Trains it's too late for but still on their way are one line at the top
 * until it's opened. Every train opens.
 */

import { ArrowRight, ChevronDown, TrainTrack } from 'lucide-react';
import type { DirectTrip, LiveCall, Stop } from '@/types/transit';
import { formatDuration, formatTime, relativeDeparture } from '@/lib/time';
import { RouteFilterButtons } from './RouteFilterButtons';
import { LineBar } from './RouteBadge';
import { DayDivider } from './DayDivider';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { AlertMark, LineAlerts, TrainAlerts } from './Alerts';
import { LiveStatus } from './LiveStatus';
import { useSteps } from '@/hooks/useSteps';
import { useDirectTrips, useTripsUnderway } from '@/hooks/useTrips';
import { expected, expectedMs, isShifted, nextTrip, rideMinutes, tripTrouble, tripsUnderway } from '@/lib/liveTime';
import { shortWait } from '@/lib/countdowns';
import { dayBreak } from '@/lib/dayBreak';
import { journeyFraction } from '@/lib/trainInfo';
import { isL } from '@/map/cta';
import { trainPath } from '@/lib/links';
import { cn } from '@/lib/utils';
import { useFlip } from '@/hooks/useFlip';
import { useNow } from '@/hooks/useNow';
import { LiveDot, StatusText } from './Realtime';
import { Ticker } from './Ticker';
import { Wait } from './Wait';


const keyOf = (trip: DirectTrip) => `${trip.trip_id}-${trip.service_date}`;
const nameOf = (trip: DirectTrip) => (trip.train_number ? `Train ${trip.train_number}` : trip.route.route_long_name);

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
  const { go } = useSteps();
  const { trips, alerts, error, refused, updatedAt, live, retry, isFetching } = useDirectTrips(from, to, date);
  const now = useNow();
  const next = trips
    ? nextTrip(trips.filter((t) => !routeId || t.route.route_id === routeId), isToday ? now : -Infinity)
    : null;
  // A train that has just left drops off the list, but the rider on it still wants to see it.
  // (Not on the L, where the next one matters more and there are too many of them on the way.)
  const left = useTripsUnderway(from, to, isToday && !isL(from));
  const underway = tripsUnderway(left.trips, now).filter(
    (t) => (!routeId || t.route.route_id === routeId) && (!next || keyOf(t) !== keyOf(next))
  );
  const openTrain = (trip: DirectTrip) =>
    go(trainPath(trip.trip_id, trip.service_date, contextSearch), { viewTransition: true });
  const onTheWay = underway.length > 0 && (
    <LeftTrains key={`${from}-${to}`} trips={underway} of={`${from}-${to}`} now={now} onOpen={openTrain} />
  );

  // A failed refresh keeps the last answer (and says how old it is); only no answer is an error
  if (!trips && error) {
    return (
      <Card className="border border-destructive/40 p-4 text-sm text-destructive" role="alert">
        <p>{error}</p>
        {!refused && (
          <Button className="mt-3" variant="outline" disabled={isFetching} onClick={() => retry()}>
            {isFetching ? 'Retrying…' : 'Try again'}
          </Button>
        )}
      </Card>
    );
  }

  // Both answers at once, so that the line on top doesn't push the rest down when it comes
  if (!trips || left.awaited) return <TripsLoading />;

  if (trips.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        {onTheWay}
        <LineAlerts alerts={alerts} />
        <Card className="flex flex-col items-center gap-2 px-6 py-10 text-center">
        <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-muted">
          <TrainTrack className="size-5 text-muted-foreground" />
        </div>
        <h3 className="text-sm font-semibold">No direct trains</h3>
        <p className="max-w-sm text-sm text-muted-foreground">
          {isToday
            ? 'No more trains run straight through between these stations today.'
            : `Nothing runs straight through between these stations ${dateLabel === 'Tomorrow' ? 'tomorrow' : `on ${dateLabel}`}.`}{' '}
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
        {onTheWay}
        <LineAlerts alerts={alerts} />
        <div role="status" className="flex flex-col items-start gap-3 text-sm">
          No direct trains on this line for the selected day.
          <Button variant="outline" onClick={() => onRouteChange(undefined)}>Show all lines</Button>
        </div>
      </div>
    );
  }
  // Ahead of the one to catch: canceled or not stopping, so it's clear why the next one is next.
  // A train that has gone since the last answer is left out.
  const at = next ? shown.indexOf(next) : shown.length;
  const missed = shown.slice(0, at).filter((t) => tripTrouble(t) !== null);
  const later = shown.slice(at + 1);
  const lastTrip = shown.filter((trip) => tripTrouble(trip) === null).pop();
  const places = { origin: fromStop?.stop_name, destination: toStop?.stop_name };
  const rowProps = { oneLine: lines.length === 1, now: isToday ? now : null, places };

  return (
    <div className="flex flex-col gap-4">
      {onTheWay}
      <div className="-mb-1 flex h-9 items-center justify-between gap-3 px-4">
        {isToday && next && <h3 className="text-lg font-semibold tracking-tight">Next train</h3>}
        {isToday ? <LiveStatus updatedAt={updatedAt} live={live} /> : <p className="text-sm text-muted-foreground">{dateLabel}</p>}
      </div>
      {lines.length > 1 && (
        <RouteFilterButtons routes={lines} selectedRoute={routeId} onFilterChange={onRouteChange} allLabel="All lines" />
      )}
      <LineAlerts alerts={alerts} />

      {(missed.length > 0 || next) && (
        <div className="flex flex-col gap-1">
          {missed.length > 0 && (
            <ul aria-label="Not running">
              {missed.map((trip) => (
                <li key={keyOf(trip)}>
                  <TripRow trip={trip} {...rowProps} onOpen={() => openTrain(trip)} />
                  <TrainAlerts alerts={trip.alerts} />
                </li>
              ))}
            </ul>
          )}
          {next && <NextTrain key={keyOf(next)} trip={next} now={isToday ? now : null} onOpen={() => openTrain(next)} />}
        </div>
      )}

      {!next && missed.length === 0 && (
        <Card className="px-6 py-10 text-center text-sm text-muted-foreground">No more trains between these stations today</Card>
      )}

      {later.length > 0 && (
        <section aria-labelledby="later-trains">
          <div className="flex items-baseline justify-between gap-3 px-4 pb-1">
            <h3 id="later-trains" className="text-lg font-semibold tracking-tight">{isToday ? 'Later today' : 'More trains'}</h3>
            {/* The L's list is only its next trains */}
            {lastTrip && !isL(from) && (
              <span className="text-[13px] text-muted-foreground tabular-nums">
                Last train {formatTime(expected(lastTrip.departure))}
              </span>
            )}
          </div>
          <Later key={routeId} trips={later} after={next} {...rowProps} onOpen={openTrain} />
        </section>
      )}
    </div>
  );
}

interface NextTrainProps {
  trip: DirectTrip;
  /** Null on another day, when there's nothing to count down to */
  now: number | null;
  onOpen: () => void;
}

/** The one to catch: how long there is to get to it, then when it leaves and gets in */
function NextTrain({ trip, now, onOpen }: NextTrainProps) {
  const departs = expected(trip.departure);
  const wait = now === null ? null : shortWait(departs, now);
  return (
    <div role="group" aria-label="Next train" className="@container flex flex-col gap-4 rounded-2xl bg-card p-4 transition-colors has-[>button:hover]:bg-accent">
      <button
        type="button"
        onClick={onOpen}
        className="pressable flex w-full flex-col gap-5 rounded-lg text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-card"
      >
        <span className="flex w-full items-center gap-3">
          <LineBar route={trip.route} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-[17px] leading-6 font-semibold tracking-tight">{nameOf(trip)}</span>
            <span className="flex flex-wrap items-center gap-x-1.5 text-[13px] leading-5 text-muted-foreground tabular-nums empty:hidden">
              <span title={trip.route.route_long_name}>{trip.route.route_short_name}</span>
              {!trip.train_number && <span>to {trip.trip_headsign}</span>}
              {trip.departure.realtime && <span aria-hidden="true">&middot;</span>}
              {trip.departure.realtime && <StatusText realtime={trip.departure.realtime} />}
            </span>
          </span>
          {now !== null && (
            <span className="flex items-center gap-2">
              {trip.departure.live && <LiveDot />}
              {wait ? (
                <span>
                  {wait !== 'Now' && <span className="sr-only">in </span>}
                  <Wait className="text-[44px]">{wait}</Wait>
                </span>
              ) : (
                <Ticker className="text-lg font-semibold tracking-tight whitespace-nowrap tabular-nums">
                  {relativeDeparture(departs, now)}
                </Ticker>
              )}
            </span>
          )}
        </span>
        <span className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-x-2 @min-[300px]:gap-x-3">
          <End label="Departs" call={trip.departure} />
          <span className="flex flex-col items-center gap-1.5 pb-[5px]">
            <span className="text-[13px] whitespace-nowrap text-muted-foreground">{formatDuration(rideMinutes(trip))} ride</span>
            {/* The ride, end to end */}
            <span className="relative h-0.5 w-full rounded-full" style={{ background: `#${trip.route.route_color}` }} aria-hidden="true">
              {['left-0', 'right-0'].map((end) => (
                <span
                  key={end}
                  className={cn('absolute top-1/2 size-2 -translate-y-1/2 rounded-full', end)}
                  style={{ background: `#${trip.route.route_color}` }}
                />
              ))}
            </span>
          </span>
          <End label="Arrives" call={trip.arrival} alignEnd />
        </span>
      </button>
      <TrainAlerts alerts={trip.alerts} />
    </div>
  );
}

function End({ label, call, alignEnd }: { label: string; call: LiveCall; alignEnd?: boolean }) {
  return (
    <span className={cn('grid grid-cols-[auto_auto] gap-x-1.5 gap-y-1', alignEnd ? 'justify-end' : 'justify-start')}>
      <span className="text-[13px] leading-4 text-muted-foreground">{label}</span>
      <span className={cn('col-span-2 text-xl @min-[300px]:text-[22px] leading-6 font-semibold tracking-tight whitespace-nowrap tabular-nums', alignEnd && 'text-right')}>
        <Ticker>{formatTime(expected(call))}</Ticker>
      </span>
      {isShifted(call) && (
        // No room for it on the narrowest phones
        <s className="sr-only col-start-2 row-start-1 text-[13px] leading-4 text-muted-foreground tabular-nums @min-[300px]:not-sr-only">
          <span className="sr-only">scheduled </span>
          {formatTime(call.scheduled)}
        </s>
      )}
    </span>
  );
}

interface RowProps {
  oneLine: boolean;
  now: number | null;
  places: { origin?: string; destination?: string };
}

/** The trains after the next one, with a break where the date turns */
function Later({ trips, after, onOpen, ...row }: RowProps & { trips: DirectTrip[]; after: DirectTrip | null; onOpen: (trip: DirectTrip) => void }) {
  const list = useFlip<HTMLUListElement>();
  return (
    <ul ref={list} className="relative">
      {trips.map((trip, i) => {
        const before = trips[i - 1] ?? after;
        const day = dayBreak(before ? expected(before.departure) : undefined, expected(trip.departure));
        return (
          <li key={keyOf(trip)} data-flip={keyOf(trip)}>
            {day && <DayDivider day={day} />}
            <TripRow trip={trip} {...row} onOpen={() => onOpen(trip)} />
          </li>
        );
      })}
    </ul>
  );
}

/** One train in a line or two: when it leaves and gets in, the ride, how it's running */
function TripRow({ trip, oneLine, now, places, onOpen }: RowProps & { trip: DirectTrip; onOpen: () => void }) {
  const trouble = tripTrouble(trip);
  const Time = trouble ? 's' : 'span';
  const departs = expected(trip.departure);
  const wait = now !== null && !trouble ? shortWait(departs, now) : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'pressable grid min-h-16 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 rounded-2xl px-4 py-2 text-left outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring'
      )}
    >
      <LineBar route={trip.route} off={!!trouble} />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={cn('flex flex-wrap items-center gap-x-2 text-[17px] leading-6 font-semibold max-[350px]:gap-x-1.5 max-[350px]:text-base tracking-tight tabular-nums', trouble && 'text-muted-foreground')}>
          <Time className="whitespace-nowrap">{formatTime(departs)}</Time>
          <ArrowRight className="size-3.5 text-muted-foreground" role="img" aria-label="to" />
          <Time className={cn('whitespace-nowrap', !trouble && 'text-ink-subtle')}>{formatTime(expected(trip.arrival))}</Time>
          <AlertMark alerts={trip.alerts} />
        </span>
        <span className="flex flex-wrap items-center gap-x-1.5 text-[13px] leading-5 text-muted-foreground tabular-nums">
          {!oneLine && <span title={trip.route.route_long_name}>{trip.route.route_short_name}</span>}
          {trip.train_number ? <span>#{trip.train_number}</span> : <span className="truncate">to {trip.trip_headsign}</span>}
          {trouble ? (
            <>
              <span aria-hidden="true">&middot;</span>
              <StatusText realtime={trouble.realtime} place={places[trouble.at]} className="whitespace-normal" />
            </>
          ) : (
            trip.departure.realtime && (
              <>
                <span aria-hidden="true">&middot;</span>
                <StatusText realtime={trip.departure.realtime} />
              </>
            )
          )}
        </span>
      </span>
      <span className="flex flex-col items-end gap-0.5 text-[13px] leading-5 whitespace-nowrap text-muted-foreground tabular-nums">
        {wait && (
          <span className="flex items-center gap-1.5 text-[15px] leading-6 font-semibold text-foreground">
            {trip.departure.live && <LiveDot />}
            <Ticker>{wait === 'Now' ? wait : `in ${wait}`}</Ticker>
          </span>
        )}
        {!trouble && <span className={cn(!wait && 'text-[15px]')}>{formatDuration(rideMinutes(trip))}</span>}
      </span>
    </button>
  );
}

/** The trip whose trains that have left are open, so they still are on coming Back from one of them */
let openedFor: string | null = null;

/** Trains that have already left, for a rider on one: a line, out of the way of the trains to catch, until it's opened */
function LeftTrains({ trips, of, now, onOpen }: { trips: DirectTrip[]; of: string; now: number; onOpen: (trip: DirectTrip) => void }) {
  return (
    <details
      className="group -my-1"
      open={openedFor === of}
      onToggle={(event) => {
        if (event.currentTarget.open) openedFor = of;
        else if (openedFor === of) openedFor = null;
      }}
    >
      <summary className="pressable flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-2xl px-4 text-[15px] font-medium text-muted-foreground tabular-nums outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {trips.length} {trips.length === 1 ? 'train' : 'trains'} already on the way
        <ChevronDown
          className="ml-auto size-4 shrink-0 transition-[rotate] duration-(--t-quick) group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>
      <ul className="unfold">
        {trips.map((trip) => (
          <li key={keyOf(trip)}>
            <UnderwayRow trip={trip} now={now} onOpen={() => onOpen(trip)} />
          </li>
        ))}
      </ul>
    </details>
  );
}

interface UnderwayRowProps {
  trip: DirectTrip;
  now: number;
  onOpen: () => void;
}

/** A train that has left the origin and is still on its way: how far along, and when it gets in */
function UnderwayRow({ trip, now, onOpen }: UnderwayRowProps) {
  const departed = expectedMs(trip.departure);
  const leftMinutes = Math.max(0, Math.floor((now - departed) / 60000));
  const arrives = expectedMs(trip.arrival);
  const progress = journeyFraction(departed, arrives, now) * 100;
  const realtime = trip.arrival.realtime ?? trip.departure.realtime;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="pressable flex w-full flex-col gap-2 rounded-2xl px-4 py-3 text-left text-[13px] leading-5 text-muted-foreground tabular-nums outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      <span className="flex w-full items-baseline justify-between gap-3">
        <span className="flex min-w-0 flex-wrap gap-x-1.5">
          <span className="font-medium text-ink-subtle">{nameOf(trip)}</span>
          <span className="sr-only">, on its way,</span>
          {realtime && realtime.status !== 'on_time' && <StatusText realtime={realtime} />}
        </span>
        <span className="font-medium whitespace-nowrap text-ink-subtle">
          <Ticker>{arrives - now < 60_000 ? 'Arriving now' : `Arrives ${relativeDeparture(expected(trip.arrival), now)}`}</Ticker>
        </span>
      </span>
      <span className="relative h-1 w-full rounded-full bg-muted" aria-hidden="true" data-progress={Math.round(progress)}>
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${progress}%`, background: `#${trip.route.route_color}` }} />
        <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground" style={{ left: `${progress}%` }} />
      </span>
      <span className="flex w-full justify-between gap-3">
        <span>Left {leftMinutes === 0 ? 'just now' : `${formatDuration(leftMinutes)} ago`}</span>
        <span className="flex gap-1.5">
          {isShifted(trip.arrival) && (
            <s>
              <span className="sr-only">scheduled </span>
              {formatTime(trip.arrival.scheduled)}
            </s>
          )}
          <span className="font-medium text-ink-subtle">{formatTime(expected(trip.arrival))}</span>
        </span>
      </span>
    </button>
  );
}


/** The results' shape while they load. Fast answers never show it (`trip-loading` waits a moment). */
function TripsLoading() {
  return (
    <div role="status" aria-label="Finding trains" className="trip-loading pt-12">
      <div className="flex h-[140px] flex-col justify-between rounded-2xl bg-card p-4">
        <div className="flex items-center gap-3">
          <div className="size-11 rounded-xl bg-muted" />
          <p className="flex-1 text-sm text-muted-foreground">Finding trains…</p>
          <div className="h-10 w-20 rounded-lg bg-muted" />
        </div>
        <div className="flex justify-between" aria-hidden="true">
          <div className="h-6 w-20 rounded bg-muted" />
          <div className="h-6 w-20 rounded bg-muted" />
        </div>
      </div>
      <div className="mt-11" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex h-16 items-center gap-3 px-4">
            <div className="h-12 w-1 rounded-full bg-muted" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="h-4 w-40 rounded bg-muted" />
              <div className="h-3 w-20 rounded bg-muted" />
            </div>
            <div className="h-4 w-12 rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
