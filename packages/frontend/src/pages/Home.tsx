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
 *
 * Before that, the start page's tiles each lead in to one of these.
 */

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CircleDot,
  MapPin,
  Moon,
  Search,
  Sun,
  TrainFront,
  X,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { setDark, useDark } from '@/lib/theme';
import { StationBoard } from '@/components/StationBoard';
import { EntryPoints } from '@/components/EntryPoints';
import { StationDots } from '@/components/StationDots';
import { DateChooser, TrainRow, TripFields } from '@/components/TripPlanner';
import { StationSearch } from '@/components/StationPicker';
import { DirectionSwitch } from '@/components/DirectionSwitch';
import type { StationField } from '@/hooks/useStationPicker';
import type { RunningTrain, Stop } from '@/types/transit';
import type { EntryPoint } from '@/lib/links';
import { bySoonestArrival, defaultInbound, trainMatches } from '@/lib/vehicles';
import { TrainView } from '@/components/TrainView';
import { useTripDetails } from '@/hooks/useTripDetails';
import { tripProgress } from '@/lib/trainInfo';
import { useVehicles } from '@/hooks/useVehicles';
import { TripsResults } from '@/components/TripsResults';
import { BottomSheet, type BottomSheetHandle } from '@/components/BottomSheet';
import { useStop } from '@/hooks/useStop';
import { useStationSearch } from '@/hooks/useStations';
import { aliasFor } from '@/lib/stations';
import { useRecentStops } from '@/hooks/useRecent';
import { useSavedTrips } from '@/hooks/useSavedTrips';
import { useTripParams } from '@/hooks/useTripParams';
import { chicagoHour } from '@/lib/serviceDay';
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
    entry,
    enter,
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
  /** Phones: the sheet over the map, and how tall it has settled */
  const sheet = useRef<BottomSheetHandle>(null);
  const [sheetHeight, setSheetHeight] = useState(0);

  /** An answer opened from the map: make sure the sheet is up far enough to see it */
  const showResults = () => sheet.current?.reveal(1);

  const isEmpty = !fromId && !toId;
  /** Which station a way in is waiting for; null once it has what it needs */
  const asking: StationField | null =
    entry === 'trip'
      ? !fromId ? 'from' : !toId ? 'to' : null
      : entry === 'departures' && isEmpty ? 'from'
      : entry === 'arrivals' && isEmpty ? 'to'
      : null;

  /** Answers what's being asked; planning a trip then asks for the other end */
  const answer = (id: string) => {
    if (asking === 'from') setStops({ from: id, view: entry === 'trip' && !toId ? 'trip' : null });
    else if (id !== fromId) setStops({ to: id });
  };

  const pickStation = (id: string) => {
    if (asking && !trainId) answer(id);
    else setStops({ from: id, to: null });
    if (!large) showResults();
  };

  const openTrain = (tripId: string, day: string) => {
    setTrain({ tripId, serviceDate: day });
    if (!large) showResults();
  };

  const { data: fromStop } = useStop(fromId);
  const { data: toStop } = useStop(toId);
  const { data: savedTrips } = useSavedTrips();
  const { addRecentStop } = useRecentStops();

  const showTrips = !!fromId && !!toId;
  const showDepartures = !!fromId && !toId;
  const showArrivals = !fromId && !!toId;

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

  const boardId = showArrivals ? toId : fromId;

  /** Nothing chosen yet: the map is the page. Once there's an answer it steps back to a hero above it. */
  const exploring = isEmpty && !trainId && !entry;

  /** One step back: from a train to whatever was open under it, from an answer to the start (and today) */
  const goBack = () => {
    // From a train opened off a board, trip or list, back to that; otherwise back to the start
    if (trainId && (fromId || toId || entry)) setTrain(null);
    else if (entry === 'trip' && asking === 'to') setStops({ from: null, view: 'trip' });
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
  const inset = useMemo(
    () => ({ left: large ? paneRight : 0, top: 0, bottom: large ? 0 : sheetHeight }),
    [large, paneRight, sheetHeight]
  );

  /** The answer to what's been asked: a train, a board, or trips between two stations */
  const answers = (
    <>
      {(showDepartures || showArrivals) && boardId && (
        <StationBoard
          key={`board-${fromId ?? ''}-${toId ?? ''}-${dateString}`}
          mode={showArrivals ? 'arrivals' : 'departures'}
          stopId={boardId}
          stop={showArrivals ? toStop : fromStop}
          routeId={routeId}
          onRouteChange={setRoute}
          date={dateString}
          dateLabel={dateLabel}
          isToday={isToday}
          contextSearch={search}
        />
      )}

      {showTrips && (
        <section
          key={`trip-${fromId}-${toId}-${dateString}`}
          className="animate-results"
          aria-label={`Trains from ${fromStop?.stop_name ?? 'origin'} to ${toStop?.stop_name ?? 'destination'}`}
        >
          <TripsResults
            from={fromId}
            to={toId}
            fromStop={fromStop}
            toStop={toStop}
            routeId={routeId}
            onRouteChange={setRoute}
            date={dateString}
            dateLabel={dateLabel}
            isToday={isToday}
            contextSearch={search}
          />
        </section>
      )}
    </>
  );

  const hour = chicagoHour();
  const greeting =
    hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  // The start page's one search box: stations and running trains together
  const dark = useDark();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const stationHits = useStationSearch(query).stops.slice(0, 6);
  const running = useMemo(() => [...vehicles].sort(bySoonestArrival), [vehicles]);
  const towardDowntown = useMemo(() => running.filter((v) => v.direction === 'inbound'), [running]);
  const awayFromDowntown = useMemo(() => running.filter((v) => v.direction === 'outbound'), [running]);
  // Mornings open on trains into the city, evenings on trains out, unless that side has none
  const [chosenInbound, setInbound] = useState<boolean | null>(null);
  const preferInbound = defaultInbound();
  const inbound =
    chosenInbound ?? ((preferInbound ? towardDowntown : awayFromDowntown).length > 0 ? preferInbound : !preferInbound);
  const trainHits = useMemo(
    () => (q ? running.filter((v) => trainMatches(v, q)) : []),
    [running, q]
  );
  const trainRows = (trains: RunningTrain[]) =>
    trains.map((v) => (
      <TrainRow
        key={`${v.trip_id}-${v.service_date}`}
        v={v}
        active={false}
        onSelect={(t) => {
          setQuery('');
          openTrain(t.trip_id, t.service_date);
        }}
      />
    ));

  const onEnter = (next: EntryPoint) => {
    enter(next);
    // A station search needs the room; the live list shares the screen with the map
    if (!large) sheet.current?.reveal(next === 'live' ? 1 : 2);
  };
  const sectionLabel = 'px-2 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase';

  const start = (
    <div className="flex flex-col gap-4 p-5 pt-2 lg:gap-6 lg:pt-5">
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

      {!q && <EntryPoints running={vehicles.length} onEnter={onEnter} />}

      {!q && savedTrips.length > 0 && (
        <div className="flex flex-wrap gap-2">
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

      {stationHits.length > 0 && (
        <section className="-mx-2 flex flex-col">
          <h2 className={sectionLabel}>Stations</h2>
          {stationHits.map((st) => (
            <button
              key={st.stop_id}
              type="button"
              onClick={() => {
                setQuery('');
                setStops({ from: st.stop_id, to: null });
              }}
              className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-accent"
            >
              <MapPin className="size-5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{st.stop_name}</span>
              {aliasFor(st, query) && (
                <span className="truncate text-xs text-muted-foreground">{aliasFor(st, query)}</span>
              )}
              <StationDots stopId={st.stop_id} />
            </button>
          ))}
        </section>
      )}

      {trainHits.length > 0 && (
        <section className="-mx-2 flex flex-col">
          <h2 className={sectionLabel}>Trains</h2>
          {trainRows(trainHits)}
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
  const [stationQuery, setStationQuery] = useState('');
  // Asking something else (Back, the map, ⌘K) puts the search away
  const [editedAt, setEditedAt] = useState(search);
  if (editedAt !== search) {
    setEditedAt(search);
    setEditing(null);
    setStationQuery('');
  }
  const searching = asking ?? editing;
  const pickInline = (stop: Stop) => {
    if (asking) {
      addRecentStop(stop);
      answer(stop.stop_id);
    } else if (editing === 'to') setTo(stop);
    else setFrom(stop);
    setEditing(null);
    setStationQuery('');
  };

  /** Trains in service, the live way in */
  const live =
    vehicles.length > 0 ? (
      <section className="-mx-2 flex flex-col">
        <DirectionSwitch
          className="mx-2 mb-2"
          inbound={inbound}
          onChange={setInbound}
          counts={{ inbound: towardDowntown.length, outbound: awayFromDowntown.length }}
        />
        {trainRows(inbound ? towardDowntown : awayFromDowntown)}
      </section>
    ) : (
      <p className="text-sm text-muted-foreground">No live trains right now.</p>
    );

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
            onStationSelect={pickStation}
          />
        ) : entry === 'live' && isEmpty ? (
          live
        ) : (
          <>
            {searching ? (
              <StationSearch
                key={searching}
                variant="inline"
                field={searching}
                label={
                  searching === 'from' ? 'From' : asking && fromStop ? `${fromStop.stop_name} to` : 'To'
                }
                icon={
                  searching === 'to' ? (
                    <MapPin className="size-5 shrink-0 text-muted-foreground" />
                  ) : (
                    <CircleDot className="size-5 shrink-0 text-muted-foreground" />
                  )
                }
                query={stationQuery}
                onQueryChange={setStationQuery}
                onSelect={pickInline}
                onClose={() => {
                  if (asking) goBack();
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
            activeRoute={openTrip?.route}
            tripStops={tripStops}
            inset={inset}
            onSelectStation={pickStation}
            onSelectTrain={(v) => openTrain(v.trip_id, v.service_date)}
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

  // Phones and tablets: the map fills the screen, the pane is a sheet over it
  return (
    <section className="fixed inset-0 overflow-hidden bg-map-ground">
      <Suspense fallback={null}>
        <LiveMap
          vehicles={vehicles}
          selected={selected}
          activeTrain={trainId}
          activeRoute={openTrip?.route}
          tripStops={tripStops}
          inset={inset}
          onSelectStation={pickStation}
          onSelectTrain={(v) => openTrain(v.trip_id, v.service_date)}
          className="absolute inset-0"
        />
      </Suspense>
      <BottomSheet ref={sheet} onHeightChange={setSheetHeight}>
        <div className="[view-transition-name:pane]">{pane}</div>
      </BottomSheet>
    </section>
  );
}
