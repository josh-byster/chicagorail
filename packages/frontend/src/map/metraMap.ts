/**
 * The map itself: MapLibre with Metra drawn on it, and nothing about React.
 *
 * Say what should be on it and it stays that way, through changes of theme.
 * Layers, sources, the camera and gliding trains are all its own business.
 */

import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, GeoJSONSource, LngLatBoundsLike } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { RunningTrain } from '@/types/transit';
import { addMetraLayers, STYLE, trainImageId, type MapTheme } from './layers';
import { linesThrough, network } from './network';

// Vite bundles MapLibre away from its worker, so say where the worker is
maplibregl.setWorkerUrl(workerUrl);

type Point = [lon: number, lat: number];

/** What the pointer is over, and where on the map's own box */
export type Hover = { x: number; y: number } & ({ train: RunningTrain } | { station: string });

export interface MapEvents {
  onHover: (hover: Hover | null) => void;
  onSelectStation: (stopId: string) => void;
  onSelectTrain: (train: RunningTrain) => void;
  /** Whether the camera is off the train it was following, because someone dragged it away */
  onDetached: (detached: boolean) => void;
}

export interface Padding {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface MetraMap {
  setTheme(theme: MapTheme): void;
  /** The trains to draw, gliding from where they were; the open one is ringed */
  setTrains(trains: readonly RunningTrain[], openTripId: string | null): void;
  /** Mark these stations, and pick out a line: the open train's, else the ones through them */
  setPicked(stationIds: readonly string[], lineId: string | null): void;
  /** The open train's stops, the passed ones filled in */
  setTripStops(stops: readonly { id: string; passed: boolean }[], color: string): void;
  /** Show these stations, or the whole network when there are none */
  frameStations(stationIds: readonly string[], padding: Padding): void;
  /** Go to a train and ride along with it, until someone drags the map */
  frameTrain(train: RunningTrain, padding: Padding): void;
  /** Catch up with the open train again */
  followAgain(): void;
  remove(): void;
}

/** How long a train takes to glide to its new position */
const GLIDE_MS = 1400;
/** How close the camera gets to a train */
const TRAIN_ZOOM = 12.5;

const MAX_BOUNDS: LngLatBoundsLike = [
  [network.bounds[0][0] - 1.6, network.bounds[0][1] - 0.7],
  [network.bounds[1][0] + 1.6, network.bounds[1][1] + 0.7],
];

const keyOf = (train: RunningTrain) => `${train.trip_id}|${train.service_date}`;
const positionOf = (train: RunningTrain): Point => [train.position.lon, train.position.lat];
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export function createMetraMap(container: HTMLElement, initialTheme: MapTheme, events: MapEvents): MetraMap {
  let theme = initialTheme;
  let trains: readonly RunningTrain[] = [];
  let openTripId: string | null = null;
  let picked: { stationIds: readonly string[]; lineId: string | null } = { stationIds: [], lineId: null };
  let tripStops: { stops: readonly { id: string; passed: boolean }[]; color: string } = { stops: [], color: '' };
  /** Where each train is drawn right now, for gliding from */
  let shown = new Map<string, Point>();
  let glide = 0;
  /** The camera rides along with the open train until someone drags the map */
  let following = false;
  // Open directly on the requested trip. Pan only once there's a previous view.
  let framed = false;
  const cameraDuration = (ms: number) => {
    const duration = framed && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? ms : 0;
    framed = true;
    return duration;
  };

  const map = new maplibregl.Map({
    container,
    style: STYLE[theme],
    bounds: network.bounds,
    fitBoundsOptions: { padding: 40 },
    maxBounds: MAX_BOUNDS,
    minZoom: 7,
    maxZoom: 16,
    dragRotate: false,
    pitchWithRotate: false,
    attributionControl: { compact: true },
  });
  map.touchZoomRotate.disableRotation();
  // Phones open the compact attribution expanded, over the map; start it folded to its (i) button
  map.once('load', () => container.querySelector('.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show'));
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');

  /** The basemap is in and Metra is on it */
  const isDrawn = () => map.getLayer('metra-trains') !== undefined;
  const sourceOf = (id: string) => map.getSource(id) as GeoJSONSource;
  const openTrain = () => trains.find((train) => train.trip_id === openTripId);

  const follow = (on: boolean) => {
    following = on;
    events.onDetached(false);
  };

  // --- Drawing -------------------------------------------------------------

  const drawTrains = () => {
    if (!isDrawn()) return;
    const from = shown;
    const start = performance.now();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = (now: number) => {
      const t = still ? 1 : Math.min(1, (now - start) / GLIDE_MS);
      const e = easeInOut(t);
      const next = new Map<string, Point>();
      const features = trains.map((train) => {
        const key = keyOf(train);
        const to = positionOf(train);
        const a = from.get(key) ?? to;
        const at: Point = [a[0] + (to[0] - a[0]) * e, a[1] + (to[1] - a[1]) * e];
        // A train that just reported a new position sends out one ripple as it glides there
        const moved = Math.abs(a[0] - to[0]) + Math.abs(a[1] - to[1]) > 1e-6;
        const color = `#${train.route.route_color}`;
        next.set(key, at);
        return {
          type: 'Feature' as const,
          properties: {
            key,
            route: train.route.route_id,
            color,
            icon: trainImageId(color),
            active: train.trip_id === openTripId,
            pulse: moved && t < 1 ? t : -1,
          },
          geometry: { type: 'Point' as const, coordinates: at },
        };
      });
      sourceOf('metra-trains').setData({ type: 'FeatureCollection', features });
      shown = next;
      // Keep the open train centred as it glides, unless the camera is already on its way somewhere
      const open = openTrain();
      const riding = open && next.get(keyOf(open));
      if (riding && following && !map.isMoving()) map.jumpTo({ center: riding });
      if (t < 1) glide = requestAnimationFrame(frame);
    };
    cancelAnimationFrame(glide);
    glide = requestAnimationFrame(frame);
  };

  const drawPicked = () => {
    if (!isDrawn()) return;
    const { lineId, stationIds } = picked;
    const lines = lineId ? [lineId] : linesThrough(stationIds);
    const lit = (dimmed: number): ExpressionSpecification | number =>
      lines ? ['case', ['in', ['get', 'id'], ['literal', lines]], 1, dimmed] : 1;
    map.setPaintProperty('metra-lines', 'line-opacity', lit(0.2));
    map.setPaintProperty('metra-line-names', 'text-opacity', lit(0.25));
    map.setFilter('metra-marked', ['in', ['get', 'id'], ['literal', [...stationIds]]]);
    map.setPaintProperty(
      'metra-trains',
      'icon-opacity',
      lines ? ['case', ['any', ['get', 'active'], ['in', ['get', 'route'], ['literal', lines]]], 1, 0.25] : 1
    );
  };

  const drawTripStops = () => {
    if (!isDrawn()) return;
    const { color, stops } = tripStops;
    sourceOf('metra-trip').setData({
      type: 'FeatureCollection',
      features: stops.flatMap(({ id, passed }) => {
        const station = network.stationById.get(id);
        if (!station) return [];
        return {
          type: 'Feature' as const,
          properties: { passed, color },
          geometry: { type: 'Point' as const, coordinates: [station.lon, station.lat] },
        };
      }),
    });
  };

  // On top of whichever basemap just loaded
  map.on('style.load', () => {
    if (isDrawn()) return;
    addMetraLayers(map, theme);
    drawTrains();
    drawPicked();
    drawTripStops();
  });

  // --- The pointer ---------------------------------------------------------

  /** A train if there's one at a point, else a station; trains are drawn on top */
  const under = (point: { x: number; y: number }) => {
    if (!isDrawn()) return null;
    const at: [number, number] = [point.x, point.y];
    const dot = map.queryRenderedFeatures(at, { layers: ['metra-trains'] })[0];
    const train = dot ? trains.find((t) => keyOf(t) === dot.properties.key) : undefined;
    if (train) return { train };
    const station = map.queryRenderedFeatures(at, { layers: ['metra-stations'] })[0];
    return station ? { station: String(station.properties.name), stopId: String(station.properties.id) } : null;
  };

  map.on('mousemove', ({ point }) => {
    const found = under(point);
    map.getCanvas().style.cursor = found ? 'pointer' : '';
    events.onHover(found && { x: point.x, y: point.y, ...found });
  });
  map.on('mouseout', () => events.onHover(null));
  map.on('movestart', () => events.onHover(null));
  map.on('click', ({ point }) => {
    const found = under(point);
    if (found?.train) events.onSelectTrain(found.train);
    else if (found) events.onSelectStation(found.stopId);
  });
  map.on('dragstart', () => {
    if (!following) return;
    following = false;
    events.onDetached(true);
  });

  return {
    setTheme(next) {
      if (next === theme) return;
      theme = next;
      map.setStyle(STYLE[theme], { diff: false });
    },
    setTrains(next, openId) {
      trains = next;
      openTripId = openId;
      drawTrains();
    },
    setPicked(stationIds, lineId) {
      picked = { stationIds, lineId };
      drawPicked();
    },
    setTripStops(stops, color) {
      tripStops = { stops, color };
      drawTripStops();
    },
    frameStations(stationIds, padding) {
      follow(false);
      const points = stationIds.flatMap((id) => network.stationById.get(id) ?? []);
      if (points.length === 0) {
        map.fitBounds(network.bounds, { padding, duration: cameraDuration(800) });
        return;
      }
      const lons = points.map(({ lon }) => lon);
      const lats = points.map(({ lat }) => lat);
      map.fitBounds(
        [
          [Math.min(...lons), Math.min(...lats)],
          [Math.max(...lons), Math.max(...lats)],
        ],
        { padding, maxZoom: points.length === 1 ? 10.5 : 12, duration: cameraDuration(800) }
      );
    },
    frameTrain(train, padding) {
      map.flyTo({ center: positionOf(train), zoom: Math.max(map.getZoom(), TRAIN_ZOOM), padding, duration: cameraDuration(1400) });
      follow(true);
    },
    followAgain() {
      const open = openTrain();
      const at = open && shown.get(keyOf(open));
      if (!at) return;
      follow(true);
      map.easeTo({ center: at, zoom: Math.max(map.getZoom(), TRAIN_ZOOM), duration: cameraDuration(700) });
    },
    remove() {
      cancelAnimationFrame(glide);
      map.remove();
    },
  };
}
