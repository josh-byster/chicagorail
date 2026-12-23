/** The stations around a point, closest first */

import { stationById } from '@/map/stations';
import type { Stop } from '@/types/transit';

export interface Point {
  lat: number;
  lon: number;
}
export interface Nearby {
  stop: Stop;
  miles: number;
}

const HOW_MANY = 3;
/** Further than this isn't near, even for a park and ride */
const NEAR_MILES = 25;
const MILES_PER_DEGREE = 69.05;

/** Flat-earth, which over a few miles is right to a few feet */
const milesBetween = (a: Point, b: Point): number =>
  MILES_PER_DEGREE * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180));

export function nearest(stops: readonly Stop[], here: Point): Nearby[] {
  return stops
    .flatMap((stop) => {
      const at = stationById(stop.stop_id);
      return at ? [{ stop, miles: milesBetween(here, at) }] : [];
    })
    .filter(({ miles }) => miles <= NEAR_MILES)
    .sort((a, b) => a.miles - b.miles)
    .slice(0, HOW_MANY);
}

/** "0.4 mi" / "12 mi" */
export const formatMiles = (miles: number): string => `${miles < 9.95 ? Math.max(0.1, miles).toFixed(1) : Math.round(miles)} mi`;

/** By name, with the streets that are only numbers after the rest: few look for "103rd St." first */
export function byName(a: Stop, b: Stop): number {
  const numbered = (stop: Stop) => Number(/^\d/.test(stop.stop_name));
  return numbered(a) - numbered(b) || a.stop_name.localeCompare(b.stop_name, 'en', { numeric: true });
}
