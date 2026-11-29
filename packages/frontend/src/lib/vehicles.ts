/** Helpers for the trains running now */

import { trainNumber } from '@/lib/trainInfo';
import type { Vehicle } from '@/hooks/useVehicles';

/** The number riders know a train by */
export const numberOf = (v: Vehicle) => v.trip.short_name ?? trainNumber(v.trip.trip_id) ?? '';

/** Whether a running train matches what's typed: its number, line or destination */
export const trainMatches = (v: Vehicle, query: string) => {
  const q = query.trim().toLowerCase();
  return (
    !q ||
    [numberOf(v), v.route.route_id, v.route.long_name, v.trip.headsign, v.trip.destination.name].some((f) =>
      f?.toLowerCase().includes(q)
    )
  );
};

/** By line, then by train number */
export const byLineAndNumber = (a: Vehicle, b: Vehicle) =>
  a.route.route_id.localeCompare(b.route.route_id) ||
  numberOf(a).localeCompare(numberOf(b), undefined, { numeric: true });

/** Mornings (4 AM to noon) lean toward downtown; afternoons, evenings and late night away from it */
export const defaultInbound = () => {
  const hour = new Date().getHours();
  return hour >= 4 && hour < 12;
};

/** Soonest to reach its last stop first, by Metra's prediction else the schedule */
export const bySoonestArrival = (a: Vehicle, b: Vehicle): number => {
  const at = (v: Vehicle) => Date.parse(v.destination_arrival.realtime.predicted ?? v.destination_arrival.scheduled);
  return at(a) - at(b) || byLineAndNumber(a, b);
};
