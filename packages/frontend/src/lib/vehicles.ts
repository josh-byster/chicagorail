/** Helpers for the trains running now */

import { expected } from '@/lib/liveTime';
import { chicagoHour } from '@/lib/serviceDay';
import type { RunningTrain } from '@/types/transit';

/** The number riders know a train by */
export const numberOf = (v: RunningTrain) => v.train_number ?? '';

/** One day's run of a train: the same trip id runs again every weekday */
export const runKey = (v: Pick<RunningTrain, 'trip_id' | 'service_date'>) => `${v.trip_id}|${v.service_date}`;

/** The running train that is this run of a trip, or whichever run is out while its service date isn't known */
export const findRun = (
  vehicles: readonly RunningTrain[],
  tripId: string | null,
  serviceDate: string | null
): RunningTrain | undefined =>
  vehicles.find((v) => v.trip_id === tripId && (serviceDate === null || v.service_date === serviceDate));

/** Whether a running train matches what's typed: its number, line or destination */
export const trainMatches = (v: RunningTrain, query: string) => {
  const q = query.trim().toLowerCase();
  return (
    !q ||
    [numberOf(v), v.route.route_id, v.route.route_long_name, v.headsign].some((f) =>
      f.toLowerCase().includes(q)
    )
  );
};

/** By line, then by train number */
export const byLineAndNumber = (a: RunningTrain, b: RunningTrain) =>
  a.route.route_id.localeCompare(b.route.route_id) ||
  numberOf(a).localeCompare(numberOf(b), undefined, { numeric: true });

/** Mornings (4 AM to noon) lean toward downtown; afternoons, evenings and late night away from it */
export const defaultInbound = () => {
  const hour = chicagoHour();
  return hour >= 4 && hour < 12;
};

/** Soonest to reach its last stop first, by Metra's prediction else the schedule */
export const bySoonestArrival = (a: RunningTrain, b: RunningTrain): number => {
  const at = (v: RunningTrain) => Date.parse(expected(v.arrives));
  return at(a) - at(b) || byLineAndNumber(a, b);
};
