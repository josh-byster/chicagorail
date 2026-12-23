/**
 * Metra and the L on a real map of Chicagoland, with every train they report, live.
 *
 * The map itself is `map/metraMap`; this keeps it saying what the page says,
 * and puts the tooltip and the follow button over it.
 */
import { useEffect, useRef, useState } from 'react';
import { LocateFixed } from 'lucide-react';
import { StatusText } from '@/components/Realtime';
import { inkOn } from '@/lib/color';
import { expected } from '@/lib/liveTime';
import { relativeDeparture } from '@/lib/time';
import { useDark } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { findRun, runKey } from '@/lib/vehicles';
import { createMetraMap, type Hover, type MetraMap } from '@/map/metraMap';
import type { MapTheme } from '@/map/palette';
import type { Route, RunningTrain } from '@/types/transit';

interface LiveMapProps {
  vehicles: ReadonlyArray<RunningTrain>;
  /** Stations to mark and frame, e.g. the planner's origin and destination */
  selected?: ReadonlyArray<string>;
  /** The open train: ringed in its line's colour, its line picked out, the camera on it */
  activeTrain?: string | null;
  /** Which day's run of it is open, so another day's isn't taken for it; null until that's known */
  activeDate?: string | null;
  /** The open train's line, known even when the train isn't reporting where it is */
  activeRoute?: Route | null;
  /** The open train's stops, those it has passed filled in */
  tripStops?: ReadonlyArray<{ id: string; passed: boolean }>;
  /** Screen space covered by things laid over the map, kept out of the framing */
  inset?: { left: number; top: number; bottom?: number };
  onSelectStation?: (stopId: string) => void;
  onSelectTrain?: (v: RunningTrain) => void;
  className?: string;
}

const NONE: never[] = [];

export default function LiveMap({
  vehicles,
  selected = NONE,
  activeTrain = null,
  activeDate = null,
  activeRoute = null,
  tripStops = NONE,
  inset = { left: 0, top: 0 },
  onSelectStation,
  onSelectTrain,
  className,
}: LiveMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MetraMap | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  /** Someone dragged the map away from the open train: offer to follow it again */
  const [detached, setDetached] = useState(false);
  const theme: MapTheme = useDark() ? 'dark' : 'light';

  const activeVehicle = findRun(vehicles, activeTrain, activeDate);
  const activeRun = activeVehicle ? runKey(activeVehicle) : null;
  const route = activeTrain ? (activeRoute ?? activeVehicle?.route) : undefined;
  const lineId = route?.route_id ?? null;
  const tripColor = route ? `#${route.route_color}` : '#71717A';

  // Latest props for the map's event handlers and the framing
  const latest = useRef({ onSelectStation, onSelectTrain, selected, tripStops, activeVehicle });
  useEffect(() => {
    latest.current = { onSelectStation, onSelectTrain, selected, tripStops, activeVehicle };
  });

  // Create the map once; the effects below keep it up to date
  const firstTheme = useRef(theme);
  useEffect(() => {
    const map = createMetraMap(box.current!, firstTheme.current, {
      onHover: setHover,
      onDetached: setDetached,
      onSelectStation: (id) => latest.current.onSelectStation?.(id),
      onSelectTrain: (train) => latest.current.onSelectTrain?.(train),
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => mapRef.current?.setTheme(theme), [theme]);

  useEffect(() => mapRef.current?.setTrains(vehicles, activeRun), [vehicles, activeRun]);

  // Lists are summarised by a key, so an equal one isn't a change
  const selectedKey = selected.join(',');
  useEffect(() => mapRef.current?.setPicked(latest.current.selected, lineId), [selectedKey, lineId]);

  const tripKey = tripStops.map((st) => `${st.id}${st.passed ? '+' : ''}`).join(',');
  useEffect(() => mapRef.current?.setTripStops(latest.current.tripStops, tripColor), [tripKey, tripColor]);

  // Frame what matters: the open train with the stops around it, the chosen stations, or the whole network
  const { left, top, bottom = 0 } = inset;
  const reporting = activeVehicle !== undefined;
  const hasStops = tripStops.length > 0;
  useEffect(() => {
    const timer = setTimeout(
      () => {
        const padding = { left: left + 44, top: top + 36, right: 72, bottom: bottom + 56 }; // clear of the map credits
        const { activeVehicle: train, selected: stations, tripStops: stops } = latest.current;
        if (train) {
          const next = stops.findIndex(({ passed }) => !passed);
          const around = next < 0 ? [] : stops.slice(Math.max(0, next - 1), next + 2).map(({ id }) => id);
          mapRef.current?.frame({ train, around }, padding);
        } else {
          // A train that isn't saying where it is still has a route to show
          mapRef.current?.frame({ stationIds: activeTrain && stops.length > 0 ? stops.map(({ id }) => id) : stations }, padding);
        }
      },
      // Its stops are usually a moment behind: one move to the right place beats two
      activeTrain && !hasStops ? 300 : 60
    );
    return () => clearTimeout(timer);
  }, [left, top, bottom, selectedKey, activeTrain, activeRun, hasStops]);

  return (
    <div
      className={cn('relative', className)}
      // Keeps MapLibre's corner controls above the part of the map the sheet hides
      style={{ ['--map-hidden' as string]: `${bottom}px` }}
      onPointerLeave={() => setHover(null)}
    >
      <div ref={box} className="size-full" role="region" aria-label="Map of Metra's lines and trains" />
      {reporting && detached && (
        <button
          type="button"
          onClick={() => mapRef.current?.followAgain()}
          aria-label="Follow train"
          title="Follow train"
          className="follow-train glass pressable absolute right-2.5 bottom-[calc(var(--map-hidden)+9.5rem)] z-10 flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <LocateFixed className="size-[18px]" />
        </button>
      )}
      {hover && (
        <div
          key={runKey(hover.train)}
          className={cn(
            'map-tip glass pointer-events-none absolute z-20 w-max max-w-64 -translate-x-1/2 rounded-xl px-3 py-2.5',
            // Over the train, or under it where there's no room above
            hover.y < top + 60 ? 'translate-y-5' : '-translate-y-[calc(100%+20px)]'
          )}
          // Clear of the panel and the edges, even at its widest
          style={{ left: `clamp(calc(${left}px + 8.5rem), ${hover.x}px, calc(100% - 8.5rem))`, top: hover.y }}
          role="status"
        >
          <TrainTip train={hover.train} />
        </div>
      )}
    </div>
  );
}

function TrainTip({ train }: { train: RunningTrain }) {
  const { next, route } = train;
  const running = next?.realtime ?? train.arrives.realtime;
  return (
    <>
      <p className="flex items-center gap-2 text-sm font-semibold tracking-tight">
        <span
          className="flex h-5 shrink-0 items-center rounded-md px-1.5 text-xs font-bold tabular-nums"
          style={{ background: `#${route.route_color}`, color: inkOn(route.route_color) }}
        >
          {train.train_number ?? route.route_short_name}
        </span>
        <span className="truncate">to {train.headsign}</span>
      </p>
      {next && (
        <p className="mt-1.5 flex items-baseline justify-between gap-4 text-xs text-muted-foreground">
          <span className="min-w-0 truncate">
            {next.name} {(next.live || next.realtime) && relativeDeparture(expected(next)).toLowerCase()}
          </span>
          {running && <StatusText realtime={running} className="shrink-0 text-xs" />}
        </p>
      )}
    </>
  );
}
