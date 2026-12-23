import { ChevronRight, Route as RouteIcon, Search } from 'lucide-react';
import type { EntryPoint } from '@/lib/links';
import type { RunningTrain } from '@/types/transit';
import { TrainRow } from './TripPlanner';

/** Looks like the search it opens */
export function SearchBar({ onEnter }: { onEnter: (entry: EntryPoint) => void }) {
  return (
    <button
      type="button"
      onClick={() => onEnter('station')}
      aria-label="Station lookup: find a station, or search by train or line"
      className="pressable flex h-13 w-full items-center gap-3 rounded-full bg-card pr-4 pl-4.5 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <Search className="size-5 shrink-0" />
      <span className="truncate text-base text-muted-foreground">Station, train or line</span>
    </button>
  );
}

const row =
  'pressable group -mx-2 flex min-h-14 items-center gap-3.5 rounded-2xl px-2 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50';

/** The other ways in on a phone, a line each: the map above already shows the trains, and a form can wait until it's asked for */
export function WaysIn({ live, onEnter }: { live: number; onEnter: (entry: EntryPoint) => void }) {
  return (
    <>
      <h2 className="flex flex-col">
        <button type="button" onClick={() => onEnter('trip')} className={row}>
          <RouteIcon className="size-5 shrink-0" />
          <span className="text-base font-medium">Plan a trip</span>
          <ChevronRight className="ml-auto size-4 shrink-0 text-muted-foreground" />
        </button>
      </h2>
      {live > 0 && (
        <button type="button" onClick={() => onEnter('live')} className={row}>
          <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center">
            <span className="size-2.5 animate-livepulse rounded-full bg-success" />
          </span>
          <span className="text-base font-medium">Live trains</span>
          <span className="ml-auto text-sm text-muted-foreground tabular-nums">{live}</span>
          <ChevronRight className="-ml-1.5 size-4 shrink-0 text-muted-foreground" />
        </button>
      )}
    </>
  );
}

interface LiveNowProps {
  /** Trains in service, the ones to show first first */
  trains: RunningTrain[];
  rows: number;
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
        <span aria-hidden="true" className="ml-auto flex items-center gap-0.5 text-sm font-medium text-muted-foreground">
          View all
          <ChevronRight className="size-4 transition-[translate] duration-(--t-quick) group-hover:translate-x-0.5 motion-reduce:transition-none" />
        </span>
      </button>
      <ul className="-mx-2 flex flex-col">
        {trains.slice(0, rows).map((train) => (
          <li key={`${train.trip_id}-${train.service_date}`}>
            <TrainRow v={train} active={false} onSelect={() => onOpenTrain(train.trip_id, train.service_date)} />
          </li>
        ))}
      </ul>
    </div>
  );
}
