/**
 * Metra as a schematic map with every train Metra is reporting, live.
 *
 * Hover a line to pick it out; hover a station or train for its name; click a
 * station to plan from it, or a train to follow it. Trains glide to each new
 * position as the feed refreshes.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { network, placeOnMap, pointAt, TERMINALS, type LinePath } from '@/map/network';
import type { Vehicle } from '@/hooks/useVehicles';
import { cn } from '@/lib/utils';

/** The part of the layout that has anything on it */
const VIEW = { x: 0, y: 4, w: 1180, h: 780 };

interface SystemMapProps {
  vehicles: ReadonlyArray<Vehicle>;
  /** Stations to mark, e.g. the planner's origin and destination */
  selected?: ReadonlyArray<string>;
  /** A line to pick out, e.g. from the legend */
  focusLine?: string | null;
  onFocusLine?: (routeId: string | null) => void;
  onSelectStation?: (stopId: string) => void;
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
  if (state === 'late' && delay_seconds !== null) return `${Math.round(delay_seconds / 60)} min late`;
  if (state === 'early' && delay_seconds !== null) return `${Math.round(-delay_seconds / 60)} min early`;
  if (state === 'on_time') return 'On time';
  return undefined;
};

/** Where to put a terminus label so it reads outward from the line's end */
const labelFor = (path: LinePath) => {
  const end = path.stops[path.stops.length - 1];
  const { angle } = pointAt(path, end[3] - 0.5);
  const heading = ((Math.round(angle / 45) * 45) % 360 + 360) % 360;
  if (heading === 180) return { x: end[1] - 11, y: end[2] + 4, anchor: 'end' as const };
  if (heading === 270) return { x: end[1], y: end[2] - 12, anchor: 'middle' as const };
  if (heading === 90 || heading === 45 || heading === 135) return { x: end[1], y: end[2] + 21, anchor: 'middle' as const };
  return { x: end[1] + 11, y: end[2] + 4, anchor: 'start' as const };
};

export function SystemMap({ vehicles, selected = [], focusLine = null, onFocusLine, onSelectStation, className }: SystemMapProps) {
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  const [tip, setTip] = useState<Tip | null>(null);
  const [hoverLine, setHoverLine] = useState<string | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** Trains and stations stay a usable size when the map is drawn small */
  const scale = Math.min(2.4, Math.max(1, 760 / width));

  const selectedLines = useMemo(() => {
    if (selected.length === 0) return null;
    const sets = selected.map((id) => new Set(linesAt(id)));
    const shared = [...sets[0]].filter((id) => sets.every((s) => s.has(id)));
    return new Set(shared.length > 0 ? shared : sets.flatMap((s) => [...s]));
  }, [selected]);

  const active = hoverLine ?? focusLine;

  /** Line ends to mark, skipping branches that rejoin; a station shared by two lines is labeled once */
  const termini = useMemo(() => {
    const seen = new Set<string>();
    return network.lines.flatMap((line) =>
      line.paths.flatMap((path, i) => {
        const id = path.stops[path.stops.length - 1][0];
        if (i > 0 && line.paths[0].stops.some(([sid]) => sid === id)) return [];
        const labeled = !seen.has(id);
        seen.add(id);
        return [{ line, path, labeled }];
      })
    );
  }, []);
  const isDim = (routeId: string) => (active ? active !== routeId : selectedLines ? !selectedLines.has(routeId) : false);

  const trains = useMemo(
    () =>
      vehicles.flatMap((v) => {
        const at = placeOnMap(v.route.route_id, v.position.lat, v.position.lon);
        if (!at) return [];
        // The car is symmetric, so keep its angle in (-90, 90] to avoid spinning round
        const angle = at.angle > 90 ? at.angle - 180 : at.angle <= -90 ? at.angle + 180 : at.angle;
        return [{ v, ...at, angle }];
      }),
    [vehicles]
  );

  const showTip = (x: number, y: number, t: Omit<Tip, 'x' | 'y'>) => setTip({ x, y, ...t });
  const toScreen = (x: number, y: number) => ({
    left: `${((x - VIEW.x) / VIEW.w) * 100}%`,
    top: `${((y - VIEW.y) / VIEW.h) * 100}%`,
  });

  const { hub } = network;

  return (
    <div ref={box} className={cn('relative select-none', className)} onPointerLeave={() => setTip(null)}>
      <svg
        viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`}
        className="block h-auto w-full"
        role="img"
        aria-label={`Map of Metra's ${network.lines.length} lines with ${trains.length} trains running`}
      >
        <defs>
          <linearGradient id="lake-fade" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0.55" stopColor="white" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <mask id="lake-mask" maskUnits="userSpaceOnUse" x={VIEW.x} y={VIEW.y} width={VIEW.w} height={VIEW.h}>
            <rect x={900} y={VIEW.y} width={VIEW.x + VIEW.w - 900} height={VIEW.h} fill="url(#lake-fade)" />
          </mask>
        </defs>
        <polygon points={network.lake.map((p) => p.join(',')).join(' ')} className="fill-map-water" mask="url(#lake-mask)" />

        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {network.lines.map((line) =>
            line.paths.map((path, i) => (
              <polyline
                key={`${line.id}-${i}`}
                points={path.points.map((p) => p.join(',')).join(' ')}
                stroke={line.color}
                strokeWidth={7}
                className="transition-opacity duration-300"
                opacity={isDim(line.id) ? 0.14 : 1}
              />
            ))
          )}
        </g>

        {/* Stops along each line */}
        {network.lines.map((line) => (
          <g key={`beads-${line.id}`} className="transition-opacity duration-300" opacity={isDim(line.id) ? 0.14 : 1}>
            {line.paths.map((path) =>
              path.stops.slice(1, -1).map(([id, x, y]) => <circle key={`${line.id}-${id}`} cx={x} cy={y} r={1.6} className="fill-map-bead" />)
            )}
          </g>
        ))}

        {/* Termini */}
        {termini.map(({ line, path, labeled }, i) => {
            const end = path.stops[path.stops.length - 1];
            const label = labelFor(path);
            return (
              <g key={`end-${line.id}-${i}`} className="transition-opacity duration-300" opacity={isDim(line.id) ? 0.3 : 1}>
                <circle cx={end[1]} cy={end[2]} r={5.5} className="fill-map-station stroke-map-ink" strokeWidth={2.2} />
                {labeled && (
                  <text
                    x={label.x}
                    y={label.y}
                    textAnchor={label.anchor}
                    className="fill-muted-foreground font-medium"
                    style={{ fontSize: 15 * Math.min(scale, 1.5) }}
                  >
                    {network.stations[end[0]]?.name.replace(/\s*\(.*\)$/, '')}
                  </text>
                )}
              </g>
            );
          })}

        {/* Marked stations */}
        {selected.map((id) =>
          network.lines.flatMap((line) =>
            line.paths.flatMap((path) =>
              path.stops
                .filter(([sid]) => sid === id && !TERMINALS.has(sid))
                .map(([, x, y]) => (
                  <g key={`sel-${line.id}-${id}-${x}`}>
                    <circle cx={x} cy={y} r={9 * scale} className="fill-map-ink/15 animate-ping motion-reduce:hidden" style={{ transformOrigin: `${x}px ${y}px`, transformBox: 'view-box' }} />
                    <circle cx={x} cy={y} r={5.5 * scale} className="fill-map-station stroke-map-ink" strokeWidth={2.4} />
                  </g>
                ))
            )
          )
        )}

        {/* Line hover targets */}
        <g fill="none" stroke="transparent" strokeWidth={16} strokeLinecap="round" strokeLinejoin="round">
          {network.lines.map((line) =>
            line.paths.map((path, i) => (
              <polyline
                key={`hit-${line.id}-${i}`}
                points={path.points.map((p) => p.join(',')).join(' ')}
                onPointerEnter={() => {
                  setHoverLine(line.id);
                  onFocusLine?.(line.id);
                }}
                onPointerLeave={() => {
                  setHoverLine(null);
                  onFocusLine?.(null);
                }}
              />
            ))
          )}
        </g>

        {/* Station targets */}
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
                      showTip(x, y, { title: network.stations[id]?.name ?? id, color: line.color });
                    }}
                    onPointerLeave={() => {
                      setHoverLine(null);
                      setTip(null);
                    }}
                    onClick={() => onSelectStation(id)}
                  />
                )
              )
            )
          )}

        <rect
          x={hub.x}
          y={hub.y}
          width={hub.w}
          height={hub.h}
          rx={hub.r}
          className="fill-map-station stroke-map-ink"
          strokeWidth={3}
          onPointerEnter={() => showTip(hub.x + hub.w / 2, hub.y, { title: 'The Loop', detail: 'Ogilvie · Union · LaSalle · Millennium' })}
          onPointerLeave={() => setTip(null)}
        />
        <text
          x={hub.x + hub.w / 2}
          y={hub.y + hub.h / 2 + 5}
          textAnchor="middle"
          className="pointer-events-none fill-foreground font-semibold"
          style={{ fontSize: 14 * Math.min(scale, 1.5) }}
        >
          Loop
        </text>

        {/* Trains */}
        {trains.map(({ v, x, y, angle }) => {
          const color = `#${v.route.color ?? '71717A'}`;
          const late = v.realtime.state === 'late';
          return (
            <g
              key={`${v.trip.trip_id}-${v.service_date}`}
              className="cursor-pointer transition-transform duration-[1400ms] ease-in-out motion-reduce:transition-none"
              style={{ transform: `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${scale})` }}
              opacity={active && active !== v.route.route_id ? 0.25 : 1}
              onPointerEnter={() =>
                showTip(x, y, {
                  title: `${v.trip.short_name ? `${v.trip.short_name} · ` : ''}${v.trip.headsign ?? v.trip.destination.name}`,
                  detail: [v.stop ? `Next ${v.stop.name}` : null, statusText(v)].filter(Boolean).join(' · ') || undefined,
                  color,
                })
              }
              onPointerLeave={() => setTip(null)}
              onClick={() => navigate(`/train/${encodeURIComponent(v.trip.trip_id)}?service_date=${v.service_date}`)}
            >
              <rect x={-14} y={-10} width={28} height={20} fill="transparent" />
              <rect x={-9} y={-4.75} width={18} height={9.5} rx={2.5} fill={color} className="stroke-map-ink" strokeWidth={1.6} />
              {late && <circle cx={0} cy={0} r={1.9} className="fill-map-ink" />}
            </g>
          );
        })}
      </svg>

      {tip && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+12px)] rounded-md border bg-popover px-2.5 py-1.5 text-popover-foreground shadow-md"
          style={toScreen(tip.x, tip.y)}
          role="status"
        >
          <div className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium">
            {tip.color && <span className="size-2 rounded-full" style={{ background: tip.color }} />}
            {tip.title}
          </div>
          {tip.detail && <div className="whitespace-nowrap text-[11px] text-muted-foreground">{tip.detail}</div>}
        </div>
      )}
    </div>
  );
}
