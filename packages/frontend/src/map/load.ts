/**
 * Getting the map: its code is as big as the rest of the site, so it comes separately, and then its worker
 * and the basemap's outline. One after another they'd be a second or more apart on a phone, so `loadAhead`
 * asks for them all at once, while the page is still being drawn.
 */

import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { MapTheme } from './palette';

export { workerUrl };

export const STYLE = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};
/** What both styles say their tiles are listed in */
const TILES = 'https://tiles.openfreemap.org/planet';

export const loadMap = () => import('@/components/LiveMap');

/** Into the browser's cache, for the map to find there. Not having them ready is no trouble. */
export function loadAhead(theme: MapTheme): void {
  loadMap().catch(() => {});
  for (const url of [STYLE[theme], TILES, workerUrl]) {
    fetch(url, { priority: 'low' })
      .then((response) => response.arrayBuffer())
      .catch(() => {});
  }
}
