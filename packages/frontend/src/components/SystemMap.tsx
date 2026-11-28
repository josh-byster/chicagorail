/**
 * Metra as a flat schematic map in the spirit of Mini Metro, with every train
 * Metra is reporting, live.
 *
 * No labels: hover a line to pick it out, hover a station or train for its
 * name. Click a station to plan from it, or a train to open it below. Trains
 * glide to each new position as the feed refreshes.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { network, placeOnMap, TERMINALS, type LinePath } from '@/map/network';
import type { Vehicle } from '@/hooks/useVehicles';
import { cn } from '@/lib/utils';

/** The part of the layout that has anything on it */
const VIEW = { x: 40, y: 18, w: 1110, h: 756 };
const LINE = 9;

interface SystemMapProps {
  vehicles: ReadonlyArray<Vehicle>;
  /** Stations to mark, e.g. the planner's origin and destination */
  selected?: ReadonlyArray<string>;
  /** A line to pick out, e.g. from the legend */
  focusLine?: string | null;
  /** The open train, drawn larger */
  activeTrain?: string | null;
  onSelectStation?: (stopId: string) => void;
  onSelectTrain?: (v: Vehicle) => void;
  className?: string;
}

interface Tip {
  x: number;
  y: number;
  title: string;
  detail?: string;
  color?: string;
}

const linesAt = (stopId: string) =>
  network.lines.filter((l) => l.paths.some((p) => p.stops.some(([id]) => id === stopId))).map((l) => l.id);

const statusText = (v: Vehicle) => {
  const { state, delay_seconds } = v.realtime;
  if (state === 'late' && delay_seconds !== null) return `${Math.max(1, Math.round(delay_seconds / 60))} min late`;
  if (state === 'early' && delay_seconds !== null) return `${Math.max(1, Math.round(-delay_seconds / 60))} min early`;
  if (state === 'on_time') return 'On time';
  return undefined;
};

/** Mini Metro's end of line: the line runs on past the terminus to a short crossbar */
const endCap = (path: LinePath) => {
  const [a, b] = [path.points[path.points.length - 2], path.points[path.points.length - 1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const tip = [b[0] + ux * 20, b[1] + uy * 20];
  const half = 12;
  return {
    stem: `M${b[0]},${b[1]} L${tip[0]},${tip[1]}`,
    bar: `M${tip[0] - uy * half},${tip[1] + ux * half} L${tip[0] + uy * half},${tip[1] - ux * half}`,
  };
};

const pointsAttr = (path: LinePath) => path.points.map((p) => p.join(',')).join(' ');

export function SystemMap({
  vehicles,
  selected = [],
  focusLine = null,
  activeTrain = null,
  onSelectStation,
  onSelectTrain,
  className,
}: SystemMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  const [tip, setTip] = useState<Tip | null>(null);
  const [hoverLine, setHoverLine] = useState<string | null>(null);
  const [hoverStation, setHoverStation] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** Trains and stations stay a usable size when the map is drawn small */
  const scale = Math.min(2.2, Math.max(1, 720 / width));

  const selectedLines = useMemo(() => {
    if (selected.length === 0) return null;
    const sets = selected.map((id) => new Set(linesAt(id)));
    const shared = [...sets[0]].filter((id) => sets.every((s) => s.has(id)));
    return new Set(shared.length > 0 ? shared : sets.flatMap((s) => [...s]));
  }, [selected]);

  const trains = useMemo(
    () =>
      vehicles.flatMap((v) => {
        const at = placeOnMap(v.route.route_id, v.position.lat, v.position.lon);
        if (!at) return [];
        // The train is symmetric, so keep its angle in (-90, 90] rather than spinning it round
        const angle = at.angle > 90 ? at.angle - 180 : at.angle <= -90 ? at.angle + 180 : at.angle;
        return [{ v, ...at, angle }];
      }),
    [vehicles]
  );

  const activeRoute = activeTrain ? trains.find((t) => t.v.trip.trip_id === activeTrain)?.v.route.route_id : undefined;
  const lit = hoverLine ?? focusLine ?? activeRoute ?? null;
  const dim = (routeId: string) => (lit ? lit !== routeId : selectedLines ? !selectedLines.has(routeId) : false);

  const termini = useMemo(
    () =>
      network.lines.flatMap((line) =>
        line.paths.flatMap((path, i) => {
          const end = path.stops[path.stops.length - 1];
          // A branch that rejoins its line (Rock Island's main line) has no end of its own
          if (i > 0 && line.paths[0].stops.some(([id]) => id === end[0])) return [];
          return [{ line, path, end, cap: endCap(path) }];
        })
      ),
    []
  );

  const marks = useMemo(
    () =>
      selected.flatMap((id) => {
        if (TERMINALS.has(id)) return [];
        const seen = new Set<string>();
        return network.lines.flatMap((line) =>
          line.paths.flatMap((path) =>
            path.stops.flatMap(([sid, x, y]) => {
              const key = `${x},${y}`;
              if (sid !== id || seen.has(key)) return [];
              seen.add(key);
              return [{ id, x, y }];
            })
          )
        );
      }),
    [selected]
  );

  const toScreen = (x: number, y: number) => ({
    left: `${((x - VIEW.x) / VIEW.w) * 100}%`,
    top: `${((y - VIEW.y) / VIEW.h) * 100}%`,
  });

  const { hub } = network;
  const fade = 'transition-opacity duration-300';

  return (
    <div
      ref={box}
      className={cn('relative select-none', className)}
      onPointerLeave={() => {
        setTip(null);
        setHoverStation(null);
        setHoverLine(null);
      }}
    >
      <svg
        viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`}
        className="block h-auto w-full overflow-visible"
        role="img"
        aria-label={`Map of Metra's ${network.lines.length} lines with ${trains.length} trains running`}
      >
        <polygon points={network.lake.map((p) => p.join(',')).join(' ')} className="fill-map-water" />

        {/* Lines, each drawn as one flat shape so a dimmed line fades evenly */}
        {network.lines.map((line) => (
          <g
            key={line.id}
            className={fade}
            opacity={dim(line.id) ? 0.2 : 1}
            fill="none"
            stroke={line.color}
            strokeWidth={LINE}
            strokeLinejoin="round"
          >
            {line.paths.map((path, i) => (
              <polyline key={i} points={pointsAttr(path)} strokeLinecap="round" />
            ))}
            {termini
              .filter((t) => t.line.id === line.id)
              .map(({ cap }, i) => (
                <g key={i} strokeLinecap="butt">
                  <path d={cap.stem} />
                  <path d={cap.bar} />
                </g>
              ))}
          </g>
        ))}

        {/* Line ends */}
        {termini.map(({ line, end }) => (
          <circle
            key={`end-${line.id}-${end[0]}`}
            cx={end[1]}
            cy={end[2]}
            r={7.5}
            strokeWidth={3.4}
            className={cn('fill-map-station stroke-map-ink', fade)}
            opacity={dim(line.id) ? 0.35 : 1}
          />
        ))}

        <rect
          x={hub.x}
          y={hub.y}
          width={hub.w}
          height={hub.h}
          rx={hub.r}
          strokeWidth={4}
          className="fill-map-station stroke-map-ink"
          onPointerEnter={() =>
            setTip({ x: hub.x + hub.w / 2, y: hub.y, title: 'Downtown', detail: 'Ogilvie · Union · LaSalle · Millennium' })
          }
          onPointerLeave={() => setTip(null)}
        />

        {/* Marked and hovered stations */}
        {[...marks, ...(hoverStation ? [{ id: 'hover', ...hoverStation }] : [])].map(({ id, x, y }) => (
          <circle
            key={`mark-${id}-${x}-${y}`}
            cx={x}
            cy={y}
            r={6.5 * Math.min(scale, 1.6)}
            strokeWidth={3.2}
            className="pointer-events-none fill-map-station stroke-map-ink"
          />
        ))}

        {/* Trains */}
        {trains.map(({ v, x, y, angle }) => {
          const active = v.trip.trip_id === activeTrain;
          const color = `#${v.route.color ?? '71717A'}`;
          return (
            <g
              key={`${v.trip.trip_id}-${v.service_date}`}
              className="cursor-pointer transition-[transform,opacity] duration-[1400ms] ease-in-out motion-reduce:transition-none"
              style={{ transform: `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${scale * (active ? 1.35 : 1)})` }}
              opacity={dim(v.route.route_id) && !active ? 0.2 : 1}
              onPointerEnter={() =>
                setTip({
                  x,
                  y,
                  title: [v.trip.short_name, v.trip.headsign ?? v.trip.destination.name].filter(Boolean).join(' · '),
                  detail: [v.stop ? `Next: ${v.stop.name}` : null, statusText(v)].filter(Boolean).join(' · ') || undefined,
                  color: `#${v.route.color ?? '71717A'}`,
                })
              }
              onPointerLeave={() => setTip(null)}
              onClick={() => onSelectTrain?.(v)}
            >
              <rect x={-16} y={-11} width={32} height={22} fill="transparent" />
              {active && <rect x={-15.5} y={-9.5} width={31} height={19} rx={3} className="fill-map-ink" />}
              <rect x={-13} y={-7} width={13} height={14} rx={1.5} fill={color} strokeWidth={1.5} className="stroke-map-ground" />
              <rect x={0} y={-7} width={13} height={14} rx={1.5} fill={color} strokeWidth={1.5} className="stroke-map-ground" />
            </g>
          );
        })}

        {/* Hover and click targets: lines, then stations on top */}
        <g fill="none" stroke="transparent" strokeWidth={18} strokeLinecap="round" strokeLinejoin="round">
          {network.lines.map((line) =>
            line.paths.map((path, i) => (
              <polyline
                key={`hit-${line.id}-${i}`}
                points={pointsAttr(path)}
                onPointerEnter={() => setHoverLine(line.id)}
                onPointerLeave={() => setHoverLine(null)}
              />
            ))
          )}
        </g>
        {onSelectStation &&
          network.lines.map((line) =>
            line.paths.map((path) =>
              path.stops.map(([id, x, y]) =>
                TERMINALS.has(id) ? null : (
                  <circle
                    key={`hit-${line.id}-${id}-${x}`}
                    cx={x}
                    cy={y}
                    r={5 * scale}
                    fill="transparent"
                    className="cursor-pointer"
                    onPointerEnter={() => {
                      setHoverLine(line.id);
                      setHoverStation({ x, y });
                      setTip({ x, y, title: network.stations[id]?.name ?? id, color: line.color });
                    }}
                    onPointerLeave={() => {
                      setHoverStation(null);
                      setTip(null);
                    }}
                    onClick={() => onSelectStation(id)}
                  />
                )
              )
            )
          )}
      </svg>

      {tip && (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-[calc(100%+14px)] rounded-md bg-map-ink px-2.5 py-1.5 text-map-ground"
          style={toScreen(tip.x, tip.y)}
          role="status"
        >
          <div className="flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold">
            {tip.color && <span className="h-2.5 w-1 rounded-full" style={{ background: tip.color }} />}
            {tip.title}
          </div>
          {tip.detail && <div className="whitespace-nowrap text-[11px] opacity-70">{tip.detail}</div>}
        </div>
      )}
    </div>
  );
}
