/** How the map is drawn: a basemap pared back to land and water, with Metra on top */

import type { ExpressionSpecification, Map as MapLibre } from 'maplibre-gl';
import { cta, isL, withoutLines } from './cta';
import { forPill, lies, PLACEMENT } from './labels';
import { network } from './network';
import { GROUND, INK, mapColor, nameColor, type MapTheme } from './palette';
import { DETAIL, DRAWN_LINES } from './track';
import { CTA_FROM, CTA_IN, type TrainLayer } from './trainLayer';

export const STYLE = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};
/** Pills that name a station */
const PILL = {
  light: { fill: '#ffffff', edge: 'rgba(0, 0, 0, 0.1)' },
  dark: { fill: '#38383b', edge: '#38383b' },
};
/**
 * The site's own Inter, which MapLibre draws itself because `addMetraLayers` turns the basemap's
 * font files off. It reads the weight from the first name; the second is the font the page has loaded.
 */
const FONT = ['Inter Medium', 'Inter Variable'];
const FONT_BOLD = ['Inter Semibold', 'Inter Variable'];
const LIES = new Map([
  ...lies(network.stations, network.lines),
  ...lies(cta.stations, cta.lines.map(({ id }) => ({ id, shapes: cta.tracks.filter((t) => t.lines.includes(id)).map((t) => t.path) }))),
]);
/** How the track runs past a station */
export const lieAt = (stationId: string) => LIES.get(stationId);
/** Puts each station's name on the side its track leaves clear */
const besideTrack = (placed = (lie: keyof typeof PLACEMENT) => PLACEMENT[lie]) =>
  [
    'match',
    ['get', 'track'],
    ...(['level', 'climbing', 'falling'] as const).flatMap((lie) => [lie, ['literal', placed(lie)]]),
    ['literal', placed('steep')],
  ] as unknown as ExpressionSpecification;
/** Towns with a station of the same name: once stations are named, the map would say it twice */
const STATION_TOWNS = network.stations.map((s) => s.name);

/** How far apart lines that share track are, at zooms 8 and 14 */
const LANE = [1.2, 4.4] as const;
/** Which stations a layer is about */
export const ON_METRA: ExpressionSpecification = ['!', ['get', 'cta']];
/**
 * How strongly something is drawn: in full while it's being asked about, else back at `least`. The map
 * eases each line and station between the two through its `lit` state, which is 1 until it's told otherwise.
 */
const lit = (least: number): ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['number', ['feature-state', 'lit'], 1],
  0,
  least,
  1,
  1,
];
/** How far what isn't being asked about falls back */
export const BACK = { line: 0.2, train: 0.25 };
/** The L fades in with zoom */
const ctaOpacity = (lit: ExpressionSpecification | number = 1): ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['zoom'],
  CTA_FROM,
  0,
  CTA_FROM + CTA_IN,
  lit,
];
export const ON_CTA: ExpressionSpecification = ['get', 'cta'] as unknown as ExpressionSpecification;

/** Lines leave downtown to the north and west above this, to the south below it */
const DOWNTOWN_LAT = 41.7;

const AT_THIS_ZOOM = [
  '==',
  ['get', 'zoom'],
  ['step', ['zoom'], DETAIL[0].zoom, ...DETAIL.slice(1).flatMap(({ zoom }) => [zoom, zoom])],
] as unknown as ExpressionSpecification;

/** An empty pill that stretches sideways around whatever text is put in it */
function pillImage({ fill, edge }: { fill: string; edge: string }) {
  const ratio = 2;
  const [width, height] = [28 * ratio, 20 * ratio];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.beginPath();
  ctx.roundRect(1, 1, width - 2, height - 2, height / 2 - 1);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = edge;
  ctx.stroke();
  return {
    image: ctx.getImageData(0, 0, width, height),
    options: {
      pixelRatio: ratio,
      stretchX: [[height / 2, width - height / 2]] as [number, number][],
      // Room for the text: clear of the round ends, and the pill's full height
      content: [8 * ratio, 4 * ratio, width - 8 * ratio, height - 4 * ratio] as [number, number, number, number],
    },
  };
}

/** Flat colours for the pared-back basemap */
const FLAT = {
  light: { land: GROUND.light, water: '#d3dce2', road: '#f8f8f8', farRoad: '#f1f2f2', label: '#7f8085' },
  dark: { land: GROUND.dark, water: '#101316', road: '#28282b', farRoad: '#202023', label: '#828288' },
};

/** Town names worth keeping, and streets more finely the closer you are */
// Positron names them label_*, the dark style place_*
const KEEP_LABELS = new Set([
  'label_town',
  'label_city',
  'label_city_capital',
  'place_town',
  'place_city',
  'place_city_large',
]);
/** The rest wait until the map is closer than the whole network, whose own ends are named */
const BIG_CITIES = new Set(['label_city_capital', 'place_city_large']);
const STREETS = new Map([
  ['highway_motorway_inner', 7],
  ['highway_major_inner', 11],
  ['highway_minor', 13],
]);

/**
 * Strip the basemap down to flat land, water and a few town names, so the
 * Metra lines are the picture: faint roads, but no county lines, shields, landuse or buildings.
 */
function flatten(map: MapLibre, theme: MapTheme) {
  const c = FLAT[theme];
  for (const layer of map.getStyle().layers) {
    const { id } = layer;
    if (id.startsWith('metra-')) continue;
    if (id === 'background') map.setPaintProperty(id, 'background-color', c.land);
    else if (id === 'water') {
      map.setPaintProperty(id, 'fill-color', c.water);
      // Lakes only: rivers and ponds are specks and scratches at this scale
      map.setFilter(id, ['in', ['get', 'class'], ['literal', ['lake', 'ocean']]]);
    }
    else if (STREETS.has(id)) {
      map.setLayerZoomRange(id, STREETS.get(id)!, 24);
      map.setPaintProperty(id, 'line-color', ['interpolate', ['linear'], ['zoom'], 8.5, c.farRoad, 11, c.road]);
    } else if (KEEP_LABELS.has(id)) {
      if (!BIG_CITIES.has(id)) map.setLayerZoomRange(id, 9.5, 24);
      else {
        // Beside downtown, over the lake, not under the trains there
        map.setLayoutProperty(id, 'text-anchor', 'left');
        map.setLayoutProperty(id, 'text-offset', [1.4, 0]);
      }
      map.setLayoutProperty(id, 'text-font', FONT);
      map.setLayoutProperty(id, 'text-transform', 'none');
      map.setLayoutProperty(id, 'text-size', BIG_CITIES.has(id) ? 13 : 11);
      const kept = map.getFilter(id) as ExpressionSpecification;
      // Filters only see whole zoom levels, so this starts just before the stations' names do
      const isStation = ['in', ['get', 'name'], ['literal', STATION_TOWNS]] as ExpressionSpecification;
      if (!BIG_CITIES.has(id)) map.setFilter(id, ['all', kept, ['step', ['zoom'], true, 10, ['!', isStation]]]);
      map.setPaintProperty(id, 'text-color', c.label);
      map.setPaintProperty(id, 'text-halo-color', c.land);
      map.setPaintProperty(id, 'text-halo-width', 1.5);
    } else map.setLayoutProperty(id, 'visibility', 'none');
  }
}

/** Metra's lines, stations and trains, over a freshly loaded basemap */
export function addMetraLayers(map: MapLibre, theme: MapTheme, trainLayer: TrainLayer): void {
  const ink = INK[theme];
  const ground = GROUND[theme];
  if (!map.hasImage('train-room')) map.addImage('train-room', { width: 16, height: 16, data: new Uint8Array(16 * 16 * 4) });

  const pill = pillImage(PILL[theme]);
  if (map.hasImage('metra-pill')) map.removeImage('metra-pill');
  map.addImage('metra-pill', pill.image, pill.options);

  map.addSource('metra-lines', {
    type: 'geojson',
    promoteId: 'id',
    tolerance: 0.1,
    data: {
      type: 'FeatureCollection',
      features: DRAWN_LINES.map(({ line, zoom, shapes }) => ({
        type: 'Feature',
        properties: { id: line.id, name: line.name, color: mapColor(line.color, theme), nameColor: nameColor(line.color, theme), zoom },
        geometry: { type: 'MultiLineString', coordinates: shapes },
      })),
    },
  });
  map.addSource('metra-stations', {
    type: 'geojson',
    promoteId: 'id',
    data: {
      type: 'FeatureCollection',
      features: [...network.stations, ...cta.stations].map((s) => ({
        type: 'Feature',
        properties: { id: s.id, cta: isL(s.id), name: withoutLines(s.name), south: s.lat < DOWNTOWN_LAT, track: LIES.get(s.id), lines: ` ${s.lines.join(' ')} ` },
        geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
      })),
    },
  });
  map.addSource('cta-lines', {
    type: 'geojson',
    promoteId: 'id',
    tolerance: 0.1,
    data: {
      type: 'FeatureCollection',
      features: [
        ...cta.tracks.map(({ lines, path }) => ({
          type: 'Feature' as const,
          properties: { lanes: lines.length },
          geometry: { type: 'LineString' as const, coordinates: path },
        })),
        ...cta.lanes.map(({ line, path, place }) => ({
          type: 'Feature' as const,
          properties: { id: line.id, name: line.name, color: mapColor(line.color, theme), place },
          geometry: { type: 'LineString' as const, coordinates: path },
        })),
      ],
    },
  });
  map.addSource('train-room', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addSource('metra-trip', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

  map.setGlyphs(null);
  flatten(map, theme);
  // Lines and stations go under the basemap's place names; trains and our own labels on top
  // (the dark basemap has labels among its roads too, so past the last thing that isn't one)
  const base = map.getStyle().layers;
  const under = base[base.map((l) => l.type !== 'symbol').lastIndexOf(true) + 1]?.id;
  const width = (z8: number, z14: number) =>
    ['interpolate', ['exponential', 1.5], ['zoom'], 8, z8, 14, z14] as ExpressionSpecification;

  // The L, thinner than Metra and under it. Lines that share track run side by side.
  /** A width per lane, by zoom */
  const perLane = (lanes: ExpressionSpecification, z8: number, z14: number, more = 0) =>
    [
      'interpolate',
      ['exponential', 1.5],
      ['zoom'],
      8,
      ['+', ['*', lanes, z8], more],
      14,
      ['+', ['*', lanes, z14], more],
    ] as unknown as ExpressionSpecification;
  map.addLayer(
    {
      id: 'cta-casing',
      type: 'line',
      source: 'cta-lines',
      filter: ['has', 'lanes'],
      minzoom: CTA_FROM,
      layout: { 'line-join': 'round' },
      paint: { 'line-color': ground, 'line-width': perLane(['get', 'lanes'], ...LANE, 2), 'line-opacity': ctaOpacity() },
    },
    under
  );
  map.addLayer(
    {
      id: 'cta-lines',
      type: 'line',
      source: 'cta-lines',
      filter: ['has', 'place'],
      minzoom: CTA_FROM,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': width(1.1, 3.4), 'line-offset': perLane(['get', 'place'], ...LANE), 'line-opacity': ctaOpacity(lit(BACK.line)) },
    },
    under
  );
  map.addLayer(
    {
      id: 'metra-casing',
      type: 'line',
      source: 'metra-lines',
      filter: AT_THIS_ZOOM,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ground, 'line-width': width(4.6, 10) },
    },
    under
  );
  map.addLayer(
    {
      id: 'metra-lines',
      type: 'line',
      source: 'metra-lines',
      filter: AT_THIS_ZOOM,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': width(2.4, 5.5), 'line-opacity': lit(BACK.line) },
    },
    under
  );
  map.addLayer({
    id: 'metra-line-names',
    type: 'symbol',
    source: 'metra-lines',
    filter: AT_THIS_ZOOM,
    minzoom: 8.5,
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 500,
      'text-field': ['get', 'name'],
      'text-font': FONT_BOLD,
      'text-size': 12,
      'text-offset': [0, -1.1],
    },
    paint: { 'text-color': ['get', 'nameColor'], 'text-halo-color': ground, 'text-halo-width': 2, 'text-opacity': lit(0.25) },
  });
  map.addLayer(
    {
      id: 'cta-stations',
      type: 'circle',
      source: 'metra-stations',
      filter: ON_CTA,
      minzoom: 11,
      paint: {
        'circle-radius': width(1, 3.4),
        'circle-color': ground,
        'circle-stroke-color': theme === 'dark' ? '#a8a8ad' : '#4a4a50',
        'circle-stroke-width': width(0.8, 1.5),
        'circle-opacity': lit(0.3),
        'circle-stroke-opacity': lit(0.3),
      },
    },
    under
  );
  map.addLayer(
    {
      id: 'metra-stations',
      type: 'circle',
      source: 'metra-stations',
      filter: ON_METRA,
      minzoom: 9.5,
      paint: {
        'circle-radius': width(1.8, 4.5),
        'circle-color': ground,
        'circle-stroke-color': theme === 'dark' ? '#a8a8ad' : '#4a4a50',
        'circle-stroke-width': width(1, 1.8),
        'circle-opacity': lit(0.3),
        'circle-stroke-opacity': lit(0.3),
      },
    },
    under
  );
  // Below Metra's names, which get the room first
  map.addLayer({
    id: 'cta-station-names',
    type: 'symbol',
    source: 'metra-stations',
    filter: ON_CTA,
    minzoom: 12.25,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': FONT,
      'text-size': ['interpolate', ['linear'], ['zoom'], 12.25, 10.5, 15, 12.5],
      'text-variable-anchor-offset': besideTrack(),
      'text-justify': 'auto',
    },
    paint: { 'text-color': theme === 'dark' ? '#b4b4ba' : '#55555b', 'text-halo-color': ground, 'text-halo-width': 1.6, 'text-opacity': lit(0.3) },
  });
  map.addLayer({
    id: 'metra-station-names',
    type: 'symbol',
    source: 'metra-stations',
    filter: ON_METRA,
    minzoom: 10.5,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': FONT,
      'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 11, 14, 13],
      'text-variable-anchor-offset': besideTrack(),
      'text-justify': 'auto',
    },
    paint: { 'text-color': ink, 'text-halo-color': ground, 'text-halo-width': 1.6, 'text-opacity': lit(0.3) },
  });
  /** A station's name in a pill just above it */
  const pillLayer = (id: string) => ({
    id,
    type: 'symbol' as const,
    source: 'metra-stations',
    filter: ['in', ['get', 'id'], ['literal', []]] as ExpressionSpecification,
    layout: {
      'icon-image': 'metra-pill',
      'icon-text-fit': 'both' as const,
      'text-field': ['get', 'name'] as ExpressionSpecification,
      'text-font': FONT_BOLD,
      'text-size': 11,
      'text-max-width': 30,
      'text-anchor': 'bottom' as const,
      'text-offset': [0, -1.3] as [number, number],
    },
    paint: { 'text-color': ink },
  });
  // Where lines end, until every station has its name: plain text, past the end so it's clear of the line
  map.addLayer({
    id: 'metra-termini',
    type: 'symbol',
    source: 'metra-stations',
    maxzoom: 10.5,
    filter: ['in', ['get', 'id'], ['literal', []]],
    layout: {
      'text-field': ['get', 'name'],
      'text-font': FONT,
      'text-size': 12,
      'text-anchor': ['case', ['get', 'south'], 'top', 'bottom'],
      'text-offset': ['case', ['get', 'south'], ['literal', [0, 0.6]], ['literal', [0, -0.6]]],
    },
    paint: { 'text-color': theme === 'dark' ? '#b4b4ba' : '#55555b', 'text-halo-color': ground, 'text-halo-width': 1.5 },
  });
  map.addLayer({
    id: 'metra-marked',
    type: 'circle',
    source: 'metra-stations',
    filter: ['in', ['get', 'id'], ['literal', []]],
    paint: { 'circle-radius': 7, 'circle-color': ground, 'circle-stroke-color': ink, 'circle-stroke-width': 3.5 },
  });
  // The open train's stops are named before any other station
  map.addLayer({
    id: 'metra-trip-names',
    type: 'symbol',
    source: 'metra-trip',
    layout: {
      'text-field': ['get', 'name'],
      'text-font': FONT_BOLD,
      'text-size': 12.5,
      'text-variable-anchor-offset': besideTrack(),
      'text-justify': 'auto',
    },
    paint: { 'text-color': ink, 'text-halo-color': ground, 'text-halo-width': 1.8 },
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
  // Nothing to see: the room trains take up, so that names around them move over or wait
  map.addLayer({
    id: 'train-room',
    type: 'symbol',
    source: 'train-room',
    layout: {
      'icon-image': 'train-room',
      'icon-size': ['get', 'size'],
      'icon-allow-overlap': true,
      'icon-padding': 0,
    },
  });
  map.addLayer(trainLayer);
  // The station under the pointer: a bigger dot, and its name turned into a pill where it stood
  map.addLayer(
    {
      id: 'metra-hovered',
      type: 'circle',
      source: 'metra-stations',
      filter: ['in', ['get', 'id'], ['literal', []]],
      paint: { 'circle-radius': 5, 'circle-color': ground, 'circle-stroke-color': ink, 'circle-stroke-width': 2.5 },
    },
    'metra-marked'
  );
  map.addLayer({
    ...pillLayer('metra-hovered-name'),
    layout: {
      ...pillLayer('').layout,
      // Takes the place of the pill's usual anchor and offset
      'text-variable-anchor-offset': besideTrack((lie) => forPill(PLACEMENT[lie])),
      'icon-allow-overlap': true,
      'text-allow-overlap': true,
    },
  });
  // The stations being asked about are named at any zoom, over everything
  const marked = pillLayer('metra-marked-names');
  map.addLayer({ ...marked, layout: { ...marked.layout, 'icon-allow-overlap': true, 'text-allow-overlap': true } });
}
