/**
 * One train, shown in place on the home page under the map.
 *
 * A slab of its line's colour says which train, where it's going and what
 * happens next; under it, its stops as a line diagram with the train where it
 * is between them. When the railroad reports the train, that is where it
 * really is and how late it is running; without that it falls back to the
 * schedule and says so.
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, ChevronDown } from 'lucide-react';
import type { GetTripDetailsResponse, LiveCall, RealtimePrediction, Route, TripStop } from '@/types/transit';
import { LineAlerts, TrainAlerts } from '@/components/Alerts';
import { LiveStatus } from '@/components/LiveStatus';
import { LoadError } from '@/components/LoadError';
import { LineBar, TrainMarker } from '@/components/RouteBadge';
import { Ticker } from '@/components/Ticker';
import { useAhead } from '@/hooks/useAhead';
import { useFlip } from '@/hooks/useFlip';
import { useNow } from '@/hooks/useNow';
import { useSEO } from '@/hooks/useSEO';
import { useTripDetails } from '@/hooks/useTripDetails';
import { inkOn } from '@/lib/color';
import { StatusText } from '@/components/Realtime';
import { knownTrain } from '@/lib/knownTrain';
import { expected, expectedMs, isOff, isShifted } from '@/lib/liveTime';
import * as serviceDay from '@/lib/serviceDay';
import { formatDuration, formatTime, relativeDeparture } from '@/lib/time';
import { foldedStops, headline, placeBetween, type Headline, type Place } from '@/lib/trainInfo';
import { cn } from '@/lib/utils';
import { cta, withoutLines } from '@/map/cta';

interface TrainViewProps {
  tripId: string;
  /** Which day's run of this train; after midnight it is the previous calendar day */
  serviceDate?: string;
  /** Tapping a stop opens that station's board */
  onStationSelect?: (stopId: string) => void;
  onBack: () => void;
  /** Whatever else belongs beside the back button */
  actions?: ReactNode;
}

const HEADING = 'text-[28px] leading-8 font-semibold tracking-[-0.025em] text-balance break-words';

/** Drawing the whole line in takes this long, however many stops it has */
const DRAW_MS = 420;

export function TrainView({ tripId, serviceDate, onStationSelect, onBack, actions }: TrainViewProps) {
  const now = useNow();

  const { data: trip, isLoading, error, notFound, updatedAt, retry, isFetching } = useTripDetails(tripId, serviceDate);

  const number = trip?.train_number;

  useSEO(
    useMemo(
      () =>
        trip
          ? {
              title: `${trip.route.route_short_name} train${number ? ` #${number}` : ''} to ${trip.trip_headsign} - ${cta.lineById.has(trip.route.route_id) ? 'CTA L' : 'Metra'} Schedule`,
              description: `Every scheduled stop for ${trip.route.route_long_name} train${number ? ` #${number}` : ''} to ${trip.trip_headsign}.`,
            }
          : {},
      [trip, number]
    )
  );

  /** The slab's big answer; once it has scrolled away the bar above gives it instead */
  const answer = useRef<HTMLDListElement>(null);
  const scrolled = useScrolledPast(answer, !!trip);

  // Opened from a list, which train it is needn't wait for its stops
  const client = useQueryClient();
  const [known] = useState(() => knownTrain(client, tripId));
  const route = trip?.route ?? known?.route;
  const color = route ? `#${route.route_color}` : 'var(--muted)';
  const frame = { style: { '--line': color } as CSSProperties, onBack, actions };

  if (isLoading) {
    return (
      <Screen {...frame} title={known && <Title {...known} line={<Swap shown>{isOnL(known.route) ? 'CTA L' : known.route.route_long_name}</Swap>} />}>
        <LoadingTrain goingTo={known?.headsign} />
      </Screen>
    );
  }

  if (!trip) {
    return (
      <Screen {...frame} title={
          <span className="truncate text-[17px] font-semibold tracking-tight">
            {notFound ? 'Train not found' : 'Can’t show this train'}
          </span>
        }>
        <div className="px-5 pt-2">
          {notFound || !error ? (
            <LoadError message="That train is not in the current schedule. Timetables change, so an old link can stop working." />
          ) : (
            <LoadError message={error} onRetry={retry} isRetrying={isFetching} />
          )}
        </div>
      </Screen>
    );
  }

  const stops = trip.stops;
  const origin = stops[0];
  const terminus = stops[stops.length - 1];

  // Where it is comes from the API, the same answer the live list and the MCP server get
  // The L keeps to its timetable less closely, so without a report of its own a train's place is anyone's guess
  const onL = isOnL(trip.route);
  const isRunning = trip.progress.state === 'running' && (!onL || trip.progress.source === 'reported');
  const roundTrip = stops.length > 2 && origin.stop.stop_id === terminus.stop.stop_id;
  const goingTo = roundTrip ? `${trip.trip_headsign} and back` : trip.trip_headsign;
  const nextIndex = isRunning ? (trip.progress.stop_index ?? -1) : trip.progress.state === 'finished' ? stops.length : -1;
  // Metra sometimes says nothing about the next stop but does about later ones
  const report = trip.canceled
    ? undefined
    : stops.slice(Math.min(Math.max(nextIndex, 0), stops.length - 1)).find(({ call }) => call.realtime && !isOff(call))?.call
        .realtime;
  const line = onL ? `CTA L · ${isRunning ? 'live' : 'scheduled'} times` : trip.route.route_long_name;
  const main = headline(trip, isRunning, now);

  return (
    <Screen
      {...frame}
      title={
        <>
          <Title route={trip.route} number={number ?? null} line={<Swap shown={!scrolled}>{line}</Swap>}>
            <Swap shown={scrolled}>to {goingTo}</Swap>
          </Title>
          <SlimAnswer main={main} shown={scrolled} />
        </>
      }
    >
      <div className="flex flex-col gap-5 px-5 pt-2">
        <div className="flex flex-col gap-1">
          <h1
            aria-label={`${withoutLines(origin.stop.stop_name)} → ${goingTo}`}
            className={HEADING}
          >
            {goingTo}
          </h1>
          <p className="text-[15px] text-muted-foreground">
            from {withoutLines(origin.stop.stop_name)}
            {!report && !trip.canceled && !serviceDay.isToday(trip.service_date) && ` · ${serviceDay.dayLabel(trip.service_date)}`}
          </p>
          {!trip.canceled && <Run departs={origin.call} arrives={terminus.call} />}
          <LiveStatus updatedAt={updatedAt} live={isRunning} onlyWhenStale />
        </div>

        <dl ref={answer} className="flex flex-col gap-3 pt-1">
          {trip.canceled ? (
            <div role="alert" className="flex flex-col gap-1.5">
              <dt className="text-[32px] leading-none font-semibold tracking-tight">Canceled</dt>
              <dd className="text-[15px]">{onL ? 'CTA' : 'Metra'} has canceled this train.</dd>
            </div>
          ) : (
            <>
              <Answer main={main}>
                {!onL && <Running report={report} />}
              </Answer>
              {roundTrip && isRunning && (
                <div className="flex items-baseline gap-1.5 text-sm">
                  <dt>Last stop</dt>
                  <dd className="min-w-0 truncate font-semibold">{withoutLines(terminus.stop.stop_name)}</dd>
                  <dd className="ml-auto shrink-0 tabular-nums">
                    <Ticker>{relativeDeparture(expected(terminus.call), now)}</Ticker>
                  </dd>
                </div>
              )}
            </>
          )}
        </dl>

      </div>

      <div className="flex flex-col gap-5 px-5 pt-5 pb-8">
        {trip.alerts.length > 0 && <TrainAlerts alerts={trip.alerts} />}
        <LineDiagram
          trip={trip}
          nextIndex={nextIndex}
          place={isRunning && nextIndex >= 0 ? placeBetween(stops, nextIndex, now) : null}
          onSelect={onStationSelect}
        />
        <LineAlerts alerts={trip.lineAlerts} />
      </div>
    </Screen>
  );
}

const isOnL = (route: Route) => cta.lineById.has(route.route_id);

/** Which train it is */
function Title({ route, number, line, children }: { route: Route; number: string | null; line: ReactNode; children?: ReactNode }) {
  return (
    <>
      <LineBar route={route} className="h-9" />
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate text-[17px] font-semibold tracking-tight tabular-nums">
          {number ? `Train ${number}` : isOnL(route) ? route.route_long_name : route.route_short_name}
        </span>
        <span className="grid text-[13px] text-muted-foreground">
          {line}
          {children}
        </span>
      </span>
    </>
  );
}

/** The bar that stays at the top, over whatever the state is */
function Screen({
  title,
  style,
  onBack,
  actions,
  children,
}: {
  title?: ReactNode;
  style: CSSProperties;
  onBack: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col" aria-label="Train" style={style}>
      <div className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 bg-panel px-5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          title="Back (Esc)"
          className="pressable flex size-11 shrink-0 items-center justify-center rounded-full bg-card outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <ArrowLeft className="size-5" />
        </button>
        {title}
        {actions && <div className="-mr-2 ml-auto shrink-0">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** One of two lines sharing a place */
function Swap({ shown, children }: { shown: boolean; children: ReactNode }) {
  return (
    <span
      aria-hidden={!shown}
      className={cn('slab-swap col-start-1 row-start-1 truncate', !shown && 'translate-y-1 opacity-0')}
    >
      {children}
    </span>
  );
}

/** The big answer again, small, for when it has scrolled away */
function SlimAnswer({ main, shown }: { main: Headline; shown: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'slab-swap flex max-w-[45%] shrink-0 flex-col items-end leading-tight',
        !shown && 'pointer-events-none translate-y-2 opacity-0'
      )}
    >
      <Ticker className="text-[17px] font-semibold tracking-tight whitespace-nowrap tabular-nums">
        {main.unit ? `${main.value} ${main.unit}` : main.value}
      </Ticker>
      {main.stop && <span className="max-w-full truncate text-[13px]">{withoutLines(main.stop.stop.stop_name)}</span>}
    </span>
  );
}

/** When it left or leaves, when it gets in, and how long that takes, early or late. Where it is on the way is the stops' to show. */
function Run({ departs, arrives }: { departs: LiveCall; arrives: LiveCall }) {
  // Between the times as they're shown, without their seconds, so they add up
  const minute = (call: LiveCall) => Math.floor(expectedMs(call) / 60000);
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-[15px] text-muted-foreground tabular-nums">
      <Ticker>{formatTime(expected(departs))}</Ticker>
      <ArrowRight className="size-3.5" role="img" aria-label="to" />
      <Ticker>{formatTime(expected(arrives))}</Ticker>
      <span>· {formatDuration(minute(arrives) - minute(departs))}</span>
    </p>
  );
}

/** What happens next: the station, and how long until then */
function Answer({ main, children }: { main: Headline; children?: ReactNode }) {
  const name = main.stop ? withoutLines(main.stop.stop.stop_name) : '';
  return (
    <div className="flex items-end gap-4">
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <dt className="text-sm text-muted-foreground">{main.label}</dt>
        <dd className={cn('max-w-full font-semibold tracking-tight break-words', name.length > 22 ? 'text-lg leading-5.5' : 'text-[22px] leading-6.5')}>
          {name}
        </dd>
        {children}
      </div>
      <dd className="flex shrink-0 items-baseline gap-1.5 leading-none font-semibold tabular-nums">
        <Ticker className="text-[36px] tracking-[-0.04em]">{main.value}</Ticker>
        {main.unit && <span className="text-base tracking-tight text-muted-foreground">{main.unit}</span>}
      </dd>
    </div>
  );
}

/** How it's running, the one place that says so */
function Running({ report }: { report?: RealtimePrediction }) {
  return (
    <dd className="text-[15px] leading-6 font-semibold whitespace-nowrap">
      {report ? <StatusText realtime={report} className="text-[15px] font-semibold" /> : <span className="font-medium text-muted-foreground">Scheduled</span>}
    </dd>
  );
}

interface LineDiagramProps {
  trip: GetTripDetailsResponse;
  /** The stop it's heading for; past the last when it's done, -1 when there's no saying */
  nextIndex: number;
  /** Where to draw the train, when anyone knows */
  place: Place | null;
  onSelect?: (stopId: string) => void;
}

/** Every stop on one line, with the train where it is between them */
function LineDiagram({ trip, nextIndex, place, onSelect }: LineDiagramProps) {
  const { stops } = trip;
  const [open, setOpen] = useState(false);
  // A train that gets in while it's watched keeps its stops folded as they were
  const [watched, setWatched] = useState(false);
  if (place && !watched) setWatched(true);
  const folded = place || watched ? foldedStops(Math.min(nextIndex, stops.length - 1)) : 0;
  const from = open ? 0 : folded;
  const list = useFlip<HTMLOListElement>();

  // Only a line just opened draws itself: not stops unfolded later, nor the train moving on
  const [drawing, setDrawing] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setDrawing(false), DRAW_MS + 400);
    return () => clearTimeout(id);
  }, []);

  return (
    <div
      className="line-diagram relative"
      data-drawing={drawing}
      data-canceled={trip.canceled}
      style={{ '--leg': `${DRAW_MS / Math.max(1, stops.length - from)}ms` } as CSSProperties}
    >
      {folded > 0 && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="pressable -ml-2 flex h-11 items-center gap-1.5 rounded-full pr-3 pl-14 text-sm font-medium text-ink-subtle outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          {!open && (
            <span aria-hidden="true" className="absolute left-[11px] flex flex-col gap-1">
              {[0, 1, 2].map((dot) => (
                <span key={dot} className="size-1.5 rounded-full bg-muted-foreground/60" />
              ))}
            </span>
          )}
          {open ? 'Hide' : 'Show'} {folded} earlier stops
          <ChevronDown className={cn('size-4 transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')} />
        </button>
      )}
      <ol ref={list} className="relative flex flex-col">
        {stops.map((stop, index) => (
          <StopRow
            key={`${stop.stop.stop_id}-${stop.stop_sequence}`}
            trip={trip}
            stop={stop}
            hidden={index < from}
            nth={index - from}
            isEnd={index === 0 || index === stops.length - 1}
            isLast={index === stops.length - 1}
            isPast={index < nextIndex}
            isNext={index === nextIndex}
            isBehind={place ? index < place.index : index < nextIndex}
            trainAt={place?.index === index ? place.fraction : null}
            onSelect={onSelect}
          />
        ))}
      </ol>
    </div>
  );
}

interface StopRowProps {
  trip: GetTripDetailsResponse;
  stop: TripStop;
  hidden: boolean;
  /** Its place among the rows in view, for drawing them in turn */
  nth: number;
  isEnd: boolean;
  isLast: boolean;
  isPast: boolean;
  isNext: boolean;
  /** The track from here to the next stop is behind the train */
  isBehind: boolean;
  /** The train is on the track from here to the next stop, this much of the way */
  trainAt: number | null;
  onSelect?: (stopId: string) => void;
}

function StopRow({
  trip,
  stop,
  hidden,
  nth,
  isEnd,
  isLast,
  isPast,
  isNext,
  isBehind,
  trainAt,
  onSelect,
}: StopRowProps) {
  const ahead = useAhead();
  const skipped = stop.call.realtime?.status === 'skipped';
  const quiet = isPast || skipped || trip.canceled;
  const name = withoutLines(stop.stop.stop_name);
  // Read out as "5:20 PM, Naperville"; seen with the time on the right
  const row = (
    <>
      <span
        className={cn(
          'col-start-2 row-start-1 flex flex-col items-end text-[15px] leading-6 tabular-nums',
          quiet ? 'text-muted-foreground' : isNext ? 'font-bold' : 'font-medium'
        )}
      >
        <Ticker>{formatTime(expected(stop.call))}</Ticker>
        {isShifted(stop.call) && (
          <s className="sr-only">scheduled {formatTime(stop.call.scheduled)}</s>
        )}
      </span>
      <span className="col-start-1 row-start-1 flex min-w-0 flex-col">
        <span
          className={cn(
            'leading-6 text-balance break-words', // a long name takes a second line: which stop it is matters more than even rows
            isNext ? 'text-[17px] font-semibold tracking-tight' : 'text-[15px]',
            quiet && !isNext && 'text-muted-foreground',
            isEnd && !isNext && 'font-semibold'
          )}
        >
          {name}
        </span>
        {skipped && <span className="text-[13px] font-medium text-destructive">Not stopping</span>}
      </span>
    </>
  );
  const box = cn(
    'grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-3 rounded-2xl px-3 py-3 text-left',
    isNext && 'bg-card'
  );
  return (
    <li
      hidden={hidden}
      data-flip={hidden ? undefined : `${stop.stop.stop_id}-${stop.stop_sequence}`}
      className={cn('relative pl-9', trainAt !== null && !isLast && 'min-h-22')}
      style={{ '--nth': nth } as CSSProperties}
    >
      {/* The track from this stop's dot to the next one's, a row's height away */}
      {!isLast && (
        <span aria-hidden="true" className="line-leg absolute top-6 left-[9px] z-[1] h-full w-2.5 origin-top overflow-hidden bg-(--track)">
          {(isBehind || trainAt !== null) && (
            <span
              className="line-behind absolute inset-0 origin-top bg-(--track-quiet)"
              style={{ transform: `scaleY(${trainAt ?? 1})` }}
            />
          )}
        </span>
      )}
      {!skipped && <StopDot isMain={isEnd || isNext} quiet={quiet} color={trip.route.route_color} />}
      {trainAt !== null && (
        <span
          aria-hidden="true"
          data-train-at={trainAt.toFixed(2)}
          className={cn('line-train pointer-events-none absolute top-6 left-0 z-[3] w-7', !isLast && 'h-full')}
          style={{ transform: `translateY(${trainAt * 100}%)` }}
        >
          <span className="-mt-4 -ml-0.5 flex size-8 items-center justify-center rounded-[11px] bg-(--panel)">
            <TrainMarker route={trip.route} className="bg-(--track)!" />
          </span>
        </span>
      )}
      {onSelect ? (
        <button
          type="button"
          {...ahead({ type: 'pickStation', stopId: stop.stop.stop_id })}
          onClick={() => onSelect(stop.stop.stop_id)}
          title={`${stop.stop.stop_name} departures`}
          className={cn(box, 'pressable outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring')}
        >
          {row}
        </button>
      ) : (
        <div className={box}>{row}</div>
      )}
    </li>
  );
}

/** A stop on the track: a ring for the ends and the next stop, a small dot for the rest */
function StopDot({ isMain, quiet, color }: { isMain: boolean; quiet: boolean; color: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'line-dot absolute z-[2] rounded-full',
        isMain ? 'top-[15px] left-[5px] size-[18px] border-[4px] bg-panel' : 'top-[21px] left-[11px] size-1.5',
        isMain && (quiet ? 'border-muted-foreground' : 'border-foreground'),
        !isMain && quiet && 'bg-muted-foreground'
      )}
      style={!isMain && !quiet ? { backgroundColor: inkOn(color) } : undefined}
    />
  );
}

/** As tall as what it stands in for, so nothing moves when that comes */
function LoadingTrain({ goingTo }: { goingTo?: string }) {
  return (
    <div role="status" aria-label="Loading train" className="flex flex-col">
      <div className="flex flex-col gap-5 px-5 pt-2">
        <div className="flex flex-col gap-1">
          {goingTo ? (
            <h1 className="text-[28px] leading-8 font-semibold tracking-[-0.025em] text-balance break-words">{goingTo}</h1>
          ) : (
            <Bar className="trip-loading h-8 w-40" />
          )}
          <Bar className="trip-loading my-1 h-3.5 w-36" />
          <Bar className="trip-loading my-1 h-3.5 w-48" />
        </div>
        <div className="trip-loading flex h-[78px] items-end justify-between pt-1">
          <div className="flex flex-col gap-2.5 pb-1">
            <Bar className="h-3.5 w-16" />
            <Bar className="h-5 w-32" />
            <Bar className="h-3.5 w-20" />
          </div>
          <Bar className="h-9 w-20" />
        </div>
      </div>
      <div className="trip-loading relative flex flex-col px-5 pt-5">
        <span className="absolute top-11 bottom-6 left-[29px] w-2.5 bg-muted" />
        {[36, 24, 32, 20, 28].map((width, i) => (
          <div key={i} className="flex h-12 items-center justify-between pr-3 pl-12">
            <span className="h-3.5 rounded bg-muted" style={{ width: `${width * 4}px` }} />
            <span className="h-3.5 w-14 rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

const Bar = ({ className }: { className: string }) => <span className={cn('block rounded-md bg-muted', className)} />;

/** Whether an element has gone up under the bar at the top of whatever scrolls it */
function useScrolledPast(ref: React.RefObject<HTMLElement | null>, ready: boolean): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!ready || !element || !('IntersectionObserver' in window)) return;
    let root = element.parentElement;
    while (root && !/auto|scroll/.test(getComputedStyle(root).overflowY)) root = root.parentElement;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const top = entry.rootBounds?.top ?? 0;
        // Out of view below, in a sheet pulled low, isn't scrolled away
        setPast(!entry.isIntersecting && entry.boundingClientRect.top < top);
      },
      // The bar's own height, and the bottom of the answer, where little of it is left
      { root, rootMargin: '-104px 0px 0px 0px' }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, ready]);
  return past;
}
