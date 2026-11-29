/**
 * One train, shown in place on the home page under the map.
 *
 * Every stop for one train. When Metra's realtime feed reports the train's
 * position, the panel shows where it actually is and how late it is running;
 * without the feed it falls back to the schedule and says so.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import * as utils from '@/lib/time';
import type { TripStop } from '@/types/transit';
import { RouteBadge } from '@/components/RouteBadge';
import { useTripDetails } from '@/hooks/useTripDetails';
import { useSEO } from '@/hooks/useSEO';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { StatusBadge } from '@/components/Realtime';
import { effectiveTime, formatDuration, trainNumber } from '@/lib/trainInfo';
import { APP_CONFIG } from '@/config';
import { format, isSameDay, parse, isValid } from 'date-fns';

interface TrainViewProps {
  tripId: string;
  /** Which day's run of this train; after midnight it is the previous calendar day */
  serviceDate?: string;
  /** The planner's date (yyyy-MM-dd), for "Today" vs a dated badge */
  dateParam?: string;
  /** Shows a close button; leave out when something around it already offers a way back */
  onClose?: () => void;
  /** Tapping a stop opens that station's board */
  onStationSelect?: (stopId: string) => void;
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label="Close train"
      className="flex size-8 items-center justify-center self-end rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
    >
      <X className="size-4" />
    </button>
  );
}

export function TrainView({ tripId, serviceDate, dateParam, onClose, onStationSelect }: TrainViewProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const { data: trip, isLoading, error } = useTripDetails(tripId, serviceDate);

  // Open a running train at where it is now, when the list scrolls beside the map
  const nextRow = useRef<HTMLLIElement>(null);
  const loaded = !!trip;
  useEffect(() => {
    if (!loaded || !window.matchMedia('(min-width: 1024px)').matches) return;
    nextRow.current?.scrollIntoView({ block: 'center' });
  }, [loaded, tripId]);

  // The train's own day, not whatever date the search pane is on
  const day = serviceDate ?? dateParam;
  const scheduleDate = useMemo(() => {
    if (!day) return new Date();
    const parsed = parse(day, APP_CONFIG.dateFormats.url, new Date());
    return isValid(parsed) ? parsed : new Date();
  }, [day]);

  const isToday = isSameDay(scheduleDate, new Date());
  const number = trainNumber(tripId);

  useSEO(
    useMemo(
      () =>
        trip
          ? {
              title: `${trip.route.route_short_name} train${number ? ` #${number}` : ''} to ${trip.trip_headsign} - Metra Schedule`,
              description: `Every scheduled stop for Metra ${trip.route.route_long_name} train${number ? ` #${number}` : ''} to ${trip.trip_headsign}.`,
            }
          : {},
      [trip, number]
    )
  );

  if (isLoading) {
    return (
      <Screen>
        {onClose && <CloseButton onClose={onClose} />}
        <div className="flex flex-col gap-3" role="status" aria-label="Loading train">
          <div className="h-6 w-40 animate-pulse rounded bg-muted" />
          <div className="h-8 w-72 animate-pulse rounded bg-muted" />
          <div className="mt-3 h-80 animate-pulse rounded-xl border bg-muted/50" />
        </div>
      </Screen>
    );
  }

  if (error || !trip) {
    return (
      <Screen>
        {onClose && <CloseButton onClose={onClose} />}
        <Card className="border-destructive/40 p-4 text-sm text-destructive" role="alert">
          {error || 'That train is not in the current schedule.'}
        </Card>
      </Screen>
    );
  }

  const stops = trip.stops;
  const origin = stops[0];
  const terminus = stops[stops.length - 1];
  const startMs = origin ? new Date(origin.departure_time).getTime() : 0;
  const endMs = terminus ? new Date(terminus.arrival_time).getTime() : 0;
  const rideMinutes = Math.round((endMs - startMs) / 60000);

  // The train reported its own position, so trust that over the clock
  const vehicle = trip.vehicle;
  const reportedIndex = vehicle?.current_stop_sequence
    ? stops.findIndex((stop) => stop.stop_sequence === vehicle.current_stop_sequence)
    : -1;
  const isLive = reportedIndex >= 0;

  // Otherwise fall back to where the schedule says it should be
  const scheduledIndex = stops.findIndex(
    (stop) => new Date(effectiveTime(stop.arrival_time, stop.realtime)).getTime() >= now
  );
  const nextIndex = isLive ? reportedIndex : scheduledIndex;
  // Stop times are exact instants, so this holds past midnight too
  const isRunning = isLive || (now >= startMs && now <= endMs && nextIndex !== -1);

  const nextStop = nextIndex >= 0 ? stops[nextIndex] : undefined;

  return (
    <Screen>
      {onClose && <CloseButton onClose={onClose} />}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <RouteBadge route={trip.route} />
          <span className="text-sm text-muted-foreground tabular-nums">
            {number ? `Train ${number}` : trip.route.route_long_name}
          </span>
          <span className="ml-auto flex items-center gap-1.5">
            {trip.canceled ? (
              <Badge variant="destructive">Canceled</Badge>
            ) : nextStop?.realtime ? (
              <StatusBadge realtime={nextStop.realtime} />
            ) : (
              <Badge variant="outline">
                {isToday ? 'Today' : format(scheduleDate, APP_CONFIG.dateFormats.display)}
              </Badge>
            )}
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {origin?.stop.stop_name} &rarr; {trip.trip_headsign}
          </h1>
          <p className="text-sm text-muted-foreground tabular-nums">
            Departs {utils.formatTime(origin.departure_time)} &middot; {stops.length} stops &middot;{' '}
            {formatDuration(rideMinutes)}
          </p>
        </div>
      </div>

      {trip.canceled && (
        <Card
          role="alert"
          className="border-destructive/40 bg-destructive/5 px-4 py-3 text-sm font-medium text-destructive sm:px-5"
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
              ref={isRunning && index === nextIndex ? nextRow : undefined}
              onSelect={onStationSelect}
            />
          ))}
        </ol>
      </Card>
    </Screen>
  );
}

interface StopRowProps {
  ref?: React.Ref<HTMLLIElement>;
  stop: TripStop;
  routeColor: string;
  isFirst: boolean;
  isLast: boolean;
  isPast: boolean;
  isNext: boolean;
  onSelect?: (stopId: string) => void;
}

function StopRow({ ref, stop, routeColor, isFirst, isLast, isPast, isNext, onSelect }: StopRowProps) {
  const changed = stop.realtime && stop.realtime.status !== 'on_time';
  const row = (
    <>
      <span
        className={`flex flex-col py-2.5 text-sm font-medium tabular-nums ${isPast ? 'text-muted-foreground' : ''}`}
      >
        {utils.formatTime(effectiveTime(stop.arrival_time, stop.realtime))}
        {changed && (
          <span className="text-xs font-normal text-muted-foreground line-through">
            {utils.formatTime(stop.arrival_time)}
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
          {stop.stop.stop_name}
        </span>
        {(isNext || stop.realtime?.status === 'skipped') && (
          <span className="flex">
            {stop.realtime ? (
              <StatusBadge realtime={stop.realtime} />
            ) : (
              <span className="text-xs text-muted-foreground">Next stop, on schedule</span>
            )}
          </span>
        )}
      </div>
    </>
  );
  const grid = 'grid w-full grid-cols-[4.75rem_1rem_minmax(0,1fr)] gap-3';
  return (
    <li ref={ref} className="scroll-my-24">
      {onSelect ? (
        <button
          type="button"
          onClick={() => onSelect(stop.stop.stop_id)}
          title={`${stop.stop.stop_name} departures`}
          className={`${grid} -mx-2 rounded-lg px-2 text-left transition-colors hover:bg-accent`}
        >
          {row}
        </button>
      ) : (
        <div className={grid}>{row}</div>
      )}
    </li>
  );
}

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <section className="animate-results flex flex-col gap-5" aria-label="Train">
      {children}
    </section>
  );
}
