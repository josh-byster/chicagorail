import { Route as RouteIcon, Search } from 'lucide-react';
import { useNow } from '@/hooks/useNow';
import type { EntryPoint } from '@/lib/links';
import { delayLabel, expected, expectedMs } from '@/lib/liveTime';
import { formatTime, relativeDeparture } from '@/lib/time';
import { journeyFraction } from '@/lib/trainInfo';
import { numberOf } from '@/lib/vehicles';
import type { RunningTrain } from '@/types/transit';
import { RouteBadge } from './RouteBadge';
import { RunBar } from './RunBar';
import { Ticker } from './Ticker';
import { TrainRow } from './TripPlanner';
import { Running, SeeAll } from './UpNext';

/** More than a glance's worth is what "View all" is for */
const CARDS = 8;

interface SearchBarProps {
  onEnter: (entry: EntryPoint) => void;
  /** A way straight to planning, for when the planner itself is further down */
  planner: boolean;
}

/** Looks like the search it opens */
export function SearchBar({ onEnter, planner }: SearchBarProps) {
  return (
    <div className="flex gap-2">
      <button
        type="button"
        onClick={() => onEnter('station')}
        aria-label="Station lookup: find a station, or search by train or line"
        className="pressable flex h-13 min-w-0 flex-1 items-center gap-3 rounded-full bg-card pr-4 pl-4.5 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <Search className="size-5 shrink-0" />
        <span className="truncate text-base text-muted-foreground">Station, train or line</span>
      </button>
      {planner && (
        <button
          type="button"
          onClick={() => onEnter('trip')}
          aria-label="Plan a trip"
          title="Plan a trip"
          className="pressable flex size-13 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <RouteIcon className="size-5" />
        </button>
      )}
    </div>
  );
}

interface LiveNowProps {
  /** Trains in service, the ones to show first first */
  trains: RunningTrain[];
  /** This many as rows, where there's height for them and no swiping; without it, cards to swipe through */
  rows?: number;
  onEnter: (entry: EntryPoint) => void;
  onOpenTrain: (tripId: string, serviceDate: string) => void;
}

/** Trains running right now; nothing when none are */
export function LiveNow({ trains, rows, onEnter, onOpenTrain }: LiveNowProps) {
  if (trains.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={() => onEnter('live')}
        className="group flex min-h-9 items-center gap-2 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span aria-hidden="true" className="size-2 animate-livepulse rounded-full bg-success" />
        <span className="text-lg font-semibold tracking-tight">Live trains</span>
        <span className="text-sm font-medium text-muted-foreground tabular-nums">{trains.length}</span>
        <SeeAll>View all</SeeAll>
      </button>
      {rows === undefined ? (
        <ul className="no-scrollbar -mx-5 flex snap-x scroll-px-5 gap-2.5 overflow-x-auto px-5">
          {trains.slice(0, CARDS).map((train) => (
            <li key={`${train.trip_id}-${train.service_date}`} className="shrink-0 snap-start">
              <LiveCard train={train} onOpen={() => onOpenTrain(train.trip_id, train.service_date)} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {trains.slice(0, rows).map((train) => (
            <li key={`${train.trip_id}-${train.service_date}`}>
              <TrainRow v={train} active={false} onSelect={() => onOpenTrain(train.trip_id, train.service_date)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LiveCard({ train, onOpen }: { train: RunningTrain; onOpen: () => void }) {
  const now = useNow();
  const { next, route } = train;
  const status = next?.realtime ? delayLabel(next.realtime) : null;
  const wait = next ? relativeDeparture(expected(next), now) : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${route.route_short_name} ${numberOf(train)}, going to ${train.headsign}${status ? `, ${status}` : ''}`}
      className="pressable flex h-[136px] w-56 flex-col rounded-2xl bg-card p-4 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="flex w-full items-center gap-1.5">
        <RouteBadge route={route} />
        <span className="text-[13px] font-medium text-muted-foreground tabular-nums">{numberOf(train)}</span>
        <span className="ml-auto">{next && <Running call={next} />}</span>
      </span>
      <span className="mt-2.5 w-full truncate text-[17px] leading-tight font-semibold tracking-tight">{train.headsign}</span>
      <RunBar
        className="mt-3 w-full"
        fraction={journeyFraction(expectedMs(train.departs), expectedMs(train.arrives), now)}
        color={`#${route.route_color}`}
      />
      <span className="mt-auto flex w-full items-baseline justify-between gap-3 text-[13px] tabular-nums">
        <span className="truncate text-muted-foreground">{next && !next.isLast ? next.name : 'Arriving'}</span>
        <Ticker className="shrink-0 font-semibold">{wait ?? formatTime(expected(train.arrives))}</Ticker>
      </span>
    </button>
  );
}
