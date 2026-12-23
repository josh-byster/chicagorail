/**
 * One train, shown in place on the home page under the map.
 *
 * Every stop for one train. When Metra's realtime feed reports the train's
 * position, the panel shows where it actually is and how late it is running;
 * without the feed it falls back to the schedule and says so.
 */

import { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import * as utils from '@/lib/time';
import type { TripStop } from '@/types/transit';
import { LineAlerts, TrainAlerts } from '@/components/Alerts';
import { RouteTile } from '@/components/RouteBadge';
import { useTripDetails } from '@/hooks/useTripDetails';
import { useNow } from '@/hooks/useNow';
import { useSEO } from '@/hooks/useSEO';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { StatusBadge, StatusText } from '@/components/Realtime';
import { expected, isOff, isShifted } from '@/lib/liveTime';
import * as serviceDay from '@/lib/serviceDay';
import { JourneyBar } from '@/components/JourneyBar';
import { cta, withoutLines } from '@/map/cta';
import { relativeDeparture } from '@/lib/time';

interface TrainViewProps {
  tripId: string;
  /** Which day's run of this train; after midnight it is the previous calendar day */
  serviceDate?: string;
  /** Tapping a stop opens that station's board */
  onStationSelect?: (stopId: string) => void;
}

export function TrainView({ tripId, serviceDate, onStationSelect }: TrainViewProps) {
  const now = useNow();

  const { data: trip, isLoading, error } = useTripDetails(tripId, serviceDate);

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

  if (isLoading) {
    return (
      <Screen>
        <div className="flex flex-col gap-3" role="status" aria-label="Loading train">
          <div className="h-6 w-40 animate-pulse rounded bg-muted" />
          <div className="h-8 w-72 animate-pulse rounded bg-muted" />
          <div className="mt-3 h-80 animate-pulse rounded-xl border bg-muted/50" />
        </div>
      </Screen>
    );
  }

  if (!trip) {
    return (
      <Screen>
        <Card className="border border-destructive/40 p-4 text-sm text-destructive" role="alert">
          {error || 'That train is not in the current schedule.'}
        </Card>
      </Screen>
    );
  }

  const stops = trip.stops;
  const origin = stops[0];
  const terminus = stops[stops.length - 1];

  // Where it is comes from the API, the same answer the live list and the MCP server get
  // The L keeps to its timetable less closely, so without a report of its own a train's place is anyone's guess
  const onL = cta.lineById.has(trip.route.route_id);
  const isRunning = trip.progress.state === 'running' && (!onL || trip.progress.source === 'reported');
  const roundTrip = stops.length > 2 && origin?.stop.stop_id === terminus?.stop.stop_id;
  const goingTo = roundTrip ? `${trip.trip_headsign} and back` : trip.trip_headsign;
  const nextIndex = trip.progress.stop_index ?? -1;
  const nextStop = nextIndex >= 0 ? stops[nextIndex] : undefined;
  // Metra sometimes says nothing about the next stop but does about later ones
  const report = isRunning ? stops.slice(nextIndex).find(({ call }) => call.realtime && !isOff(call))?.call.realtime : undefined;

  return (
    <Screen>

      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <RouteTile route={trip.route} className="size-11 rounded-full" />
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="text-lg font-semibold tracking-tight tabular-nums">
              {number ? `Train ${number}` : onL ? trip.route.route_long_name : trip.route.route_short_name}
            </span>
            <span className="truncate text-sm text-foreground/70">{onL ? `CTA L · ${isRunning ? 'live' : 'scheduled'} times` : trip.route.route_long_name}</span>
          </span>
          {trip.canceled ? (
            <Badge variant="destructive">Canceled</Badge>
          ) : (
            !report && <Badge variant="outline">{serviceDay.dayLabel(trip.service_date)}</Badge>
          )}
        </div>
        <h1
          aria-label={`${origin && withoutLines(origin.stop.stop_name)} → ${goingTo}`}
          className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 text-[22px] leading-[1.15] font-semibold tracking-tight"
        >
          <span className="break-words">{origin && withoutLines(origin.stop.stop_name)}</span>
          <ArrowRight className="size-5 text-foreground/60" />
          <span className="text-right break-words">{goingTo}</span>
        </h1>
        {origin && terminus && !trip.canceled && (
          <JourneyBar
            departs={origin.call}
            arrives={terminus.call}
            color={`#${trip.route.route_color}`}
            now={now}
            running={isRunning}
          />
        )}
        {isRunning && nextStop && (
          <dl className="grid grid-cols-2 gap-3">
            <Fact label="Next stop" detail={relativeDeparture(expected(nextStop.call), now)}>
              {withoutLines(nextStop.stop.stop_name)}
            </Fact>
            {onL && terminus ? (
              <Fact label="Last stop" detail={relativeDeparture(expected(terminus.call), now)}>
                {withoutLines(terminus.stop.stop_name)}
              </Fact>
            ) : (
              <Fact label="Running" detail={report ? 'By Metra’s live feed' : 'No live report'}>
                {report ? (
                  <StatusText realtime={report} className="text-lg font-semibold" />
                ) : (
                  'As scheduled'
                )}
              </Fact>
            )}
          </dl>
        )}
      </div>

      <TrainAlerts alerts={trip.alerts} />

      {trip.canceled && (
        <Card
          role="alert"
          className="border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm font-medium text-destructive sm:px-5"
        >
          Metra has canceled this train.
        </Card>
      )}

      <Card className="px-4 py-2 sm:px-5">
        <ol className="flex flex-col">
          {stops.map((stop, index) => (
            <StopRow
              key={`${stop.stop.stop_id}-${stop.stop_sequence}`}
              stop={stop}
              routeColor={trip.route.route_color}
              isFirst={index === 0}
              isLast={index === stops.length - 1}
              isPast={isRunning && index < nextIndex}
              isNext={isRunning && index === nextIndex}
              onSelect={onStationSelect}
            />
          ))}
        </ol>
      </Card>

      <LineAlerts alerts={trip.lineAlerts} />
    </Screen>
  );
}

interface StopRowProps {
  stop: TripStop;
  routeColor: string;
  isFirst: boolean;
  isLast: boolean;
  isPast: boolean;
  isNext: boolean;
  onSelect?: (stopId: string) => void;
}

function StopRow({ stop, routeColor, isFirst, isLast, isPast, isNext, onSelect }: StopRowProps) {
  const row = (
    <>
      <span
        className={`flex flex-col py-2.5 text-sm font-medium tabular-nums ${isPast ? 'text-muted-foreground' : ''}`}
      >
        {utils.formatTime(expected(stop.call))}
        {isShifted(stop.call) && (
          <span className="text-xs font-normal text-muted-foreground line-through">
            {utils.formatTime(stop.call.scheduled)}
          </span>
        )}
      </span>
      <div className="relative flex justify-center">
        <span
          className={`absolute w-0.5 ${isFirst ? 'top-1/2' : 'top-0'} ${isLast ? 'bottom-1/2' : 'bottom-0'}`}
          style={{ backgroundColor: isPast ? `#${routeColor}` : 'var(--border)' }}
        />
        <span className="relative mt-[15px] flex size-3 items-center justify-center">
          {isNext ? (
            <span
              className="size-3 rounded-full"
              style={{ backgroundColor: `#${routeColor}`, boxShadow: `0 0 0 4px #${routeColor}33` }}
            />
          ) : (
            <span
              className={`size-2.5 rounded-full border-2 bg-card ${isFirst || isLast ? 'size-3' : ''}`}
              style={{ borderColor: isPast ? `#${routeColor}` : 'var(--hairline-strong)' }}
            />
          )}
        </span>
      </div>
      <div className="flex min-w-0 flex-col justify-center gap-1 py-2.5">
        <span
          className={`truncate text-sm ${isNext || isFirst || isLast ? 'font-semibold' : ''} ${isPast ? 'text-muted-foreground' : ''}`}
        >
          {withoutLines(stop.stop.stop_name)}
        </span>
        {(isNext || stop.call.realtime?.status === 'skipped') && (
          <span className="flex">
            {stop.call.realtime ? (
              <StatusBadge realtime={stop.call.realtime} />
            ) : (
              <span className="text-xs text-muted-foreground">Next stop</span>
            )}
          </span>
        )}
      </div>
    </>
  );
  const grid = 'grid w-full grid-cols-[4.75rem_1rem_minmax(0,1fr)] gap-3';
  return (
    <li>
      {onSelect ? (
        <button
          type="button"
          onClick={() => onSelect(stop.stop.stop_id)}
          title={`${stop.stop.stop_name} departures`}
          className={`${grid} -mx-2 rounded-xl px-2 text-left transition-colors hover:bg-accent`}
        >
          {row}
        </button>
      ) : (
        <div className={grid}>{row}</div>
      )}
    </li>
  );
}

/** One figure in a tile, e.g. the next stop and how soon */
function Fact({ label, detail, children }: { label: string; detail: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-2xl bg-card p-4">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="truncate text-lg leading-tight font-semibold tracking-tight">{children}</dd>
      <dd className="truncate text-[13px] text-muted-foreground tabular-nums">{detail}</dd>
    </div>
  );
}

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-5" aria-label="Train">
      {children}
    </section>
  );
}
