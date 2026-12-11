/** How the map is drawn: a basemap pared back to land and water, with Metra on top */

import type { ExpressionSpecification, Map as MapLibre } from 'maplibre-gl';
import { network } from './network';

export type MapTheme = 'light' | 'dark';

export const STYLE = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};
const INK = { light: '#18181b', dark: '#f4f4f5' };
const GROUND = { light: '#f3f1ec', dark: '#16171a' };
const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];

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
function flatten(map: MapLibre, theme: MapTheme) {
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
export const trainImageId = (color: string) => `metra-train-${color.replace('#', '').toUpperCase()}`;

/** Metra's lines, stations and trains, over a freshly loaded basemap */
export function addMetraLayers(map: MapLibre, theme: MapTheme): void {
  const ink = INK[theme];
  const ground = GROUND[theme];
  for (const color of new Set([...network.lines.map((l) => l.color), '#71717A'])) {
    const id = trainImageId(color);
    if (map.hasImage(id)) map.removeImage(id);
    const { image, pixelRatio } = trainImage(color);
    map.addImage(id, image, { pixelRatio });
  }

  map.addSource('metra-lines', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: network.lines.map((l) => ({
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
      features: network.stations.map((s) => ({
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
    ['interpolate', ['exponential', 1.5], ['zoom'], 8, z8, 14, z14] as ExpressionSpecification;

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
}
