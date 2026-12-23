import { useLocation } from 'react-router-dom';
import { ErrorBoundary } from 'react-error-boundary';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CircleDot,
  Map as MapIcon,
  MapPin,
  Moon,
  Sun,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { isL } from '@/map/cta';
import { loadMap } from '@/map/load';
import { holdKeyboard } from '@/lib/keyboard';
import { chooseMap, mapChosen } from '@/lib/mapChoice';
import { setDark, useDark } from '@/lib/theme';
import { StationBoard } from '@/components/StationBoard';
import { ServiceAlerts } from '@/components/Alerts';
import { LiveNow, SearchBar, WaysIn } from '@/components/EntryPoints';
import { Footer } from '@/components/Footer';
import { LoadError } from '@/components/LoadError';
import { MapTools, PanelToggle, Wordmark } from '@/components/MapControls';
import { TripTicket } from '@/components/TripTicket';
import { Button } from '@/components/ui/button';
import { DateChooser, TrainRow, TripFields } from '@/components/TripPlanner';
import { StationSearch } from '@/components/StationPicker';
import { DirectionSwitch } from '@/components/DirectionSwitch';
import { RouteFilterButtons } from '@/components/RouteFilterButtons';
import type { RunningTrain, Stop } from '@/types/transit';
import type { EntryPoint } from '@/lib/links';
import { bySoonestArrival, defaultInbound, runKey } from '@/lib/vehicles';
import { TrainView } from '@/components/TrainView';
import { hasPassed } from '@/lib/trainInfo';
import { useTripDetails } from '@/hooks/useTripDetails';
import { useVehicles } from '@/hooks/useVehicles';
import { TripsResults } from '@/components/TripsResults';
import { BottomSheet, type BottomSheetHandle } from '@/components/BottomSheet';
import { useStop } from '@/hooks/useStop';
import { useHomeQuestion } from '@/hooks/useHomeQuestion';
import type { Screen, StationField } from '@/lib/homeQuestion';
import { dayOf } from '@/lib/serviceDay';
import { useSEO } from '@/hooks/useSEO';
import { useFlip } from '@/hooks/useFlip';
import { useScreenMotion, useScrollMemory } from '@/hooks/useScreenMotion';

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

/** What a screen reader calls each screen as it opens */
const PANE_NAMES: Record<Screen['kind'], string> = {
  start: 'Start page',
  live: 'Live trains',
  asking: 'Station search',
  board: 'Station trains',
  trip: 'Trip',
  train: 'Train details',
};

const LiveMap = lazy(loadMap);

/** Room for the panel beside the map: tablets and up, and a phone on its side. The `beside:` variant in index.css is the same */
const BESIDE = '(min-width: 700px), (min-width: 560px) and (max-height: 500px)';
/** The floating panel beside the map: its gap from the edges and its width, in px */
const PANEL = { gap: 10, width: 400, narrow: 340 };

export function Home() {
  const { question, screen, asking, dispatch, goBack, choose, selectedDate, isToday, isTomorrow, dateLabel, search } =
    useHomeQuestion();
  const { from: fromId, to: toId, route: routeId, date: dateString } = question;
  const trainId = question.train?.tripId ?? null;
  const serviceDate = question.train?.serviceDate ?? null;
  const setRoute = (route: string | undefined) => dispatch({ type: 'setRoute', route });

  const { pathname } = useLocation();
  const { kind } = screen;
  const exploring = kind === 'start';
  const way = useScreenMotion(kind);
  const scroller = useScrollMemory(
    pathname + search,
    [kind, fromId, toId, question.train?.tripId].join(),
    way
  );

  const large = useMediaQuery(BESIDE);
  const panelWidth = useMediaQuery('(min-width: 900px)') ? PANEL.width : PANEL.narrow;
  const [mapOpen, setMapOpen] = useState(mapChosen);
  const showMap = (open: boolean) => {
    chooseMap(open);
    setMapOpen(open);
  };
  /** Large screens: the panel can be put away to see the whole map */
  const [panelOpen, setPanelOpen] = useState(true);
  const liveTrains = useVehicles(
    'metra',
    mapOpen || exploring || kind === 'live' || question.entry === 'station'
  );
  const { vehicles } = liveTrains;
  // The L's are only on the map: there are too many to list, and its riders look for a station
  const { vehicles: lTrains } = useVehicles('cta', mapOpen);
  const mapped = useMemo(() => [...vehicles, ...lTrains], [vehicles, lTrains]);
  /** Phones: the sheet over the map, and how tall it has settled */
  const sheet = useRef<BottomSheetHandle>(null);
  const [sheetHeight, setSheetHeight] = useState(0);

  /** An answer opened from the map: make sure the sheet is up far enough to see it */
  const showResults = () => sheet.current?.reveal(1);

  const pickStation = (stopId: string) => {
    dispatch({ type: 'pickStation', stopId });
    if (!large) showResults();
  };

  const openTrain = (tripId: string, day: string) => {
    dispatch({ type: 'openTrain', tripId, serviceDate: day });
    if (!large) showResults();
  };

  const { data: fromStop } = useStop(fromId);
  const { data: toStop } = useStop(toId);

  const showTrips = !!fromId && !!toId;
  const showBoard = !!fromId && !toId;

  const railroad = isL(fromId) ? 'CTA L' : 'Metra';
  useSEO(
    useMemo(() => {
      if (trainId) return null;
      if (showTrips && fromStop && toStop) {
        return {
          title: `${fromStop.stop_name} to ${toStop.stop_name} - ${railroad} Schedule`,
          description: `View ${railroad} train schedule from ${fromStop.stop_name} to ${toStop.stop_name}. Find departure times, travel duration, and plan your Chicago train trip.`,
        };
      }
      if (showBoard && fromStop) {
        return {
          title: `${fromStop.stop_name} Departures - ${railroad} Schedule`,
          description: `${railroad} departures from ${fromStop.stop_name} station. View upcoming trains, schedules, and plan your Chicago rail connection.`,
        };
      }
      return {};
    }, [trainId, showTrips, showBoard, fromStop, toStop, railroad])
  );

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

  // What was tapped went with its screen: put focus on the new one, so the keyboard and a screen reader go on from there
  const focusedOn = useRef(kind);
  useEffect(() => {
    if (focusedOn.current === kind) return;
    focusedOn.current = kind;
    if (document.activeElement && document.activeElement !== document.body) return;
    document.querySelector<HTMLElement>('[data-pane]')?.focus({ preventScroll: true });
  }, [kind]);
  const paneProps = { 'data-pane': true, tabIndex: -1, role: 'group', 'aria-label': PANE_NAMES[kind] };

  // Back at the start with the sheet still up from an answer: down to where it shows the map again
  const settledAt = useRef(kind);
  useEffect(() => {
    if (settledAt.current === kind) return;
    settledAt.current = kind;
    if (kind === 'start') sheet.current?.settle(1);
  }, [kind]);
  const inset = useMemo(
    () =>
      large
        ? { left: panelOpen ? PANEL.gap + panelWidth : 0, top: 48, bottom: 0 }
        : // A sheet pulled nearly full leaves nothing to frame: keep to the part above its middle height
          { left: 0, top: 48, bottom: Math.min(sheetHeight, window.innerHeight * 0.55) },
    [large, panelOpen, panelWidth, sheetHeight]
  );

  /** The answer to what's been asked: a train, a board, or trips between two stations */
  const answers = (
    <>
      {showBoard && fromId && (
        <StationBoard
          key={`board-${fromId}-${dateString}`}
          stopId={fromId}
          stop={fromStop}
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

  const dark = useDark();
  const running = useMemo(() => [...vehicles].sort(bySoonestArrival), [vehicles]);
  const towardDowntown = useMemo(() => running.filter((v) => v.direction === 'inbound'), [running]);
  const awayFromDowntown = useMemo(() => running.filter((v) => v.direction === 'outbound'), [running]);
  // Mornings open on trains into the city, evenings on trains out, unless that side has none
  const [chosenInbound, setInbound] = useState<boolean | null>(null);
  const preferInbound = defaultInbound();
  const inbound =
    chosenInbound ?? ((preferInbound ? towardDowntown : awayFromDowntown).length > 0 ? preferInbound : !preferInbound);
  const onEnter = (next: EntryPoint) => {
    // The search field mounts after the navigation; raise the phone keyboard during the tap
    if (next !== 'live') holdKeyboard();
    dispatch({ type: 'enter', entry: next });
    // A station search needs the room; the live list shares the screen with the map
    if (!large) sheet.current?.reveal(next === 'live' ? 1 : 2);
  };
  /** Without the map, its controls sit in the page's header */
  const mapToggle = !mapOpen && (
    <Button
      variant="ghost"
      size="lg"
      aria-label="Show map"
      onClick={() => showMap(true)}
    >
      <MapIcon data-icon="inline-start" />
      <span className="hidden sm:inline">Map</span>
    </Button>
  );

  const dateChooser = (
    <DateChooser
      selectedDate={selectedDate}
      isToday={isToday}
      isTomorrow={isTomorrow}
      onDateChange={(date) => date && dispatch({ type: 'setDate', date: dayOf(date) })}
    />
  );

  const start = (
    <div data-way={way ?? undefined} className="screen flex min-h-full flex-col">
      {!mapOpen && (
        <header className="mx-auto flex min-h-16 w-full max-w-[1080px] items-center gap-1 pr-3 pl-5 sm:px-6">
          <Wordmark className="mr-auto" />
          {mapToggle}
          <Button
            variant="ghost"
            size="icon-lg"
            onClick={() => setDark(!dark)}
            aria-label={dark ? 'Light mode' : 'Dark mode'}
            title={dark ? 'Light mode' : 'Dark mode'}
          >
            {dark ? <Sun /> : <Moon />}
          </Button>
        </header>
      )}
      <nav
        aria-label="Start"
        className={cn(
          'mx-auto flex w-full flex-col gap-3 px-5 beside:gap-5',
          mapOpen ? 'pt-1 pb-4 beside:pt-5' : 'max-w-[488px] py-8 sm:pt-[8vh]'
        )}
      >
        <h1 className="sr-only">Chicago Rail</h1>
        <SearchBar onEnter={onEnter} />
        {large ? (
          <>
            <LiveNow trains={running} rows={4} onEnter={onEnter} onOpenTrain={openTrain} />
            <TripTicket
              selectedDate={selectedDate}
              isToday={isToday}
              isTomorrow={isTomorrow}
              onDateChange={(date) => dispatch({ type: 'setDate', date: dayOf(date) })}
              onEnter={onEnter}
            />
            <div className="flex flex-col gap-2">
              <ServiceAlerts agency="metra" />
              <ServiceAlerts agency="cta" />
            </div>
          </>
        ) : (
          <div className="flex flex-col">
            <WaysIn live={running.length} onEnter={onEnter} />
            <ServiceAlerts agency="metra" plain />
            <ServiceAlerts agency="cta" plain />
          </div>
        )}
      </nav>
      <Footer />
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
    // Something new to show, perhaps picked on the map: bring the panel back for it
    setPanelOpen(true);
  }
  const searching = asking ?? editing;
  const pickInline = (stop: Stop) => {
    if (!searching) return;
    // Keep the filtered list intact until the URL changes. Clearing it before
    // navigation paints all stations for one frame, especially on slower phones.
    if (!asking && stop.stop_id === (searching === 'from' ? fromId : toId)) {
      setEditing(null);
      return;
    }
    choose(searching, stop);
  };

  // Trains in service, the live way in
  const live = (
    <LiveList
      {...liveTrains}
      inbound={inbound}
      onInboundChange={setInbound}
      towardDowntown={towardDowntown}
      awayFromDowntown={awayFromDowntown}
      onOpenTrain={openTrain}
    />
  );

  // The open train's stops for the map, those behind it filled in (shared with the train view's query)
  const { data: openTrip } = useTripDetails(trainId, serviceDate ?? undefined);
  const tripStops = useMemo(() => {
    if (!openTrip) return [];
    return openTrip.stops.map((stop, index) => ({
      id: stop.stop.stop_id,
      passed: hasPassed(openTrip.progress, index),
    }));
  }, [openTrip]);

  const fields = (
    <TripFields
      onEdit={(field) => {
        setStationQuery('');
        setEditing(field);
      }}
      fromStop={fromStop}
      toStop={toStop}
      onClearFrom={() => dispatch({ type: 'clear', field: 'from' })}
      onClearTo={() => dispatch({ type: 'clear', field: 'to' })}
      onSwap={() => dispatch({ type: 'swap' })}
    />
  );

  const back = (
    <button
      type="button"
      onClick={goBack}
      aria-label="Back"
      title="Back (Esc)"
      className="pressable flex size-11 shrink-0 items-center justify-center rounded-full bg-card outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <ArrowLeft className="size-5" />
    </button>
  );
  /** A search opens in place, its box beside Back where the start's was: sliding in would shake it */
  const inPlace = mapOpen && !!searching;

  /** Everything past the start: an open train, or a back arrow, then the question and its answer */
  const detail = trainId ? (
    <div key={kind} data-way={way ?? undefined} className="screen">
      <TrainView
        key={`${trainId}-${serviceDate ?? ''}`}
        tripId={trainId}
        serviceDate={serviceDate ?? undefined}
        onStationSelect={pickStation}
        onBack={goBack}
        actions={mapToggle}
      />
    </div>
  ) : (
    <>
      {!inPlace && (
        <div className="sticky top-0 z-10 flex items-center gap-2 bg-panel px-4 pb-1 beside:pt-2">
          <button
            type="button"
            onClick={goBack}
            title="Back (Esc)"
            className="pressable -ml-2.5 flex h-11 shrink-0 items-center gap-2 rounded-full pr-4 pl-2.5 text-[15px] font-medium outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <ArrowLeft className="size-5" />
            Back
          </button>
          {!mapOpen && <Wordmark className="mr-auto text-base" />}
          {mapToggle}
        </div>
      )}
      <div
        key={kind}
        data-way={inPlace ? undefined : (way ?? undefined)}
        className={cn('screen relative flex flex-col gap-5 px-5 pb-6', !inPlace && 'pt-1')}
      >
        {kind === 'live' ? (
          live
        ) : (
          <>
            {searching ? (
              <StationSearch
                variant="inline"
                leading={inPlace && back}
                field={searching}
                label={
                  searching === 'to'
                    ? asking && fromStop ? `From ${fromStop.stop_name}` : 'To'
                    : asking && question.entry === 'station' ? 'Station lookup'
                    : asking && toStop ? `To ${toStop.stop_name}`
                    : 'From'
                }
                icon={
                  searching === 'to' ? (
                    <MapPin className="size-5 shrink-0 text-muted-foreground" />
                  ) : (
                    <CircleDot className="size-5 shrink-0 text-muted-foreground" />
                  )
                }
                lookup={question.entry === 'station' ? { trains: running, openTrain } : undefined}
                query={stationQuery}
                onQueryChange={setStationQuery}
                onSelect={pickInline}
                onClose={() => {
                  if (asking) goBack();
                  else setEditing(null);
                }}
                canCancel={!asking}
              />
            ) : (
              <>
                <div className="flex flex-col gap-4">
                  {fields}
                  {dateChooser}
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

  if (!mapOpen) {
    return (
      <div key={kind} ref={scroller} {...paneProps} className="h-dvh overflow-x-hidden overflow-y-auto bg-background outline-none">
        <div className={cn('relative', exploring ? 'h-full' : 'mx-auto max-w-2xl pb-10')}>{pane}</div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 overflow-hidden bg-map-ground">
      {/* The planner still works where the map can't be drawn or fetched */}
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <LiveMap
            vehicles={mapped}
            selected={selected}
            activeTrain={trainId}
            activeDate={serviceDate ?? openTrip?.service_date ?? null}
            activeRoute={openTrip?.route}
            tripStops={tripStops}
            inset={inset}
            onSelectStation={pickStation}
            onSelectTrain={(v) => openTrain(v.trip_id, v.service_date)}
            className="absolute inset-0"
          />
        </Suspense>
      </ErrorBoundary>
      <div
        className={cn(
          'pointer-events-none absolute top-2.5 right-0 flex justify-start px-2.5 transition-[left,opacity] duration-(--t-move) ease-(--ease-move) motion-reduce:transition-none beside:justify-center',
          // No room for it over the sheet on a short screen
          !large && window.innerHeight - sheetHeight < 60 && 'opacity-0'
        )}
        style={{ left: inset.left }}
      >
        <Wordmark className="glass h-11 rounded-full pr-4 pl-2.5 text-lg" />
      </div>
      <MapTools
        onHideMap={() => showMap(false)}
        className={cn(
          'absolute top-2.5 right-2.5 transition-[opacity,visibility] duration-(--t-quick) motion-reduce:transition-none',
          !large && sheetHeight > window.innerHeight * 0.8 && 'invisible opacity-0'
        )}
      />
      {large ? (
        <>
          <div
            className={cn(
              'floating-panel absolute z-20 rounded-3xl transition-[translate,visibility] duration-(--t-move) ease-(--ease-move) motion-reduce:transition-none',
              !panelOpen && 'invisible -translate-x-[calc(100%+2rem)]'
            )}
            style={{ left: PANEL.gap, top: PANEL.gap, bottom: PANEL.gap, width: panelWidth }}
          >
            <div
              key={kind}
              ref={scroller}
              {...paneProps}
              className="no-scrollbar relative h-full overflow-x-hidden overflow-y-auto rounded-[inherit] outline-none"
            >
              {pane}
            </div>
          </div>
          <div
            className="absolute top-2.5 z-10 transition-[left] duration-(--t-move) ease-(--ease-move) motion-reduce:transition-none"
            style={{ left: inset.left + PANEL.gap }}
          >
            <PanelToggle open={panelOpen} onToggle={() => setPanelOpen(!panelOpen)} />
          </div>
        </>
      ) : (
        <BottomSheet
          ref={sheet}
          onHeightChange={setSheetHeight}
          initial={exploring ? 1 : 2}
          contentKey={kind}
          scroller={scroller}
          pane={paneProps}
        >
          <div className={cn('relative', exploring && 'h-full')}>{pane}</div>
        </BottomSheet>
      )}
    </div>
  );
}

interface LiveListProps extends Omit<ReturnType<typeof useVehicles>, 'vehicles'> {
  inbound: boolean;
  onInboundChange: (inbound: boolean) => void;
  towardDowntown: RunningTrain[];
  awayFromDowntown: RunningTrain[];
  onOpenTrain: (tripId: string, serviceDate: string) => void;
}

/** Every train running, one direction at a time, soonest to arrive first */
function LiveList({
  inbound,
  onInboundChange,
  towardDowntown,
  awayFromDowntown,
  onOpenTrain,
  isLoading,
  error,
  isFetching,
  retry,
}: LiveListProps) {
  const [routeId, setRouteId] = useState<string>();
  const list = useFlip<HTMLUListElement>();
  const trains = inbound ? towardDowntown : awayFromDowntown;
  const lines = [...new Map(trains.map(({ route }) => [route.route_id, route])).values()].sort((a, b) =>
    a.route_short_name.localeCompare(b.route_short_name)
  );
  // A line whose last train has come in stops being a choice
  const only = lines.some((line) => line.route_id === routeId) ? routeId : undefined;
  const total = towardDowntown.length + awayFromDowntown.length;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="flex items-center gap-2.5 text-[28px] leading-tight font-semibold tracking-tight">Live trains</h1>
      {isLoading ? (
        <LiveListLoading />
      ) : error ? (
        <LoadError message={error} onRetry={retry} isRetrying={isFetching} />
      ) : total === 0 ? (
        <p className="text-sm text-muted-foreground">No live trains right now.</p>
      ) : (
        <>
          <DirectionSwitch
            inbound={inbound}
            onChange={onInboundChange}
            counts={{ inbound: towardDowntown.length, outbound: awayFromDowntown.length }}
          />
          {lines.length > 1 && <RouteFilterButtons routes={lines} selectedRoute={only} onFilterChange={setRouteId} />}
          <ul ref={list} className="relative -mx-2 flex flex-col">
            {trains
              .filter((train) => !only || train.route.route_id === only)
              .map((train) => (
                <li key={runKey(train)} data-flip={runKey(train)}>
                  <TrainRow v={train} active={false} onSelect={(t) => onOpenTrain(t.trip_id, t.service_date)} />
                </li>
              ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** The same shape as the list: which way, which line, then the trains */
function LiveListLoading() {
  return (
    <div role="status" aria-label="Finding live trains" className="trip-loading flex flex-col gap-4">
      <div className="h-11 rounded-full bg-card" />
      <div className="h-9 w-2/3 rounded-full bg-card" />
      <div>
        {[20, 26, 18, 32, 22].map((width, i) => (
          <div key={i} className="flex h-16 items-center gap-3.5">
            <span className="h-11 w-1 rounded-full bg-muted" />
            <span className="flex flex-1 flex-col gap-2">
              <span className="h-4 rounded bg-muted" style={{ width: `${width * 4}px` }} />
              <span className="h-3 w-40 rounded bg-muted" />
            </span>
            <span className="h-4 w-10 mt-3 self-start rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
