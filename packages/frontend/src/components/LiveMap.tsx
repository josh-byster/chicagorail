/**
 * Metra on a real map of Chicagoland, with every train Metra is reporting, live.
 *
 * The map itself is `map/metraMap`; this keeps it saying what the page says,
 * and puts the tooltip and the follow button over it.
 */
import { useEffect, useRef, useState } from 'react';
import { LocateFixed } from 'lucide-react';
import { delayLabel } from '@/lib/liveTime';
import { useDark } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { findRun, runKey } from '@/lib/vehicles';
import type { MapTheme } from '@/map/layers';
import { createMetraMap, type Hover, type MetraMap } from '@/map/metraMap';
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

  // Frame what matters: the open train, the chosen stations, or the whole network beside the overlays
  const { left, top, bottom = 0 } = inset;
  const reporting = activeVehicle !== undefined;
  const framedTrain = useRef<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      const padding = { left: left + 32, top: top + 32, right: 56, bottom: bottom + 32 };
      const { activeVehicle: train, selected: stations } = latest.current;
      if (!activeRun || !train) {
        framedTrain.current = null;
        mapRef.current?.frameStations(stations, padding);
      } else if (framedTrain.current !== activeRun) {
        // Once per train, so it doesn't pull the camera back as the train moves
        framedTrain.current = activeRun;
        mapRef.current?.frameTrain(train, padding);
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [left, top, bottom, selectedKey, activeTrain, activeRun]);

  return (
    <div
      className={cn('relative', className)}
      // Keeps MapLibre's corner controls above the part of the map the hero hides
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
          className="absolute right-2.5 bottom-[calc(var(--map-hidden)+5.75rem)] z-10 flex size-[29px] items-center justify-center rounded-md bg-white text-zinc-700 shadow-[0_0_0_2px_rgba(0,0,0,0.1)] transition-colors hover:bg-zinc-100"
        >
          <LocateFixed className="size-4" />
        </button>
      )}
      {hover && (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-[calc(100%+14px)] rounded-md bg-map-ink px-2.5 py-1.5 text-map-ground shadow-sm"
          style={{ left: hover.x, top: hover.y }}
          role="status"
        >
          {'train' in hover ? <TrainTip train={hover.train} /> : <TipTitle>{hover.station}</TipTitle>}
        </div>
      )}
    </div>
  );
}

function TipTitle({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap">{children}</div>;
}

function TrainTip({ train }: { train: RunningTrain }) {
  const { next, route } = train;
  return (
    <>
      <TipTitle>
        <span className="size-2 rounded-full" style={{ background: `#${route.route_color}` }} />
        {train.train_number ?? route.route_id} to {train.headsign}
      </TipTitle>
      {next && (
        <div className="text-[11px] whitespace-nowrap opacity-70">
          Next {next.name}
          {next.realtime && ` · ${delayLabel(next.realtime)}`}
        </div>
      )}
    </>
  );
}
