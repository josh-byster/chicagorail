/**
 * Home page
 *
 * One screen: the planner stays at the top and the answer appears under it
 * as soon as you've said enough to have one. What you fill in decides which
 * answer you get.
 *
 *   from only      -> everything leaving that station
 *   to only        -> everything arriving into that station
 *   from + to      -> the next train between them
 */

import { useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { DepartureBoard } from '@/components/DepartureBoard';
import { ArrivalBoard } from '@/components/ArrivalBoard';
import { LineFilter } from '@/components/LineFilter';
import { TripPlanner } from '@/components/TripPlanner';
import { SystemMap } from '@/components/SystemMap';
import { TrainView } from '@/components/TrainView';
import { useVehicles, type Vehicle } from '@/hooks/useVehicles';
import { network } from '@/map/network';
import { cn } from '@/lib/utils';
import { TripsResults } from '@/components/TripsResults';
import { SavedTripCard } from '@/components/SavedTripCard';
import { LiveStatus } from '@/components/LiveStatus';
import { useStop } from '@/hooks/useStop';
import { useDepartures } from '@/hooks/useDepartures';
import { useArrivals } from '@/hooks/useArrivals';
import { useDirectTrips } from '@/hooks/useTrips';
import { useRoutesFromDepartures } from '@/hooks/useRoutes';
import { useSavedTrips } from '@/hooks/useSavedTrips';
import { useTripParams } from '@/hooks/useTripParams';
import { useSEO } from '@/hooks/useSEO';

export function Home() {
  const {
    fromId,
    toId,
    routeId,
    selectedDate,
    dateString,
    isToday,
    isTomorrow,
    dateLabel,
    search,
    setFrom,
    setTo,
    setDate,
    setRoute,
    swap,
    setStops,
    trainId,
    serviceDate,
    setTrain,
  } = useTripParams();

  const { vehicles, live } = useVehicles();
  const [focusLine, setFocusLine] = useState<string | null>(null);
  const results = useRef<HTMLDivElement>(null);

  /** A station tapped on the map: first tap is where you're leaving from, second is where you're going */
  const showResults = () =>
    requestAnimationFrame(() => results.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));

  const pickStation = (id: string) => {
    if (!fromId || (fromId && toId)) setStops({ from: id, to: null });
    else if (id !== fromId) setStops({ to: id });
    if (window.matchMedia('(max-width: 1279px)').matches) showResults();
  };

  const openTrain = (tripId: string, day: string) => {
    setTrain({ tripId, serviceDate: day });
    showResults();
  };

  const { data: fromStop } = useStop(fromId);
  const { data: toStop } = useStop(toId);
  const { data: savedTrips } = useSavedTrips();
  const { data: routesAtOrigin } = useRoutesFromDepartures(fromId, dateString);

  const showTrips = !!fromId && !!toId;
  const showDepartures = !!fromId && !toId;
  const showArrivals = !fromId && !!toId;
  const isEmpty = !fromId && !toId;

  const departures = useDepartures(showDepartures ? fromId : null, {
    routeId,
    date: dateString,
  });
  const arrivals = useArrivals(showArrivals ? toId : null, { routeId, date: dateString });
  const board = showArrivals ? arrivals : departures;

  const {
    data: trips,
    isLoading: tripsLoading,
    error: tripsError,
  } = useDirectTrips(fromId, toId, dateString);

  useSEO(
    useMemo(() => {
      if (showTrips && fromStop && toStop) {
        return {
          title: `${fromStop.stop_name} to ${toStop.stop_name} - Metra Schedule`,
          description: `View Metra train schedule from ${fromStop.stop_name} to ${toStop.stop_name}. Find departure times, travel duration, and plan your Chicago commuter train trip.`,
        };
      }
      if (showDepartures && fromStop) {
        return {
          title: `${fromStop.stop_name} Departures - Metra Schedule`,
          description: `Metra departures from ${fromStop.stop_name} station. View upcoming trains, schedules, and plan your Chicago commuter rail connection.`,
        };
      }
      if (showArrivals && toStop) {
        return {
          title: `${toStop.stop_name} Arrivals - Metra Schedule`,
          description: `Metra trains arriving into ${toStop.stop_name} station, with live delays where Metra reports them.`,
        };
      }
      return {};
    }, [showTrips, showDepartures, showArrivals, fromStop, toStop])
  );

  const filteredTrips = useMemo(
    () => (routeId ? trips.filter((t) => t.route.route_id === routeId) : trips),
    [trips, routeId]
  );

  const tripRoutes = useMemo(
    () => Array.from(new Map(trips.map((t) => [t.route.route_id, t.route])).values()),
    [trips]
  );

  const boardStop = showArrivals ? toStop : fromStop;

  return (
    <>
      <section className="overflow-hidden border-b bg-map-ground">
        <div className="relative mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6 xl:py-10">
          <div className="relative z-10 flex flex-col gap-3 xl:absolute xl:top-10 xl:left-6">
            <TrainCount count={vehicles.length} live={live} />
            <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl xl:max-w-[7em] xl:text-5xl">
              Every Metra train, live.
            </h1>
          </div>

          <div className="relative flex flex-col gap-5">
            <SystemMap
              vehicles={vehicles}
              selected={[fromId, toId].filter((id): id is string => id !== null)}
              focusLine={focusLine}
              activeTrain={trainId}
              onSelectStation={pickStation}
              onSelectTrain={(v) => openTrain(v.trip.trip_id, v.service_date)}
            />
            <LineLegend
              vehicles={vehicles}
              focusLine={focusLine}
              onFocusLine={setFocusLine}
              className="xl:absolute xl:top-0 xl:right-0 xl:w-28 xl:flex-col xl:flex-nowrap"
            />
            <div className="xl:absolute xl:bottom-0 xl:left-0 xl:z-10 xl:w-[21rem]">
              <TripPlanner
                fromStop={fromStop}
                toStop={toStop}
                fromRoutes={routesAtOrigin}
                selectedDate={selectedDate}
                isToday={isToday}
                isTomorrow={isTomorrow}
                onDateChange={setDate}
                onClearFrom={() => setFrom(null)}
                onClearTo={() => setTo(null)}
                onSwap={swap}
              />
            </div>
          </div>
        </div>
      </section>

    <div
      ref={results}
      className={cn(
        'mx-auto flex w-full max-w-2xl scroll-mt-20 flex-col gap-6 px-4 sm:px-6',
        (!isEmpty || savedTrips.length > 0 || trainId) && 'pt-8 pb-16'
      )}
    >
      {trainId && (
        <TrainView
          key={`${trainId}-${serviceDate ?? ''}`}
          tripId={trainId}
          serviceDate={serviceDate ?? undefined}
          dateParam={dateString}
          onClose={() => setTrain(null)}
        />
      )}


      {(showDepartures || showArrivals) && (
        // Keyed so the results animate again when the question changes
        <section
          key={`board-${fromId ?? ''}-${toId ?? ''}-${dateString}`}
          className="animate-results flex flex-col gap-3"
          aria-label={showArrivals ? 'Arrivals' : 'Departures'}
        >
          <div className="flex items-end justify-between gap-4 pt-2">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              {isToday && <LiveStatus updatedAt={board.dataUpdatedAt} />}
              <h2 className="truncate text-xl font-semibold tracking-tight">
                {showArrivals ? 'Arriving into ' : 'Leaving '}
                {boardStop?.stop_name ?? '…'}
              </h2>
              <p className="text-sm text-muted-foreground">
                {dateLabel}
                {routesAtOrigin.length > 0 && showDepartures
                  ? ` · ${routesAtOrigin.length} ${routesAtOrigin.length === 1 ? 'line' : 'lines'}`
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

          <LineFilter
            selectedRoute={routeId}
            onFilterChange={setRoute}
            stopId={showArrivals ? (toId ?? undefined) : (fromId ?? undefined)}
            date={dateString}
            mode={showArrivals ? 'arrivals' : 'departures'}
          />

          {showArrivals ? (
            <ArrivalBoard
              stopId={toId}
              routeFilter={routeId}
              date={dateString}
              isToday={isToday}
              contextSearch={search}
            />
          ) : (
            <DepartureBoard
              stopId={fromId}
              routeFilter={routeId}
              date={dateString}
              isToday={isToday}
              contextSearch={search}
            />
          )}
        </section>
      )}

      {showTrips && (
        <section
          key={`trip-${fromId}-${toId}-${dateString}`}
          className="animate-results"
          aria-label={`Trains from ${fromStop?.stop_name ?? 'origin'} to ${toStop?.stop_name ?? 'destination'}`}
        >
          <TripsResults
            trips={trips}
            filteredTrips={filteredTrips}
            tripRoutes={tripRoutes}
            isLoading={tripsLoading}
            error={tripsError}
            selectedRoute={routeId}
            onRouteFilterChange={setRoute}
            fromStop={fromStop}
            toStop={toStop}
            dateLabel={dateLabel}
            isToday={isToday}
            contextSearch={search}
          />
        </section>
      )}

      {isEmpty && savedTrips.length > 0 && (
        <>
          <SavedTripCard trip={savedTrips[0]} variant="hero" />

          {savedTrips.length > 1 && (
            <section className="flex flex-col gap-2 pt-2">
              <h2 className="text-sm font-medium text-muted-foreground">Saved trips</h2>
              {savedTrips.slice(1).map((trip) => (
                <SavedTripCard
                  key={`${trip.origin.stop_id}-${trip.destination.stop_id}`}
                  trip={trip}
                />
              ))}
            </section>
          )}
        </>
      )}
    </div>
    </>
  );
}

/** "● 29 trains", or nothing when Metra isn't reporting positions */
function TrainCount({ count, live }: { count: number; live: boolean }) {
  if (!live || count === 0) return null;
  return (
    <div className="flex items-center gap-2 text-sm font-medium tabular-nums">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:hidden" />
        <span className="relative inline-flex size-2 rounded-full bg-success" />
      </span>
      {count} {count === 1 ? 'train' : 'trains'} running
    </div>
  );
}

/** One swatch per line with how many of its trains are out; hover or tap to pick the line out on the map */
function LineLegend({
  vehicles,
  focusLine,
  onFocusLine,
  className,
}: {
  vehicles: ReadonlyArray<Vehicle>;
  focusLine: string | null;
  onFocusLine: (id: string | null) => void;
  className?: string;
}) {
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const v of vehicles) m.set(v.route.route_id, (m.get(v.route.route_id) ?? 0) + 1);
    return m;
  }, [vehicles]);
  return (
    <div className={cn('flex flex-wrap gap-1', className)} role="group" aria-label="Lines">
      {network.lines.map((line) => {
        const n = counts.get(line.id) ?? 0;
        const on = focusLine === line.id;
        return (
          <button
            key={line.id}
            type="button"
            aria-pressed={on}
            title={line.name}
            onPointerEnter={(e) => e.pointerType === 'mouse' && onFocusLine(line.id)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && onFocusLine(null)}
            onClick={() => onFocusLine(on ? null : line.id)}
            className={cn(
              'flex h-7 items-center gap-2 rounded-md px-2 text-xs font-semibold transition-[opacity,background-color]',
              on ? 'bg-map-ink text-map-ground' : 'hover:bg-map-ink/8',
              focusLine && !on && 'opacity-40',
              n === 0 && !on && 'opacity-50'
            )}
          >
            <span className="h-3 w-3 rounded-[3px]" style={{ background: line.color }} />
            {line.id}
            {n > 0 && <span className="ml-auto tabular-nums opacity-60">{n}</span>}
          </button>
        );
      })}
    </div>
  );
}
