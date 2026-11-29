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
import geoData from '@/map/geo.json';
import { useDark } from '@/lib/theme';
import type { Vehicle } from '@/hooks/useVehicles';
import { trainNumber } from '@/lib/trainInfo';
import { cn } from '@/lib/utils';
import { LocateFixed } from 'lucide-react';

interface Geo {
  lines: Array<{ id: string; name: string; color: string; shapes: Array<Array<[number, number]>> }>;
  stations: Array<{ id: string; name: string; lon: number; lat: number; lines: string[] }>;
}
const geo = geoData as unknown as Geo;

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

const STYLE = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};
const INK = { light: '#18181b', dark: '#f4f4f5' };
const GROUND = { light: '#f3f1ec', dark: '#16171a' };
const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
/** How long a train takes to glide to its new position */
const GLIDE_MS = 1400;

const NETWORK_BOUNDS = (() => {
  const all = geo.lines.flatMap((l) => l.shapes.flat());
  const lons = all.map(([lon]) => lon);
  const lats = all.map(([, lat]) => lat);
  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ] as [[number, number], [number, number]];
})();
const MAX_BOUNDS: LngLatBoundsLike = [
  [NETWORK_BOUNDS[0][0] - 1.6, NETWORK_BOUNDS[0][1] - 0.7],
  [NETWORK_BOUNDS[1][0] + 1.6, NETWORK_BOUNDS[1][1] + 0.7],
];
const stationById = new Map(geo.stations.map((s) => [s.id, s]));

/** Heading (degrees clockwise from north) of the track nearest a point on a line */
function trackBearing(routeId: string, lon: number, lat: number): number {
  const line = geo.lines.find((l) => l.id === routeId);
  if (!line) return 90;
  const k = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  let bearing = 90;
  for (const shape of line.shapes) {
    for (let i = 1; i < shape.length; i++) {
      const [ax, ay] = [shape[i - 1][0] * k, shape[i - 1][1]];
      const [bx, by] = [shape[i][0] * k, shape[i][1]];
      const [px, py] = [lon * k, lat];
      const [dx, dy] = [bx - ax, by - ay];
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(ax + t * dx - px, ay + t * dy - py);
      if (d < best) {
        best = d;
        bearing = (Math.atan2(dx, dy) * 180) / Math.PI;
      }
    }
  }
  return bearing;
}

const statusText = (v: Vehicle) => {
  const { state, delay_seconds } = v.realtime;
  if (state === 'late' && delay_seconds !== null) return `${Math.max(1, Math.round(delay_seconds / 60))} min late`;
  if (state === 'early' && delay_seconds !== null) return `${Math.max(1, Math.round(-delay_seconds / 60))} min early`;
  if (state === 'on_time') return 'On time';
  return undefined;
};

const keyOf = (v: Vehicle) => `${v.trip.trip_id}|${v.service_date}`;

/** A train as a dot in its line's colour with a white ring */
function trainImage(fill: string) {
  const ratio = 2;
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size * ratio;
  canvas.height = size * ratio;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(ratio, ratio);
  const r = size / 2;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(r, r, r - 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(r, r, r - 3, 0, Math.PI * 2);
  ctx.fill();
  return { image: ctx.getImageData(0, 0, canvas.width, canvas.height), pixelRatio: ratio };
}

/** Flat colours for the pared-back basemap */
const FLAT = {
  light: { land: '#f3f1ec', water: '#cfdfe8', road: '#ffffff', label: '#8a8780' },
  dark: { land: '#16171a', water: '#1d2833', road: '#25272b', label: '#7c7f86' },
};

/** Town names worth keeping, and streets only once you're zoomed in close */
// Positron names them label_*, the dark style place_*
const KEEP_LABELS = new Set([
  'label_town',
  'label_city',
  'label_city_capital',
  'place_town',
  'place_city',
  'place_city_large',
]);
const STREETS = new Set(['highway_minor', 'highway_major_inner', 'highway_motorway_inner']);

/**
 * Strip the basemap down to flat land, water and a few town names, so the
 * Metra lines are the picture: no county lines, shields, landuse or buildings.
 */
function flatten(map: maplibregl.Map, theme: 'light' | 'dark') {
  const c = FLAT[theme];
  for (const layer of map.getStyle().layers) {
    const { id } = layer;
    if (id.startsWith('metra-')) continue;
    if (id === 'background') map.setPaintProperty(id, 'background-color', c.land);
    else if (id === 'water') map.setPaintProperty(id, 'fill-color', c.water);
    else if (STREETS.has(id)) {
      map.setLayerZoomRange(id, 12, 24);
      map.setPaintProperty(id, 'line-color', c.road);
    } else if (KEEP_LABELS.has(id)) {
      map.setPaintProperty(id, 'text-color', c.label);
      map.setPaintProperty(id, 'text-halo-color', c.land);
      map.setPaintProperty(id, 'text-halo-width', 1.5);
    } else map.setLayoutProperty(id, 'visibility', 'none');
  }
}

/** One train image per line, named by its colour */
const trainImageId = (color: string) => `metra-train-${color.replace('#', '').toUpperCase()}`;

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
      bounds: NETWORK_BOUNDS,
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
          title: `${v.trip.short_name ?? trainNumber(v.trip.trip_id) ?? v.route.route_id} to ${v.trip.headsign ?? v.trip.destination.name}`,
          detail: [v.stop ? `Next ${v.stop.name}` : null, statusText(v)].filter(Boolean).join(' · ') || undefined,
          color: `#${v.route.color ?? '71717A'}`,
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
    const ink = INK[theme];
    const ground = GROUND[theme];
    const addLayers = () => {
      if (map.getSource('metra-lines')) return;
      for (const color of new Set([...geo.lines.map((l) => l.color), '#71717A'])) {
        const id = trainImageId(color);
        if (map.hasImage(id)) map.removeImage(id);
        const { image, pixelRatio } = trainImage(color);
        map.addImage(id, image, { pixelRatio });
      }

      map.addSource('metra-lines', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: geo.lines.map((l) => ({
            type: 'Feature',
            properties: { id: l.id, name: l.name, color: l.color },
            geometry: { type: 'MultiLineString', coordinates: l.shapes },
          })),
        },
      });
      map.addSource('metra-stations', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: geo.stations.map((s) => ({
            type: 'Feature',
            properties: { id: s.id, name: s.name, lines: s.lines.join(' ') },
            geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
          })),
        },
      });
      map.addSource('metra-trains', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addSource('metra-trip', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

      flatten(map, theme);
      // Lines and stations go under the basemap's place names; trains and our own labels on top
      const under = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
      const width = (z8: number, z14: number) =>
        ['interpolate', ['exponential', 1.5], ['zoom'], 8, z8, 14, z14] as maplibregl.ExpressionSpecification;

      map.addLayer(
        {
          id: 'metra-casing',
          type: 'line',
          source: 'metra-lines',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          // In the dark a faint light edge keeps dark lines (Heritage Corridor) visible
          paint: { 'line-color': theme === 'dark' ? '#52525b' : ground, 'line-width': width(6, 13) },
        },
        under
      );
      map.addLayer(
        {
          id: 'metra-lines',
          type: 'line',
          source: 'metra-lines',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['get', 'color'], 'line-width': width(4.2, 9) },
        },
        under
      );
      map.addLayer({
        id: 'metra-line-names',
        type: 'symbol',
        source: 'metra-lines',
        minzoom: 8.5,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 500,
          'text-field': ['get', 'name'],
          'text-font': FONT_BOLD,
          'text-size': 12,
          'text-offset': [0, -1.1],
        },
        paint: { 'text-color': ['get', 'color'], 'text-halo-color': ground, 'text-halo-width': 2 },
      });
      map.addLayer(
        {
          id: 'metra-stations',
          type: 'circle',
          source: 'metra-stations',
          minzoom: 9.5,
          paint: {
            'circle-radius': width(2.2, 5.5),
            'circle-color': ground,
            'circle-stroke-color': ink,
            'circle-stroke-width': width(1.2, 2.2),
          },
        },
        under
      );
      map.addLayer({
        id: 'metra-station-names',
        type: 'symbol',
        source: 'metra-stations',
        minzoom: 10.5,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': FONT,
          'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 11, 14, 13],
          'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
          'text-radial-offset': 0.8,
          'text-justify': 'auto',
        },
        paint: { 'text-color': ink, 'text-halo-color': ground, 'text-halo-width': 1.6 },
      });
      map.addLayer({
        id: 'metra-marked',
        type: 'circle',
        source: 'metra-stations',
        filter: ['in', ['get', 'id'], ['literal', []]],
        paint: { 'circle-radius': 7, 'circle-color': ground, 'circle-stroke-color': ink, 'circle-stroke-width': 3.5 },
      });
      map.addLayer({
        id: 'metra-trip-stops',
        type: 'circle',
        source: 'metra-trip',
        paint: {
          'circle-radius': width(3.5, 7),
          'circle-color': ['case', ['get', 'passed'], ['get', 'color'], ground],
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': width(2, 3),
        },
      });
      map.addLayer({
        id: 'metra-train-pulse',
        type: 'circle',
        source: 'metra-trains',
        filter: ['>=', ['get', 'pulse'], 0],
        paint: {
          'circle-radius': ['+', 7, ['*', 16, ['get', 'pulse']]],
          'circle-color': ['get', 'color'],
          'circle-opacity': ['*', 0.45, ['-', 1, ['get', 'pulse']]],
          'circle-pitch-alignment': 'map',
        },
      });
      map.addLayer({
        id: 'metra-train-halo',
        type: 'circle',
        source: 'metra-trains',
        filter: ['==', ['get', 'active'], true],
        paint: {
          'circle-radius': 14,
          'circle-color': ground,
          'circle-opacity': 0.85,
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': 3,
        },
      });
      map.addLayer({
        id: 'metra-trains',
        type: 'symbol',
        source: 'metra-trains',
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-rotate': ['get', 'rotate'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 1, 13, 1.3],
        },
      });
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
  const activeRoute = activeTrain ? vehicles.find((v) => v.trip.trip_id === activeTrain)?.route.route_id : undefined;
  const selectedKey = selected.join(',');
  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getLayer('metra-lines')) return;
    const ids = selectedKey ? selectedKey.split(',') : [];
    const lines = activeRoute
      ? [activeRoute]
      : ids.length
        ? (() => {
            const sets = ids.map((id) => new Set(stationById.get(id)?.lines ?? []));
            const shared = [...sets[0]].filter((l) => sets.every((s) => s.has(l)));
            return shared.length ? shared : sets.flatMap((s) => [...s]);
          })()
        : null;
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
    const activeKey = targets.find(({ v }) => v.trip.trip_id === activeTrain)?.key;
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
              color: `#${v.route.color ?? '71717A'}`,
              icon: trainImageId(`#${v.route.color ?? '71717A'}`),
              active: v.trip.trip_id === activeTrain,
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
  const activeVehicle = activeTrain ? vehicles.find((v) => v.trip.trip_id === activeTrain) : undefined;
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
        const s = stationById.get(id);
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
      } else map.fitBounds(NETWORK_BOUNDS, { padding, duration: 800 });
    }, 60);
    return () => clearTimeout(timer);
  }, [inset.left, inset.top, inset.bottom, freeScroll, selectedKey, activeTrain, trainFix]);

  // The open train's stops: passed ones filled in its colour
  const tripColor = activeVehicle ? `#${activeVehicle.route.color ?? '71717A'}` : '#71717A';
  const tripKey = tripStops.map((st) => `${st.id}${st.passed ? '+' : ''}`).join(',');
  useEffect(() => {
    const source = mapRef.current?.getSource('metra-trip') as GeoJSONSource | undefined;
    if (!source) return;
    source.setData({
      type: 'FeatureCollection',
      features: tripStops.flatMap((st) => {
        const station = stationById.get(st.id);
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
