/**
 * The map itself: MapLibre with Metra drawn on it, and nothing about React.
 *
 * Say what should be on it and it stays that way, through changes of theme.
 * Layers, sources, the camera and gliding trains are all its own business.
 */

import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, GeoJSONSource, LngLatBoundsLike } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { runKey as keyOf } from '@/lib/vehicles';
import type { RunningTrain } from '@/types/transit';
import { kmPerPixel, middleOf, moveMs, zoomAround } from './camera';
import { cta, isL, withoutLines } from './cta';
import { addMetraLayers, BACK, lieAt, ON_CTA, ON_METRA } from './layers';
import { STYLE, workerUrl } from './load';
import { drawAgainIn, easeCamera, headTo, isMoving, resting, valueOf, type Tween } from './motion';
import { nearest } from './nearest';
import { network } from './network';
import { mapColor, type MapTheme } from './palette';
import { pointsBetween, type Point } from './rail';
import { linesThrough, stationById } from './stations';
import { detailAt, trackOf } from './track';
import { createTrainLayer, CTA_FROM, scaleAt } from './trainLayer';
import { createFleet, type Pose } from './trains';

// Vite bundles MapLibre away from its worker, so say where the worker is
maplibregl.setWorkerUrl(workerUrl);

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

/** What the camera is on: a train, which it rides along with, or stations, or without any the whole network */
export type Target =
  | { train: RunningTrain; /** Stations to keep in sight around it, when they're known */ around: readonly string[] }
  | { stationIds: readonly string[] };

export interface MetraMap {
  setTheme(theme: MapTheme): void;
  /** The trains to draw, gliding along their track from where they were; the open one (by `runKey`) is ringed */
  setTrains(trains: readonly RunningTrain[], openRun: string | null): void;
  /** Mark these stations, and pick out a line: the open train's, else the ones through them */
  setPicked(stationIds: readonly string[], lineId: string | null): void;
  /** The open train's stops, the passed ones filled in */
  setTripStops(stops: readonly { id: string; passed: boolean }[], color: string): void;
  /**
   * Show something in the part of the map the padding leaves clear. Asked again for the same thing, it only
   * makes up for new padding, and not once someone has moved the map themselves.
   */
  frame(target: Target, padding: Padding): void;
  /** Catch up with the open train again */
  followAgain(): void;
  remove(): void;
}

/** Tall enough that a phone can show the whole network in the part its sheet leaves */
const MAX_BOUNDS: LngLatBoundsLike = [
  [network.bounds[0][0] - 1.6, network.bounds[0][1] - 3],
  [network.bounds[1][0] + 1.6, network.bounds[1][1] + 1.5],
];

/** How long lines take to fall back, and stand out again */
const FALL_BACK_MS = 420;
const MARK_MS = 480;
/** The mark on a station being asked about, and how much bigger it is as it closes in */
const MARK = { radius: 7, from: 14 };
/** How close, and how far, the camera goes to have the stops around a train in view */
const TRAIN_ZOOM = { min: 10, max: 12.75, maxOnL: 13.5 };
/** Coming back to a page left in the background, trains are just where they are now */
const CATCH_UP_MS = 3_000;
/** Map credits have to be readable at first; after this they fold into their button */
const CREDITS_MS = 6_000;

/** How far trains go, and how long it is at least, before names move out of their way again */
const ROOM = { px: 7, ms: 1_500 };

const isOnL = (train: RunningTrain) => cta.lineById.has(train.route.route_id);
const asPosition = ([lon, lat]: Point): [number, number] => [lon, lat];
const prefersStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The two stations of its line closest to a train, for when its own stops aren't known yet */
function stopsBeside(lineId: string, [lon, lat]: Point): Point[] {
  return [...network.stations, ...cta.stations]
    .filter(({ lines }) => lines.includes(lineId))
    .map((s) => ({ point: [s.lon, s.lat] as const, off: Math.hypot((s.lon - lon) * 0.75, s.lat - lat) }))
    .sort((a, b) => a.off - b.off)
    .slice(0, 2)
    .map(({ point }) => point);
}

export function createMetraMap(container: HTMLElement, initialTheme: MapTheme, events: MapEvents): MetraMap {
  let theme = initialTheme;
  let openRun: string | null = null;
  let picked: { stationIds: readonly string[]; lineId: string | null } = { stationIds: [], lineId: null };
  let tripStops: { stops: readonly { id: string; passed: boolean }[]; color: string } = { stops: [], color: '' };
  const fleet = createFleet(keyOf, trackOf);
  const trainLayer = createTrainLayer('trains', initialTheme);
  /** The trains as last drawn */
  let poses: Pose[] = [];
  /** When names on the map next make room for where trains have got to */
  let makeRoomAt = 0;
  /** How much each line stands out, 0 to 1, for those that aren't simply all the way */
  const lit = new Map<string, Tween>();
  /** The mark on the chosen stations, closing in on them */
  let mark: Tween = resting(1);
  /** The next drawing of whatever moves: one loop, asleep when nothing does */
  let nextFrame = 0;
  let nextWait: ReturnType<typeof setTimeout> | undefined;
  let catchingUpUntil = 0;
  /** What the pointer is on: a train, or a station's dot */
  let hoveredTrain: string | null = null;
  let hovered: string | null = null;
  /** The camera rides along with the open train until someone drags the map */
  let following = false;
  /** Set while the camera is only keeping up with the train, which nobody asked for */
  let riding = false;
  /** What's framed, and whether someone has moved the map since */
  let framed: { key: string; moved: boolean } | null = null;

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
  const isDrawn = () => map.getLayer('trains') !== undefined;
  const sourceOf = (id: string) => map.getSource(id) as GeoJSONSource;
  const openPoint = () => (openRun === null ? undefined : fleet.pointOf(openRun));

  const follow = (on: boolean) => {
    following = on;
    // Zooming keeps the train in the middle
    map.scrollZoom.disable(); // it ignores new options otherwise
    map.scrollZoom.enable(on ? { around: 'center' } : undefined);
    map.touchZoomRotate.enable(on ? { around: 'center' } : undefined);
    map.touchZoomRotate.disableRotation();
    events.onDetached(false);
  };

  // --- Drawing -------------------------------------------------------------

  const instantly = (now: number) => prefersStill() || document.hidden || now < catchingUpUntil;

  const litness = (line: string, now: number) => {
    const tween = lit.get(line);
    return tween ? valueOf(tween, now) : 1;
  };

  /** Everything that moves, as it is at this moment */
  const draw = (now: number) => {
    poses = fleet
      .poses(now, detailAt(map.getZoom()))
      // Metra's over the L's, and the open one over all
      .sort((a, b) => a.open - b.open || Number(isOnL(b.train)) - Number(isOnL(a.train)));
    trainLayer.show(
      poses.map(({ train, point, size, open }) => ({
        point,
        size,
        open,
        color: `#${train.route.route_color}`,
        onL: isOnL(train),
        opacity: Math.max(open, BACK.train + (1 - BACK.train) * litness(train.route.route_id, now)),
      }))
    );

    // The tooltip and the camera go along with their trains
    if (hoveredTrain) showTip(hoveredTrain);
    const at = openPoint();
    if (following && at && !map.isMoving()) {
      const [here, there] = [map.project(map.getCenter()), map.project(asPosition(at))];
      const off = Math.hypot(here.x - there.x, here.y - there.y);
      riding = true;
      if (off > 0.05 && off < 6) map.jumpTo({ center: asPosition(at) });
      else if (off >= 6) map.easeTo({ center: asPosition(at), duration: 400, easing: easeCamera });
      riding = false;
    }
  };

  /** Every change of this has every name on the map placed again, so it's asked for only once trains have moved past some */
  const makeRoom = (now: number, pxPerMs: number) => {
    makeRoomAt = now + Math.max(ROOM.ms, ROOM.px / Math.max(pxPerMs, 1e-9));
    const zoom = map.getZoom();
    sourceOf('train-room').setData({
      type: 'FeatureCollection',
      features: poses
        .filter(({ train, open }) => open > 0 || !isOnL(train) || zoom >= CTA_FROM)
        .map(({ train, point, open }) => ({
          type: 'Feature' as const,
          // The image is 16 px, a tile 17 and a ring 43
          properties: { size: open > 0 ? 2.6 : scaleAt(zoom, isOnL(train)) * 1.06 },
          geometry: { type: 'Point' as const, coordinates: asPosition(point) },
        })),
    });
  };

  const drawLit = (now: number) => {
    const standing = (lines: readonly string[]) => ({ lit: Math.max(0, ...lines.map((line) => litness(line, now))) });
    for (const { id } of network.lines) map.setFeatureState({ source: 'metra-lines', id }, standing([id]));
    for (const { id } of cta.lines) map.setFeatureState({ source: 'cta-lines', id }, standing([id]));
    for (const { id, lines } of [...network.stations, ...cta.stations]) {
      map.setFeatureState({ source: 'metra-stations', id }, standing(lines));
    }
  };

  const drawMark = (now: number) => {
    const closed = valueOf(mark, now);
    map.setPaintProperty('metra-marked', 'circle-radius', MARK.radius + MARK.from * (1 - closed));
    map.setPaintProperty('metra-marked', 'circle-stroke-opacity', closed);
    map.setPaintProperty('metra-marked', 'circle-opacity', closed);
  };

  /** What was still changing at the last drawing, and so has its end left to draw */
  let changing = { lit: false, mark: false };
  const frame = (now: number) => {
    nextFrame = 0;
    if (!isDrawn()) return;
    const isLitMoving = [...lit.values()].some((tween) => isMoving(tween, now));
    if (isLitMoving || changing.lit) drawLit(now);
    const isMarkMoving = isMoving(mark, now);
    if (isMarkMoving || changing.mark) drawMark(now);
    changing = { lit: isLitMoving, mark: isMarkMoving };
    draw(now);
    if (document.hidden) return;
    const bounds = map.getBounds();
    const seesL = map.getZoom() >= CTA_FROM;
    const inView = fleet.speed(now, (point, train) => (seesL || !isOnL(train)) && bounds.contains(asPosition(point)));
    const pxPerMs = inView / kmPerPixel(map.getZoom());
    const isChanging = isLitMoving || isMarkMoving || fleet.isChanging(now);
    const isGliding = inView > 0 || fleet.speed(now, () => true) > 0;
    // At the end too, for where they've stopped
    if (now >= makeRoomAt || !(isChanging || isGliding)) makeRoom(now, pxPerMs);
    if (isChanging) nextFrame = requestAnimationFrame(frame);
    // A train crawls a few pixels a second, so most frames would draw the same picture again
    else if (isGliding) nextWait = setTimeout(wake, drawAgainIn(pxPerMs));
  };
  /** Draw on the next frame, and keep going for as long as something moves */
  const wake = () => {
    clearTimeout(nextWait);
    if (!nextFrame) nextFrame = requestAnimationFrame(frame);
  };

  /** Nothing moves in a tab nobody sees, and nothing is made to race when they're back */
  const onVisibility = () => {
    if (document.hidden) {
      clearTimeout(nextWait);
      fleet.settle();
    } else catchingUpUntil = performance.now() + CATCH_UP_MS;
    wake();
  };
  document.addEventListener('visibilitychange', onVisibility);

  /** Marked stations, and the one under the pointer, have their names in pills instead of plain text */
  const drawNames = () => {
    if (!isDrawn()) return;
    const isIn = (ids: readonly string[]): ExpressionSpecification => ['in', ['get', 'id'], ['literal', [...ids]]];
    const marked = picked.stationIds;
    const pointedAt = hovered && !marked.includes(hovered) ? [hovered] : [];
    const inPill = isIn([...marked, ...pointedAt]);
    // Named once: in a pill, else as one of the open train's stops, else as any station
    const named = isIn([...marked, ...pointedAt, ...tripStops.stops.map(({ id }) => id)]);
    map.setFilter('metra-trip-names', ['!', inPill]);
    map.setFilter('metra-marked-names', isIn(marked));
    map.setFilter('metra-hovered', isIn(pointedAt));
    map.setFilter('metra-hovered-name', isIn(pointedAt));
    map.setFilter('metra-station-names', ['all', ON_METRA, ['!', named]]);
    map.setFilter('cta-station-names', ['all', ON_CTA, ['!', named]]);
    map.setFilter('metra-termini', ['all', isIn(network.termini), ['!', named]]);
  };

  const drawPicked = () => {
    if (!isDrawn()) return;
    map.setFilter('metra-marked', ['in', ['get', 'id'], ['literal', [...picked.stationIds]]]);
    drawNames();
  };

  /** Lines not being asked about ease back; the ones that are, forward */
  const standOut = () => {
    const now = performance.now();
    const { lineId, stationIds } = picked;
    const lines = lineId ? [lineId] : linesThrough(stationIds);
    const ms = instantly(now) ? 0 : FALL_BACK_MS;
    for (const { id } of [...network.lines, ...cta.lines]) {
      const to = !lines || lines.includes(id) ? 1 : 0;
      const tween = lit.get(id) ?? resting(1);
      lit.set(id, ms ? headTo(tween, to, now, ms) : resting(to));
    }
    changing.lit = true;
    wake();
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
          properties: { id, name: withoutLines(station.name), track: lieAt(id), passed, color },
          geometry: { type: 'Point' as const, coordinates: [station.lon, station.lat] },
        };
      }),
    });
    drawNames();
  };

  // On top of whichever basemap just loaded
  map.on('style.load', () => {
    if (isDrawn()) return;
    addMetraLayers(map, theme, trainLayer);
    drawPicked();
    drawTripStops();
    changing = { lit: true, mark: true };
    makeRoomAt = 0;
    wake();
  });
  // A phone takes the graphics card back from a page left in the background, and with it everything drawn.
  // MapLibre can't put back a style whose fonts are turned off, so it's laid out afresh.
  map.on('webglcontextrestored', () => map.setStyle(STYLE[theme], { diff: false }));
  // Lines are drawn differently from here, and trains sit on them
  let detail = detailAt(map.getZoom());
  map.on('zoom', () => {
    if (detailAt(map.getZoom()) === detail) return;
    detail = detailAt(map.getZoom());
    wake();
  });
  map.on('moveend', () => {
    if (riding) return;
    makeRoomAt = 0;
    wake();
  });

  // --- The pointer ---------------------------------------------------------

  // Dots are small, so they're caught from further out, and further still by a finger
  const reach = window.matchMedia('(pointer: coarse)').matches ? 24 : 16;

  type Found = { train: RunningTrain } | { stopId: string; onDot: boolean };
  const under = (point: { x: number; y: number }): Found | null => {
    if (!isDrawn()) return null;
    const { x, y } = point;
    const labelAt = (...layers: string[]) => map.queryRenderedFeatures([x, y], { layers })[0]?.properties;
    // Trains are drawn on top, so on one is on it, whatever station it's at
    const zoom = map.getZoom();
    const trainDots = poses
      .filter(({ key, train, open }) => (open > 0 || !isOnL(train) || zoom >= CTA_FROM + 0.4) && fleet.pointOf(key))
      .map(({ train, point: at }) => ({ ...map.project(asPosition(at)), found: { train } }));
    const stationDots = map
      .queryRenderedFeatures(
        [
          [x - reach, y - reach],
          [x + reach, y + reach],
        ],
        { layers: ['metra-marked', 'metra-hovered', 'metra-stations', 'cta-stations'] }
      )
      .flatMap(({ properties }) => {
        const station = stationById(String(properties.id));
        return station ? [{ ...map.project([station.lon, station.lat]), found: { stopId: station.id, onDot: true } }] : [];
      });
    const dot: { found: Found } | null = nearest(point, trainDots, 11) ?? nearest(point, [...trainDots, ...stationDots], reach);
    if (dot) return dot.found;

    const pill = labelAt('metra-hovered-name', 'metra-marked-names');
    if (pill) return { stopId: String(pill.id), onDot: true };
    // A name by itself is already readable, so only its dot turns it into a pill
    const name = labelAt('metra-trip-names', 'metra-termini', 'metra-station-names', 'cta-station-names');
    return name ? { stopId: String(name.id), onDot: false } : null;
  };
  /** The tooltip stands over its train, wherever that has got to */
  const showTip = (key: string) => {
    const pose = poses.find((p) => p.key === key);
    if (pose && fleet.pointOf(key)) {
      const { x, y } = map.project(asPosition(pose.point));
      events.onHover({ x, y, train: pose.train });
    } else events.onHover(null);
  };
  const hover = (found: Found | null) => {
    const key = found && 'train' in found ? keyOf(found.train) : null;
    if (key !== hoveredTrain) {
      hoveredTrain = key;
      const now = performance.now();
      fleet.touch(key, now, instantly(now));
      if (key) showTip(key);
      else events.onHover(null);
      wake();
    }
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
  map.on('movestart', () => {
    if (!riding) hover(null);
  });
  map.on('click', ({ point }) => {
    const found = under(point);
    if (!found) return;
    // It's opening now, and a finger has no way to point elsewhere
    hover(null);
    if ('train' in found) events.onSelectTrain(found.train);
    else events.onSelectStation(found.stopId);
  });
  const onOwnMove = ({ originalEvent }: { originalEvent?: unknown }) => {
    if (originalEvent && framed) framed.moved = true;
  };
  map.on('dragstart', onOwnMove);
  map.on('zoomstart', onOwnMove);
  map.on('dragstart', () => {
    if (!following) return;
    follow(false);
    events.onDetached(true);
  });

  const credits = setTimeout(() => {
    const open = container.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show');
    open?.classList.remove('maplibregl-compact-show');
    open?.removeAttribute('open');
  }, CREDITS_MS);

  // --- The camera ----------------------------------------------------------

  /** Go there: at once the first time, then no slower than it needs to be. Dragging or zooming takes over at any point. */
  const go = (center: Point, zoom: number, padding: Padding, first: boolean) => {
    const to = { center: asPosition(center), zoom, padding };
    if (first || prefersStill()) {
      map.jumpTo(to);
      return;
    }
    const { width, height } = container.getBoundingClientRect();
    const [here, there] = [map.project(map.getCenter()), map.project(to.center)];
    const screens = Math.hypot((there.x - here.x) / width, (there.y - here.y) / height);
    const closer = zoom - map.getZoom();
    // Far off at the same height, the ground would only streak past: rise over it instead
    if (screens > 2.5 && Math.abs(closer) < 1.5) map.flyTo({ ...to, duration: 1000, easing: easeCamera });
    else map.easeTo({ ...to, duration: moveMs(Math.min(screens, 2), closer), easing: easeCamera });
  };

  const windowIn = ({ left, top, right, bottom }: Padding) => ({
    width: Math.max(80, container.clientWidth - left - right),
    height: Math.max(80, container.clientHeight - top - bottom),
  });
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const pointOfStation = (id: string): Point[] => {
    const station = stationById(id);
    return station ? [[station.lon, station.lat]] : [];
  };

  /** What has to be in view for these stations: the track between two as well, or all of Metra for none */
  const groundOf = (stationIds: readonly string[]): Point[] => {
    const points = stationIds.flatMap(pointOfStation);
    if (points.length === 0) return network.bounds;
    if (points.length !== 2) return points;
    const line = linesThrough(stationIds)?.[0];
    return (line && pointsBetween(trackOf(line), points[0], points[1])) || points;
  };

  return {
    setTheme(next) {
      if (next === theme) return;
      theme = next;
      trainLayer.setTheme(theme);
      map.setStyle(STYLE[theme], { diff: false });
    },
    setTrains(next, open) {
      openRun = open;
      const now = performance.now();
      fleet.report(next, now, instantly(now));
      fleet.open(openRun, now, instantly(now));
      if (hoveredTrain && !next.some((train) => keyOf(train) === hoveredTrain)) hover(null);
      wake();
    },
    setPicked(stationIds, lineId) {
      const now = performance.now();
      const isNew = stationIds.some((id) => !picked.stationIds.includes(id));
      picked = { stationIds, lineId };
      if (isNew) mark = instantly(now) ? resting(1) : { from: 0, to: 1, start: now, ms: MARK_MS };
      changing.mark = true;
      // Out of sight before it's put on its new station
      if (isNew && isDrawn()) drawMark(now);
      drawPicked();
      standOut();
    },
    setTripStops(stops, color) {
      tripStops = { stops, color };
      drawTripStops();
    },
    frame(target, padding) {
      const key = 'train' in target ? keyOf(target.train) : target.stationIds.join(',');
      const isAgain = framed?.key === key;
      const first = framed === null;
      if ('train' in target) {
        if (isAgain && !following) return;
        const { train, around } = target;
        const center = fleet.pointOf(key) ?? ([train.position.lon, train.position.lat] as const);
        const stops = around.length > 0 ? around.flatMap(pointOfStation) : stopsBeside(train.route.route_id, center);
        const { min, max, maxOnL } = TRAIN_ZOOM;
        const zoom = clamp(
          zoomAround(center, stops, windowIn(padding)) - 0.25,
          min,
          isOnL(train) ? maxOnL : max
        );
        framed = { key, moved: isAgain && framed!.moved };
        follow(true);
        go(center, framed.moved ? map.getZoom() : zoom, padding, first);
        return;
      }
      if (isAgain && framed!.moved) return;
      framed = { key, moved: false };
      follow(false);
      const { stationIds } = target;
      const points = groundOf(stationIds);
      const center = middleOf(points);
      const closest = points.length > 1 ? 13 : isL(stationIds[0]) ? 13 : 10.75;
      go(center, clamp(zoomAround(center, points, windowIn(padding)), map.getMinZoom(), closest), padding, first);
    },
    followAgain() {
      const at = openPoint();
      if (!at) return;
      follow(true);
      map.easeTo({ center: asPosition(at), zoom: Math.max(map.getZoom(), TRAIN_ZOOM.min), duration: 500, easing: easeCamera });
    },
    remove() {
      cancelAnimationFrame(nextFrame);
      clearTimeout(nextWait);
      clearTimeout(credits);
      document.removeEventListener('visibilitychange', onVisibility);
      map.remove();
    },
  };
}
