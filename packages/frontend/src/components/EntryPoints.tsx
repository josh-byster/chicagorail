import { ChevronRight, Search } from 'lucide-react';
import type { EntryPoint } from '@/lib/links';
import { delayLabel, expected } from '@/lib/liveTime';
import { formatTime, relativeDeparture } from '@/lib/time';
import { cn } from '@/lib/utils';
import { numberOf } from '@/lib/vehicles';
import type { RunningTrain } from '@/types/transit';
import { RouteBadge } from './RouteBadge';

/** More than a glance's worth is what "View all" is for */
const CARDS = 8;

/** Find a station, as prominent as Plan a trip below it; opens the search */
export function LookupButton({ onEnter }: { onEnter: (entry: EntryPoint) => void }) {
  return (
    <button
      type="button"
      onClick={() => onEnter('station')}
      aria-label="Station lookup: find a station, or search by train or line"
      className="flex w-full items-center gap-4 rounded-2xl bg-card p-4 text-left sm:pl-5 transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[22px] leading-tight font-semibold tracking-tight">Find a station</span>
        <span className="truncate text-sm text-muted-foreground">Or search by train or line</span>
      </span>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <Search className="size-[18px]" />
      </span>
    </button>
  );
}

interface LiveNowProps {
  /** Trains in service, the ones to show first first */
  trains: RunningTrain[];
  onEnter: (entry: EntryPoint) => void;
  onOpenTrain: (tripId: string, serviceDate: string) => void;
}

/** Trains running right now, as a row of cards to swipe through; nothing when none are */
export function LiveNow({ trains, onEnter, onOpenTrain }: LiveNowProps) {
  if (trains.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => onEnter('live')}
        className="group flex items-baseline gap-2 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="text-xl font-semibold tracking-tight">Live trains</span>
        <span className="text-sm font-medium text-muted-foreground tabular-nums">{trains.length}</span>
        <span aria-hidden="true" className="ml-auto flex items-center gap-0.5 text-sm font-semibold">
          View all
          <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </span>
      </button>
      <ul className="no-scrollbar -mx-5 flex snap-x scroll-px-5 gap-3 overflow-x-auto px-5 py-0.5">
        {trains.slice(0, CARDS).map((train) => (
          <li key={`${train.trip_id}-${train.service_date}`} className="shrink-0 snap-start">
            <LiveCard train={train} onOpen={() => onOpenTrain(train.trip_id, train.service_date)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function LiveCard({ train, onOpen }: { train: RunningTrain; onOpen: () => void }) {
  const { next, route } = train;
  const status = next?.realtime ? delayLabel(next.realtime) : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${route.route_short_name} ${numberOf(train)}, going to ${train.headsign}${status ? `, ${status}` : ''}`}
      className="flex h-44 w-52 flex-col overflow-hidden rounded-2xl bg-card p-4 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="flex items-center gap-2">
        <RouteBadge route={route} />
        {status && (
          <span
            className={cn(
              'truncate text-xs font-semibold',
              next?.realtime?.status === 'late' ? 'text-warning' : 'text-foreground/80'
            )}
          >
            {status}
          </span>
        )}
      </span>
      <span className="mt-2 text-[34px] leading-none font-semibold tracking-tight tabular-nums">
        {numberOf(train)}
      </span>
      <span className="mt-1.5 truncate text-sm font-medium text-foreground/80">{train.headsign}</span>
      <span className="mt-auto truncate text-[15px] font-semibold tabular-nums">
        {next && !next.isLast ? next.name : formatTime(expected(train.arrives))}
      </span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {next ? `${next.isLast ? 'Arriving' : 'Next stop'} ${relativeDeparture(expected(next)).toLowerCase()}` : 'Arrives'}
      </span>
    </button>
  );
}
