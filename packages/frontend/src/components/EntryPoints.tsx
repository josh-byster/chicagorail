/**
 * The start page's ways in: one tile for each thing you might have come to do.
 * The same ones as the iOS app's home screen, in the same colours.
 */

import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, TrainFront, type LucideIcon } from 'lucide-react';
import type { EntryPoint } from '@/lib/links';
import { cn } from '@/lib/utils';

interface EntryPointsProps {
  /** Trains in service; with none there's nothing live to look at */
  running: number;
  onEnter: (entry: EntryPoint) => void;
}

const tile =
  'flex items-center rounded-2xl border bg-background shadow-xs transition-[background-color,scale] outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.98] motion-reduce:active:scale-100 dark:bg-input/30';

export function EntryPoints({ running, onEnter }: EntryPointsProps) {
  return (
    <nav aria-label="Start" className="flex flex-col gap-2.5">
      <button type="button" onClick={() => onEnter('trip')} className={cn(tile, 'gap-3.5 p-3 text-left')}>
        <Disc icon={ArrowLeftRight} className="bg-violet-600" />
        <span className="font-semibold">Plan a trip</span>
      </button>
      <div className="grid auto-cols-fr grid-flow-col gap-2.5">
        <Tile icon={ArrowUpRight} color="bg-blue-600" label="Departures" onClick={() => onEnter('departures')} />
        <Tile icon={ArrowDownLeft} color="bg-emerald-600" label="Arrivals" onClick={() => onEnter('arrivals')} />
        {running > 0 && (
          <Tile
            icon={TrainFront}
            color="bg-metra-orange"
            label="Live trains"
            count={running}
            onClick={() => onEnter('live')}
          />
        )}
      </div>
    </nav>
  );
}

function Tile({
  icon,
  color,
  label,
  count,
  onClick,
}: {
  icon: LucideIcon;
  color: string;
  label: string;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={count === undefined ? label : `${label} ${count}`}
      className={cn(tile, 'relative flex-col gap-2 px-1 py-3')}
    >
      <Disc icon={icon} className={color} />
      <span className="text-sm font-semibold whitespace-nowrap">{label}</span>
      {count !== undefined && (
        <span className="absolute top-2.5 right-3 text-sm font-semibold text-muted-foreground tabular-nums">{count}</span>
      )}
    </button>
  );
}

function Disc({ icon: Icon, className }: { icon: LucideIcon; className: string }) {
  return (
    <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full text-white', className)}>
      <Icon className="size-5" />
    </span>
  );
}
