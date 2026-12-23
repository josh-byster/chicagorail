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
import { runKey as keyOf } from '@/lib/vehicles';
import type { RunningTrain } from '@/types/transit';
import { isL } from './cta';
import { addMetraLayers, ctaOpacity, mapColor, ON_CTA, ON_METRA, STYLE, trainImageId, type MapTheme } from './layers';
import { nearest } from './nearest';
import { DETAIL, headings } from './track';
import { network } from './network';
import { linesThrough, stationById } from './stations';

// Vite bundles MapLibre away from its worker, so say where the worker is
maplibregl.setWorkerUrl(workerUrl);

type Point = [lon: number, lat: number];

/** The train the pointer is over, and where its dot is on the map's own box */
export type Hover = { x: number; y: number; train: RunningTrain };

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
  /** The trains to draw, gliding from where they were; the open one (by `runKey`) is ringed */
  setTrains(trains: readonly RunningTrain[], openRun: string | null): void;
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

/** Tall enough that a phone can show the whole network in the part its sheet leaves */
const MAX_BOUNDS: LngLatBoundsLike = [
  [network.bounds[0][0] - 1.6, network.bounds[0][1] - 3],
  [network.bounds[1][0] + 1.6, network.bounds[1][1] + 1.5],
];

const positionOf = (train: RunningTrain): Point => [train.position.lon, train.position.lat];
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export function createMetraMap(container: HTMLElement, initialTheme: MapTheme, events: MapEvents): MetraMap {
  let theme = initialTheme;
  let trains: readonly RunningTrain[] = [];
  let openRun: string | null = null;
  let picked: { stationIds: readonly string[]; lineId: string | null } = { stationIds: [], lineId: null };
  let tripStops: { stops: readonly { id: string; passed: boolean }[]; color: string } = { stops: [], color: '' };
  /** Where each train is drawn right now, for gliding from */
  let shown = new Map<string, Point>();
  let glide = 0;
  /** The station whose dot the pointer is on */
  let hovered: string | null = null;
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
    // Low enough for the whole network to fit above a phone's sheet
    minZoom: 6.5,
    maxZoom: 16,
    dragRotate: false,
    pitchWithRotate: false,
    attributionControl: { compact: true },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');

  /** The basemap is in and Metra is on it */
  const isDrawn = () => map.getLayer('metra-trains') !== undefined;
  const sourceOf = (id: string) => map.getSource(id) as GeoJSONSource;
  const openTrain = () => trains.find((train) => keyOf(train) === openRun);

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
    /** How each train's icon is turned, by level of detail; null when it's a dot */
    const turned = new Map(
      trains.map((train) => {
        const { bearing } = train.position;
        const known = bearing === null ? null : DETAIL.map(() => bearing);
        return [keyOf(train), headings(positionOf(train), train.route.route_id, train.direction) ?? known];
      })
    );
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
        const lineColor = `#${train.route.route_color}`;
        const color = mapColor(lineColor, theme);
        next.set(key, at);
        return {
          type: 'Feature' as const,
          properties: {
            key,
            route: train.route.route_id,
            color,
            icon: trainImageId(lineColor, turned.get(key) != null),
            ...Object.fromEntries(DETAIL.map((_, i) => [`heading${i}`, turned.get(key)?.[i] ?? 0])),
            active: key === openRun,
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

  /** Marked stations, and the one under the pointer, have their names in pills instead of plain text */
  const drawNames = () => {
    if (!isDrawn()) return;
    const isIn = (ids: readonly string[]): ExpressionSpecification => ['in', ['get', 'id'], ['literal', [...ids]]];
    const marked = picked.stationIds;
    const pointedAt = hovered && !marked.includes(hovered) ? [hovered] : [];
    const inPill = isIn([...marked, ...pointedAt]);
    map.setFilter('metra-marked-names', isIn(marked));
    map.setFilter('metra-hovered', isIn(pointedAt));
    map.setFilter('metra-hovered-name', isIn(pointedAt));
    map.setFilter('metra-station-names', ['all', ON_METRA, ['!', inPill]]);
    map.setFilter('cta-station-names', ['all', ON_CTA, ['!', inPill]]);
    map.setFilter('metra-termini', ['all', isIn(network.termini), ['!', inPill]]);
  };

  const drawPicked = () => {
    if (!isDrawn()) return;
    const { lineId, stationIds } = picked;
    const lines = lineId ? [lineId] : linesThrough(stationIds);
    const lit = (dimmed: number): ExpressionSpecification | number =>
      lines ? ['case', ['in', ['get', 'id'], ['literal', lines]], 1, dimmed] : 1;
    map.setPaintProperty('metra-lines', 'line-opacity', lit(0.2));
    map.setPaintProperty('cta-lines', 'line-opacity', ctaOpacity(lit(0.2)));
    map.setPaintProperty('metra-line-names', 'text-opacity', lit(0.25));
    // Stations on other lines fall back with them
    const litStations: ExpressionSpecification | number = lines
      ? ['case', ['any', ...lines.map((id) => ['in', ` ${id} `, ['get', 'lines']] as ExpressionSpecification)], 1, 0.3]
      : 1;
    for (const on of ['metra', 'cta']) {
      map.setPaintProperty(`${on}-stations`, 'circle-opacity', litStations);
      map.setPaintProperty(`${on}-stations`, 'circle-stroke-opacity', litStations);
      map.setPaintProperty(`${on}-station-names`, 'text-opacity', litStations);
    }
    map.setFilter('metra-marked', ['in', ['get', 'id'], ['literal', [...stationIds]]]);
    drawNames();
    const litTrains: ExpressionSpecification | number = lines
      ? ['case', ['any', ['get', 'active'], ['in', ['get', 'route'], ['literal', lines]]], 1, 0.25]
      : 1;
    map.setPaintProperty('metra-trains', 'icon-opacity', litTrains);
  };

  const drawTripStops = () => {
    if (!isDrawn()) return;
    const { stops } = tripStops;
    const color = tripStops.color && mapColor(tripStops.color, theme);
    sourceOf('metra-trip').setData({
      type: 'FeatureCollection',
      features: stops.flatMap(({ id, passed }) => {
        const station = stationById(id);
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

  // Dots are small, so they're caught from further out, and further still by a finger
  const reach = window.matchMedia('(pointer: coarse)').matches ? 24 : 16;

  type Found = { train: RunningTrain } | { stopId: string; onDot: boolean };
  const under = (point: { x: number; y: number }): Found | null => {
    if (!isDrawn()) return null;
    const { x, y } = point;
    const labelAt = (...layers: string[]) => map.queryRenderedFeatures([x, y], { layers })[0]?.properties;
    const trainOf = (key: unknown) => trains.find((t) => keyOf(t) === key);

    // Trains are drawn on top, so on one is on it, whatever station it's at
    const drawn = map.queryRenderedFeatures(
      [
        [x - reach, y - reach],
        [x + reach, y + reach],
      ],
      { layers: ['metra-trains', 'metra-marked', 'metra-hovered', 'metra-stations', 'cta-stations'] }
    );
    const dots = drawn.flatMap(({ layer, properties }) => {
      const train = layer.id === 'metra-trains' ? trainOf(properties.key) : undefined;
      const station = train ? undefined : stationById(String(properties.id));
      const at: Point | undefined = train ? shown.get(keyOf(train)) : station && [station.lon, station.lat];
      if (!at) return [];
      const { x: dotX, y: dotY } = map.project(at);
      const found: Found = train ? { train } : { stopId: String(properties.id), onDot: true };
      return [{ x: dotX, y: dotY, found }];
    });
    const dot = nearest(point, dots.filter((d) => 'train' in d.found), 9) ?? nearest(point, dots, reach);
    if (dot) return dot.found;

    const pill = labelAt('metra-hovered-name', 'metra-marked-names');
    if (pill) return { stopId: String(pill.id), onDot: true };
    // A name by itself is already readable, so only its dot turns it into a pill
    const name = labelAt('metra-termini', 'metra-station-names', 'cta-station-names');
    return name ? { stopId: String(name.id), onDot: false } : null;
  };
  const hover = (found: Found | null) => {
    const train = found && 'train' in found ? found.train : null;
    const at = train && shown.get(keyOf(train));
    if (at) {
      const { x, y } = map.project(at);
      events.onHover({ x, y, train });
    } else events.onHover(null);
    const station = found && 'stopId' in found && found.onDot ? found.stopId : null;
    if (station === hovered) return;
    hovered = station;
    drawNames();
  };

  map.on('mousemove', ({ point }) => {
    const found = under(point);
    map.getCanvas().style.cursor = found ? 'pointer' : '';
    hover(found);
  });
  map.on('mouseout', () => hover(null));
  map.on('movestart', () => hover(null));
  map.on('click', ({ point }) => {
    const found = under(point);
    if (!found) return;
    if ('train' in found) events.onSelectTrain(found.train);
    else events.onSelectStation(found.stopId);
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
    setTrains(next, open) {
      trains = next;
      openRun = open;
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
      const points = stationIds.flatMap((id) => stationById(id) ?? []);
      if (points.length === 0) {
        map.fitBounds(network.bounds, { padding, absolutePadding: true, duration: cameraDuration(800) });
        return;
      }
      const lons = points.map(({ lon }) => lon);
      const lats = points.map(({ lat }) => lat);
      map.fitBounds(
        [
          [Math.min(...lons), Math.min(...lats)],
          [Math.max(...lons), Math.max(...lats)],
        ],
        // The padding left from riding along with a train is replaced, not added to
        { padding, absolutePadding: true, maxZoom: points.length > 1 ? 12 : isL(stationIds[0]) ? 13 : 10.5, duration: cameraDuration(800) }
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
