/**
 * Metra on a real map of Chicagoland, with every train Metra is reporting, live.
 *
 * The basemap is OpenFreeMap (OpenStreetMap data, no key), muted light or dark
 * with the page. Metra's lines are drawn on their real tracks from the GTFS
 * shapes (src/map/geo.json); trains sit at their GPS positions, turned along
 * their track, and glide to each new position as the feed refreshes. Stations
 * appear, then their names, as you zoom in.
 *
 * Picking stations or a train moves the camera to them; otherwise it shows the
 * whole network beside whatever covers the map (`inset`). With `freeScroll`
 * off, the page keeps plain scrolling and the map takes ctrl/⌘-scroll.
 */
import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, LngLatBoundsLike, Map as MapLibre } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { addMetraLayers, STYLE, trainImageId } from '@/map/layers';
import { linesThrough, network, trackBearing } from '@/map/network';
import { useDark } from '@/lib/theme';
import type { Vehicle } from '@/hooks/useVehicles';
import { delayLabel } from '@/lib/liveTime';
import { cn } from '@/lib/utils';
import { LocateFixed } from 'lucide-react';

// Vite bundles MapLibre away from its worker, so say where the worker is
maplibregl.setWorkerUrl(workerUrl);

interface LiveMapProps {
  vehicles: ReadonlyArray<Vehicle>;
  /** Stations to mark and frame, e.g. the planner's origin and destination */
  selected?: ReadonlyArray<string>;
  /** The open train: ringed in its line's colour, its line picked out, the camera on it */
  activeTrain?: string | null;
  /** Screen space covered by things laid over the map, kept out of the framing */
  inset?: { left: number; top: number; bottom?: number };
  style?: React.CSSProperties;
  /** Plain scrolling moves the map rather than the page */
  freeScroll?: boolean;
  /** The open train's stops, those it has passed filled in */
  tripStops?: ReadonlyArray<{ id: string; passed: boolean }>;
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

/** How long a train takes to glide to its new position */
const GLIDE_MS = 1400;

const MAX_BOUNDS: LngLatBoundsLike = [
  [network.bounds[0][0] - 1.6, network.bounds[0][1] - 0.7],
  [network.bounds[1][0] + 1.6, network.bounds[1][1] + 0.7],
];
const keyOf = (v: Vehicle) => `${v.trip_id}|${v.service_date}`;

export default function LiveMap({
  vehicles,
  selected = [],
  activeTrain = null,
  tripStops = [],
  inset = { left: 0, top: 0 },
  style,
  freeScroll = false,
  onSelectStation,
  onSelectTrain,
  className,
}: LiveMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(0);
  const [tip, setTip] = useState<Tip | null>(null);
  const theme = useDark() ? 'dark' : 'light';

  // Latest props for the map's event handlers
  const latest = useRef({ vehicles, onSelectStation, onSelectTrain });
  useEffect(() => {
    latest.current = { vehicles, onSelectStation, onSelectTrain };
  });

  /** Where each train is drawn right now, for gliding from */
  const shown = useRef(new Map<string, [number, number]>());
  const glide = useRef(0);
  /** The camera rides along with the open train until someone drags the map */
  const followRef = useRef(false);
  /** Someone dragged the map away from the open train: offer to follow it again */
  const [detached, setDetached] = useState(false);

  // Create the map once
  useEffect(() => {
    const map = new maplibregl.Map({
      container: box.current!,
      style: STYLE[theme],
      bounds: network.bounds,
      fitBoundsOptions: { padding: 40 },
      maxBounds: MAX_BOUNDS,
      minZoom: 7,
      maxZoom: 16,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: true },
      cooperativeGestures: !freeScroll,
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    mapRef.current = map;

    map.on('dragstart', () => {
      if (!followRef.current) return;
      followRef.current = false;
      setDetached(true);
    });

    const trainAt = (point: maplibregl.PointLike) => {
      const f = map.queryRenderedFeatures(point, { layers: ['metra-trains'] })[0];
      return f ? latest.current.vehicles.find((v) => keyOf(v) === f.properties.key) : undefined;
    };

    map.on('mousemove', (e) => {
      if (!map.getLayer('metra-trains')) return;
      const v = trainAt(e.point);
      const stop = v ? undefined : map.queryRenderedFeatures(e.point, { layers: ['metra-stations'] })[0];
      map.getCanvas().style.cursor = v || stop ? 'pointer' : '';
      if (v) {
        setTip({
          x: e.point.x,
          y: e.point.y,
          title: `${v.train_number ?? v.route.route_id} to ${v.headsign}`,
          detail: [v.next ? `Next ${v.next.name}` : null, v.next?.realtime && delayLabel(v.next.realtime)].filter(Boolean).join(' · ') || undefined,
          color: `#${v.route.route_color}`,
        });
      } else if (stop) {
        setTip({ x: e.point.x, y: e.point.y, title: String(stop.properties.name) });
      } else setTip(null);
    });
    map.on('mouseout', () => setTip(null));
    map.on('movestart', () => setTip(null));
    map.on('click', (e) => {
      if (!map.getLayer('metra-trains')) return;
      const v = trainAt(e.point);
      if (v) return latest.current.onSelectTrain?.(v);
      const stop = map.queryRenderedFeatures(e.point, { layers: ['metra-stations'] })[0];
      if (stop) latest.current.onSelectStation?.(String(stop.properties.id));
    });

    return () => {
      cancelAnimationFrame(glide.current);
      map.remove();
      mapRef.current = null;
    };
    // The map is created once; later prop changes are applied by the effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Our layers, on top of whichever basemap style is loaded
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const addLayers = () => {
      if (map.getSource('metra-lines')) return;
      addMetraLayers(map, theme);
      setReady((n) => n + 1);
    };
    if (map.isStyleLoaded()) addLayers();
    map.on('style.load', addLayers);
    return () => {
      map.off('style.load', addLayers);
    };
  }, [theme]);

  // Light or dark basemap with the page
  const firstTheme = useRef(theme);
  useEffect(() => {
    if (theme === firstTheme.current && !mapRef.current?.getSource('metra-lines')) return;
    firstTheme.current = theme;
    mapRef.current?.setStyle(STYLE[theme], { diff: false });
  }, [theme]);

  // Ctrl/⌘ to zoom while the map is a hero above the page
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (freeScroll) map.cooperativeGestures.disable();
    else map.cooperativeGestures.enable();
  }, [freeScroll]);

  // Pick out the chosen line(s) and stations
  const activeRoute = activeTrain ? vehicles.find((v) => v.trip_id === activeTrain)?.route.route_id : undefined;
  const selectedKey = selected.join(',');
  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getLayer('metra-lines')) return;
    const ids = selectedKey ? selectedKey.split(',') : [];
    const lines = activeRoute ? [activeRoute] : linesThrough(ids);
    const lit = (dimmed: number): maplibregl.ExpressionSpecification | number =>
      lines ? ['case', ['in', ['get', 'id'], ['literal', lines]], 1, dimmed] : 1;
    map.setPaintProperty('metra-lines', 'line-opacity', lit(0.2));
    map.setPaintProperty('metra-line-names', 'text-opacity', lit(0.25));
    map.setFilter('metra-marked', ['in', ['get', 'id'], ['literal', ids]]);
    map.setPaintProperty(
      'metra-trains',
      'icon-opacity',
      lines ? ['case', ['any', ['get', 'active'], ['in', ['get', 'route'], ['literal', lines]]], 1, 0.25] : 1
    );
  }, [ready, selectedKey, activeRoute]);

  // Trains: glide from where they're drawn to where they are now
  useEffect(() => {
    const map = mapRef.current;
    const source = map?.getSource('metra-trains') as GeoJSONSource | undefined;
    if (!map || !source) return;
    const targets = vehicles.map((v) => ({
      v,
      key: keyOf(v),
      to: [v.position.lon, v.position.lat] as [number, number],
      rotate: (v.position.bearing ?? trackBearing(v.route.route_id, v.position.lon, v.position.lat)) - 90,
    }));
    const from = new Map(shown.current);
    const activeKey = targets.find(({ v }) => v.trip_id === activeTrain)?.key;
    const start = performance.now();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = (now: number) => {
      const t = reduce ? 1 : Math.min(1, (now - start) / GLIDE_MS);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const next = new Map<string, [number, number]>();
      source.setData({
        type: 'FeatureCollection',
        features: targets.map(({ v, key, to, rotate }) => {
          const a = from.get(key) ?? to;
          // A train that just reported a new position sends out one ripple as it glides there
          const moved = Math.abs(a[0] - to[0]) + Math.abs(a[1] - to[1]) > 1e-6;
          const at: [number, number] = [a[0] + (to[0] - a[0]) * e, a[1] + (to[1] - a[1]) * e];
          next.set(key, at);
          return {
            type: 'Feature',
            properties: {
              key,
              route: v.route.route_id,
              color: `#${v.route.route_color}`,
              icon: trainImageId(`#${v.route.route_color}`),
              active: v.trip_id === activeTrain,
              rotate,
              pulse: moved && t < 1 ? t : -1,
            },
            geometry: { type: 'Point', coordinates: at },
          };
        }),
      });
      shown.current = next;
      // Keep the open train centred as it glides, unless the camera is already on its way somewhere
      const riding = activeKey ? next.get(activeKey) : undefined;
      if (riding && followRef.current && !map.isMoving()) map.jumpTo({ center: riding });
      if (t < 1) glide.current = requestAnimationFrame(frame);
    };
    cancelAnimationFrame(glide.current);
    glide.current = requestAnimationFrame(frame);
  }, [ready, vehicles, activeTrain]);

  // Frame what matters: the open train, the chosen stations, or the whole network beside the overlays
  const activeVehicle = activeTrain ? vehicles.find((v) => v.trip_id === activeTrain) : undefined;
  const trainFix = activeVehicle ? `${activeVehicle.position.lon},${activeVehicle.position.lat}` : '';
  const framedTrain = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const timer = setTimeout(() => {
      const padding = { left: inset.left + 32, top: inset.top + 32, right: 56, bottom: (inset.bottom ?? 0) + 32 };
      const ids = selectedKey ? selectedKey.split(',') : [];
      if (activeTrain && trainFix) {
        // Once per train, so it doesn't pull the camera back as the train moves
        if (framedTrain.current === activeTrain) return;
        framedTrain.current = activeTrain;
        const [lon, lat] = trainFix.split(',').map(Number);
        map.flyTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 12.5), padding, duration: 1400 });
        followRef.current = true;
        setDetached(false);
        return;
      }
      framedTrain.current = null;
      followRef.current = false;
      setDetached(false);
      const points = ids.flatMap((id) => {
        const s = network.stationById.get(id);
        return s ? [[s.lon, s.lat] as [number, number]] : [];
      });
      if (points.length) {
        const lons = points.map(([x]) => x);
        const lats = points.map(([, y]) => y);
        map.fitBounds(
          [
            [Math.min(...lons), Math.min(...lats)],
            [Math.max(...lons), Math.max(...lats)],
          ],
          { padding, maxZoom: points.length === 1 ? 10.5 : 12, duration: 800 }
        );
      } else map.fitBounds(network.bounds, { padding, duration: 800 });
    }, 60);
    return () => clearTimeout(timer);
  }, [inset.left, inset.top, inset.bottom, freeScroll, selectedKey, activeTrain, trainFix]);

  // The open train's stops: passed ones filled in its colour
  const tripColor = activeVehicle ? `#${activeVehicle.route.route_color}` : '#71717A';
  const tripKey = tripStops.map((st) => `${st.id}${st.passed ? '+' : ''}`).join(',');
  useEffect(() => {
    const source = mapRef.current?.getSource('metra-trip') as GeoJSONSource | undefined;
    if (!source) return;
    source.setData({
      type: 'FeatureCollection',
      features: tripStops.flatMap((st) => {
        const station = network.stationById.get(st.id);
        return station
          ? [
              {
                type: 'Feature' as const,
                properties: { passed: st.passed, color: tripColor },
                geometry: { type: 'Point' as const, coordinates: [station.lon, station.lat] },
              },
            ]
          : [];
      }),
    });
    // tripStops is summarised by tripKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, tripKey, tripColor]);

  const followAgain = () => {
    const at = activeVehicle && shown.current.get(keyOf(activeVehicle));
    if (!at) return;
    followRef.current = true;
    setDetached(false);
    mapRef.current?.easeTo({ center: at, zoom: Math.max(mapRef.current.getZoom(), 12.5), duration: 700 });
  };

  return (
    <div
      className={cn('relative', className)}
      // Keeps MapLibre's corner controls above the part of the map the hero hides
      style={{ ...style, ['--map-hidden' as string]: `${inset.bottom ?? 0}px` }}
      onPointerLeave={() => setTip(null)}
    >
      <div ref={box} className="size-full" role="region" aria-label="Map of Metra's lines and trains" />
      {activeVehicle && detached && (
        <button
          type="button"
          onClick={followAgain}
          aria-label="Follow train"
          title="Follow train"
          className="absolute right-2.5 bottom-[calc(var(--map-hidden)+5.75rem)] z-10 flex size-[29px] items-center justify-center rounded-md bg-white text-zinc-700 shadow-[0_0_0_2px_rgba(0,0,0,0.1)] transition-colors hover:bg-zinc-100"
        >
          <LocateFixed className="size-4" />
        </button>
      )}
      {tip && (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-[calc(100%+14px)] rounded-md bg-map-ink px-2.5 py-1.5 text-map-ground shadow-sm"
          style={{ left: tip.x, top: tip.y }}
          role="status"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap">
            {tip.color && <span className="size-2 rounded-full" style={{ background: tip.color }} />}
            {tip.title}
          </div>
          {tip.detail && <div className="text-[11px] whitespace-nowrap opacity-70">{tip.detail}</div>}
        </div>
      )}
    </div>
  );
}
