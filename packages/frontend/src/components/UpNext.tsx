/** The rider's own trips and stations, each with its next train */

import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useNow } from '@/hooks/useNow';
import { useStationBoard } from '@/hooks/useStationBoard';
import { useDirectTrips } from '@/hooks/useTrips';
import type { SavedTrip } from '@/hooks/useSavedTrips';
import { homePath } from '@/lib/links';
import { nextTrip } from '@/lib/liveTime';
import { chicagoToday } from '@/lib/time';
import { calledOff, nextDeparture, offLabel, waitFor } from '@/lib/upNext';
import type { LiveCall, Route, Stop } from '@/types/transit';
import { StatusText } from './Realtime';
import { LineBar } from './RouteBadge';
import { StationRing } from './StationRing';
import { Ticker } from './Ticker';

interface UpNextProps {
  trips: readonly SavedTrip[];
  stops: readonly Stop[];
  /** Rows to show, trips first; the Saved page has the rest */
  limit: number;
}

export function UpNext({ trips, stops, limit }: UpNextProps) {
  if (trips.length + stops.length === 0) return null;
  return (
    <section className="flex flex-col gap-1">
      <Link
        to="/saved"
        className="group flex min-h-9 items-center gap-2 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <h2 className="text-lg font-semibold tracking-tight">Your trains</h2>
        <SeeAll>See all</SeeAll>
      </Link>
      <ul className="-mx-2 flex flex-col">
        {trips.slice(0, limit).map((trip) => (
          <li key={`${trip.origin.stop_id}-${trip.destination.stop_id}`}>
            <TripNext trip={trip} />
          </li>
        ))}
        {stops.slice(0, Math.max(0, limit - trips.length)).map((stop) => (
          <li key={stop.stop_id}>
            <StationNext stop={stop} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** At the end of a section's heading, which is itself the link */
export function SeeAll({ children }: { children: string }) {
  return (
    <span aria-hidden="true" className="ml-auto flex items-center gap-0.5 text-sm font-medium text-muted-foreground">
      {children}
      <ChevronRight className="size-4 transition-[translate] duration-(--t-quick) group-hover:translate-x-0.5 motion-reduce:transition-none" />
    </span>
  );
}

function TripNext({ trip }: { trip: SavedTrip }) {
  const now = useNow();
  const { origin, destination } = trip;
  const { trips, error } = useDirectTrips(origin.stop_id, destination.stop_id, chicagoToday());
  const next = trips && nextTrip(trips, now);
  const [off] = trips ? calledOff(trips, next, now) : [];
  return (
    <NextRow
      href={homePath({ from: origin.stop_id, to: destination.stop_id })}
      mark={<Mark route={next?.route} stopId={destination.stop_id} />}
      title={destination.stop_name}
      detail={`from ${origin.stop_name}`}
      call={next?.departure}
      note={off && offLabel(off)}
      instead={error && !trips ? 'Couldn’t check' : trips ? 'No more today' : ''}
      now={now}
    />
  );
}

export function StationNext({ stop }: { stop: Stop }) {
  const now = useNow();
  const { rows, isLoading, isError } = useStationBoard(stop.stop_id, { date: chicagoToday() });
  const next = nextDeparture(rows, now);
  return (
    <NextRow
      href={homePath({ from: stop.stop_id })}
      mark={<Mark stopId={stop.stop_id} />}
      title={stop.stop_name}
      detail={next ? `${next.route.route_short_name} to ${next.place}` : ' '}
      call={next?.call}
      instead={isLoading ? '' : isError && rows.length === 0 ? 'Couldn’t check' : 'No more today'}
      now={now}
    />
  );
}

/** The next train's line, or the station's own mark */
function Mark({ route, stopId }: { route?: Route; stopId: string }) {
  if (route) return <span className="flex w-9 shrink-0 justify-center"><LineBar route={route} className="h-9" /></span>;
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-card">
      <StationRing stopId={stopId} />
    </span>
  );
}

interface NextRowProps {
  href: string;
  mark: React.ReactNode;
  title: string;
  detail: string;
  call: LiveCall | undefined;
  /** News about an earlier train, before how this one is running */
  note?: string;
  /** What to say when there's no train */
  instead: string;
  now: number;
}

function NextRow({ href, mark, title, detail, call, note, instead, now }: NextRowProps) {
  const wait = call && waitFor(call, now);
  return (
    <Link
      to={href}
      className="pressable flex h-[60px] items-center gap-3 rounded-2xl px-2 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {mark}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] leading-tight font-semibold">{title}</span>
        <span className="truncate text-[13px] leading-tight text-muted-foreground">{detail}</span>
      </span>
      {call && wait ? (
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="text-lg leading-tight font-semibold tracking-tight tabular-nums">
            {wait.isWait && wait.text !== 'Now' && <span className="sr-only">in </span>}
            <Ticker>{wait.text}</Ticker>
          </span>
          {note ? <span className="text-[13px] leading-tight font-medium text-destructive">{note}</span> : <Running call={call} />}
        </span>
      ) : (
        <span className="shrink-0 text-[13px] text-muted-foreground">{instead}</span>
      )}
    </Link>
  );
}

/** How a train is running: Metra's word, that an L train is really on its way, or only the timetable */
export function Running({ call }: { call: LiveCall }) {
  if (call.realtime) return <StatusText realtime={call.realtime} className="leading-tight" />;
  return (
    <span className="flex items-center gap-1.5 text-[13px] leading-tight text-muted-foreground">
      {call.live && <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />}
      {call.live ? 'Live' : 'Scheduled'}
    </span>
  );
}
