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

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Bookmark,
  CircleDot,
  MapPin,
  Moon,
  RefreshCw,
  Search,
  Sun,
  TrainFront,
  X,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { setDark, useDark } from '@/lib/theme';
import geoData from '@/map/geo.json';
import { DepartureBoard } from '@/components/DepartureBoard';
import { ArrivalBoard } from '@/components/ArrivalBoard';
import { LineFilter } from '@/components/LineFilter';
import { DateChooser, TrainRow, TripFields } from '@/components/TripPlanner';
import { StationSearch } from '@/components/StationPicker';
import { DirectionSwitch } from '@/components/DirectionSwitch';
import type { StationField } from '@/hooks/useStationPicker';
import type { Stop } from '@/types/transit';
import { bySoonestArrival, defaultInbound, trainMatches } from '@/lib/vehicles';
import { TrainView } from '@/components/TrainView';
import { useTripDetails } from '@/hooks/useTripDetails';
import { tripProgress } from '@/lib/trainInfo';
import { useVehicles } from '@/hooks/useVehicles';
import { TripsResults } from '@/components/TripsResults';
import { LiveStatus } from '@/components/LiveStatus';
import { useStop } from '@/hooks/useStop';
import { useDepartures } from '@/hooks/useDepartures';
import { useArrivals } from '@/hooks/useArrivals';
import { useDirectTrips } from '@/hooks/useTrips';
import { useRoutesFromDepartures } from '@/hooks/useRoutes';
import { useSavedTrips } from '@/hooks/useSavedTrips';
import { useTripParams } from '@/hooks/useTripParams';
import { useSEO } from '@/hooks/useSEO';

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return matches;
}

const LiveMap = lazy(() => import('@/components/LiveMap'));

const geo = geoData as unknown as {
  lines: Array<{ id: string; color: string }>;
  stations: Array<{ id: string; name: string; lines: string[] }>;
};
const lineColor = new Map(geo.lines.map((l) => [l.id, l.color]));

/** "Northbrook" → "Northbrook Station"; names already ending in Station stay as they are */
const stationTitle = (name: string) => (/station$/i.test(name) ? name : `${name} Station`);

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
    reset,
  } = useTripParams();

  const { vehicles } = useVehicles();
  const large = useMediaQuery('(min-width: 1024px)');
  /** The search pane's right edge over the map, so the map starts beside it */
  const paneEl = useRef<HTMLDivElement>(null);
  const [paneRight, setPaneRight] = useState(0);
  useEffect(() => {
    const el = paneEl.current;
    if (!el || !large) return;
    const measure = () => setPaneRight(Math.round(el.getBoundingClientRect().right));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [large]);
  const results = useRef<HTMLDivElement>(null);

  /** A station tapped on the map opens that station; a destination is picked in the pane */
  const showResults = () =>
    requestAnimationFrame(() => results.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));

  const pickStation = (id: string) => {
    setStops({ from: id, to: null });
    if (!large) showResults();
  };

  const openTrain = (tripId: string, day: string) => {
    setTrain({ tripId, serviceDate: day });
    if (!large) showResults();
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
  const arrivals = useArrivals(showArrivals ? toId : null, {
    routeId,
    date: dateString,
  });
  const board = showArrivals ? arrivals : departures;

  const { data: trips, isLoading: tripsLoading, error: tripsError } = useDirectTrips(fromId, toId, dateString);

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

  /** Nothing chosen yet: the map is the page. Once there's an answer it steps back to a hero above it. */
  const exploring = isEmpty && !trainId;

  /** One step back: from a train to whatever was open under it, from an answer to the start (and today) */
  const goBack = () => {
    // From a train opened off a board or trip, back to that; otherwise back to the start
    if (trainId && (fromId || toId)) setTrain(null);
    else reset();
  };
  const goBackRef = useRef(goBack);
  useEffect(() => {
    goBackRef.current = goBack;
  });

  // Escape steps back, unless a dialog or popover is open or you're typing
  useEffect(() => {
    if (exploring) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [data-radix-popper-content-wrapper]')) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      goBackRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exploring]);
  /**
   * The map is always drawn at its full-screen size and the hero crops it, so
   * the canvas never resizes while the hero grows or shrinks; `bottom` is how
   * much of it the hero hides.
   */
  const [viewportHeight, setViewportHeight] = useState(() => window.innerHeight);
  useEffect(() => {
    const on = () => setViewportHeight(window.innerHeight);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const fullHeight = viewportHeight * 0.6;
  const heroHeight = viewportHeight * 0.36;
  const hidden = large || exploring ? 0 : Math.round(fullHeight - heroHeight);
  const inset = useMemo(() => ({ left: large ? paneRight : 0, top: 0, bottom: hidden }), [large, paneRight, hidden]);

  /** The answer to what's been asked: a train, a board, or trips between two stations */
  const answers = (
    <>
      {(showDepartures || showArrivals) && (
        // Keyed so the results animate again when the question changes
        <section
          key={`board-${fromId ?? ''}-${toId ?? ''}-${dateString}`}
          className="animate-results flex flex-col gap-3"
          aria-label={showArrivals ? 'Arrivals' : 'Departures'}
        >
          <div className="flex items-end justify-between gap-4 pt-2">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              {isToday && <LiveStatus updatedAt={board.dataUpdatedAt} live={board.realtimeAvailable} />}
              <h2 className="truncate text-xl font-semibold tracking-tight">
                {boardStop ? stationTitle(boardStop.stop_name) : '…'}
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
    </>
  );

  const hour = new Date().getHours();
  const greeting =
    hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  // The start page's one search box: stations and running trains together
  const dark = useDark();
  const [query, setQuery] = useState('');
  const [showRunning, setShowRunning] = useState(false);
  const q = query.trim().toLowerCase();
  const stationHits = useMemo(
    () => (q.length < 2 ? [] : geo.stations.filter((st) => st.name.toLowerCase().includes(q)).slice(0, 6)),
    [q]
  );
  const running = useMemo(() => [...vehicles].sort(bySoonestArrival), [vehicles]);
  // Metra's direction_id: 1 heads into Chicago, 0 heads out
  const towardDowntown = useMemo(() => running.filter((v) => v.trip.direction_id === 1), [running]);
  const awayFromDowntown = useMemo(() => running.filter((v) => v.trip.direction_id !== 1), [running]);
  // Mornings open on trains into the city, evenings on trains out, unless that side has none
  const [chosenInbound, setInbound] = useState<boolean | null>(null);
  const preferInbound = defaultInbound();
  const inbound =
    chosenInbound ?? ((preferInbound ? towardDowntown : awayFromDowntown).length > 0 ? preferInbound : !preferInbound);
  const trainHits = useMemo(
    () => (q ? running.filter((v) => trainMatches(v, q)) : inbound ? towardDowntown : awayFromDowntown),
    [running, q, inbound, towardDowntown, awayFromDowntown]
  );
  const sectionLabel = 'px-2 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase';

  const start = (
    <div className="flex flex-col gap-6 p-5">
      <div className="flex items-center gap-2.5">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <TrainFront className="size-4.5" />
        </span>
        <span className="font-semibold tracking-tight">Chicago Rail</span>
        <button
          type="button"
          onClick={() => setDark(!dark)}
          aria-label={dark ? 'Light mode' : 'Dark mode'}
          title={dark ? 'Light mode' : 'Dark mode'}
          className="ml-auto flex size-10 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </button>
      </div>
      <div>
        <h1 className="text-4xl font-bold tracking-tight">{greeting}.</h1>
      </div>

      <label className="flex h-14 items-center gap-3.5 rounded-xl border bg-background px-4 shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30">
        <Search className="size-5 shrink-0 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Station, train or line"
          aria-label="Search stations, trains or lines"
          className="min-w-0 flex-1 bg-transparent text-base font-medium outline-none placeholder:text-muted-foreground"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
          >
            <X className="size-4" />
          </button>
        )}
      </label>

      {!q && savedTrips.length > 0 && (
        <div className="-mt-2 flex flex-wrap gap-2">
          {savedTrips.slice(0, 3).map((t) => (
            <button
              key={`${t.origin.stop_id}-${t.destination.stop_id}`}
              type="button"
              onClick={() => setStops({ from: t.origin.stop_id, to: t.destination.stop_id })}
              className="inline-flex h-9 max-w-full items-center gap-1.5 rounded-full border bg-background px-3.5 text-sm font-medium shadow-xs transition-colors hover:bg-accent"
            >
              <Bookmark className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{t.origin.stop_name}</span>
              <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{t.destination.stop_name}</span>
            </button>
          ))}
        </div>
      )}

      {!q && vehicles.length > 0 && (
        <button
          type="button"
          onClick={() => setShowRunning((open) => !open)}
          aria-expanded={showRunning}
          className="group -mx-2 -mb-3 flex items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-accent"
        >
          <span className="font-heading text-lg font-bold tracking-tight">Live trains</span>
          <span className="font-heading text-lg font-semibold text-muted-foreground tabular-nums">
            {vehicles.length}
          </span>
          <ChevronDown
            className={cn(
              'ml-auto size-5 text-muted-foreground transition-transform group-hover:text-foreground',
              showRunning && 'rotate-180'
            )}
          />
        </button>
      )}

      {stationHits.length > 0 && (
        <section className="-mx-2 flex flex-col">
          <h2 className={sectionLabel}>Stations</h2>
          {stationHits.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => {
                setQuery('');
                setStops({ from: st.id, to: null });
              }}
              className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-accent"
            >
              <MapPin className="size-5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{st.name}</span>
              <span className="flex shrink-0 gap-1" aria-hidden="true">
                {st.lines.map((id) => (
                  <span key={id} className="size-2.5 rounded-full" style={{ background: lineColor.get(id) }} />
                ))}
              </span>
            </button>
          ))}
        </section>
      )}

      {(q ? trainHits.length > 0 : showRunning && vehicles.length > 0) && (
        <section className="-mx-2 flex flex-col">
          {q ? (
            <h2 className={sectionLabel}>Trains</h2>
          ) : (
            <DirectionSwitch
              className="mx-2 mb-2"
              inbound={inbound}
              onChange={setInbound}
              counts={{ inbound: towardDowntown.length, outbound: awayFromDowntown.length }}
            />
          )}
          {trainHits.map((v) => (
            <TrainRow
              key={`${v.trip.trip_id}-${v.service_date}`}
              v={v}
              active={false}
              onSelect={(t) => {
                setQuery('');
                openTrain(t.trip.trip_id, t.service_date);
              }}
            />
          ))}
        </section>
      )}

      {q && stationHits.length === 0 && trainHits.length === 0 && (
        <p className="px-1 text-sm text-muted-foreground">Nothing matches “{query.trim()}”.</p>
      )}

      <p className="border-t pt-4 text-xs text-muted-foreground">
        Times come from Metra’s GTFS feeds and can change. Not affiliated with Metra.
      </p>
    </div>
  );

  // Tapping From or To turns that field into the search, right where it is
  const [editing, setEditing] = useState<StationField | null>(null);
  const pickInline = (stop: Stop) => {
    if (editing === 'to') setTo(stop);
    else setFrom(stop);
    setEditing(null);
    setStationQuery('');
  };
  const [stationQuery, setStationQuery] = useState('');

  /** Everything past the start: a back arrow, then the question and its answer */
  const detail = (
    <>
      <div className="sticky top-0 z-10 flex items-center gap-1 border-b bg-card/95 px-3 py-2.5 backdrop-blur">
        <button
          type="button"
          onClick={goBack}
          aria-label="Back"
          title="Back (Esc)"
          className="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <ArrowLeft className="size-5" />
        </button>
        <span className="flex items-center gap-2 font-semibold tracking-tight">
          <TrainFront className="size-4.5 text-muted-foreground" />
          Chicago Rail
        </span>
      </div>
      <div ref={results} className="flex flex-col gap-6 p-5">
        {trainId ? (
          <TrainView
            key={`${trainId}-${serviceDate ?? ''}`}
            tripId={trainId}
            serviceDate={serviceDate ?? undefined}
            dateParam={dateString}
            onStationSelect={pickStation}
          />
        ) : (
          <>
            {editing ? (
              <StationSearch
                variant="inline"
                field={editing}
                label={editing === 'to' ? 'To' : 'From'}
                icon={
                  editing === 'to' ? (
                    <MapPin className="size-5 shrink-0 text-muted-foreground" />
                  ) : (
                    <CircleDot className="size-5 shrink-0 text-muted-foreground" />
                  )
                }
                query={stationQuery}
                onQueryChange={setStationQuery}
                onSelect={pickInline}
                onClose={() => {
                  setEditing(null);
                  setStationQuery('');
                }}
              />
            ) : (
              <>
                <div className="flex flex-col gap-4">
                  <TripFields
                    onEdit={(field) => {
                      setStationQuery('');
                      setEditing(field);
                    }}
                    fromStop={fromStop}
                    toStop={toStop}
                    fromRoutes={routesAtOrigin}
                    onClearFrom={() => setFrom(null)}
                    onClearTo={() => setTo(null)}
                    onSwap={swap}
                  />
                  <div>
                    <DateChooser
                      selectedDate={selectedDate}
                      isToday={isToday}
                      isTomorrow={isTomorrow}
                      onDateChange={setDate}
                    />
                  </div>
                </div>
                {answers}
              </>
            )}
          </>
        )}
      </div>
    </>
  );

  const pane = exploring ? start : detail;
  const selected = [fromId, toId].filter((id): id is string => id !== null);

  // The open train's stops for the map, those behind it filled in (shared with the train view's query)
  const { data: openTrip, updatedAt: tripUpdatedAt } = useTripDetails(trainId, serviceDate ?? undefined);
  const tripStops = useMemo(() => {
    if (!openTrip) return [];
    const { nextIndex, isRunning } = tripProgress(openTrip, tripUpdatedAt);
    return openTrip.stops.map((stop, index) => ({ id: stop.stop.stop_id, passed: isRunning && index < nextIndex }));
  }, [openTrip, tripUpdatedAt]);

  if (large) {
    // Desktop: the map is the page; the pane shows one thing at a time over it
    return (
      <section className="relative h-svh overflow-hidden bg-map-ground">
        <Suspense fallback={null}>
          <LiveMap
            vehicles={vehicles}
            selected={selected}
            activeTrain={trainId}
            tripStops={tripStops}
            inset={inset}
            freeScroll
            onSelectStation={pickStation}
            onSelectTrain={(v) => openTrain(v.trip.trip_id, v.service_date)}
            className="absolute inset-0"
          />
        </Suspense>
        <div className="pointer-events-none absolute inset-0 z-10 mx-auto flex w-full max-w-6xl px-6 py-6">
          <div ref={paneEl} className="pointer-events-auto flex max-h-full w-[30rem] flex-col">
            <Card className="[view-transition-name:pane] max-h-full gap-0 overflow-y-auto overscroll-contain rounded-2xl p-0 shadow-lg shadow-black/5">
              {pane}
            </Card>
          </div>
        </div>
      </section>
    );
  }

  // Phones and tablets: the map on top, the pane below it
  return (
    <>
      <section
        className="relative overflow-hidden border-b bg-map-ground transition-[height] duration-500 ease-in-out motion-reduce:transition-none"
        style={{ height: exploring ? fullHeight : heroHeight }}
      >
        <Suspense fallback={null}>
          <LiveMap
            vehicles={vehicles}
            selected={selected}
            activeTrain={trainId}
            tripStops={tripStops}
            inset={inset}
            freeScroll={exploring}
            onSelectStation={pickStation}
            onSelectTrain={(v) => openTrain(v.trip.trip_id, v.service_date)}
            className="absolute inset-x-0 top-0"
            style={{ height: fullHeight }}
          />
        </Suspense>
      </section>
      <div className="mx-auto w-full max-w-2xl scroll-mt-4 px-4 pt-4 pb-16">
        <Card className="[view-transition-name:pane] gap-0 rounded-2xl p-0">{pane}</Card>
      </div>
    </>
  );
}
