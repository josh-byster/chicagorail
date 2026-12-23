/**
 * What the lists on this page already said about a train: enough to name it while its stops are fetched.
 * Only what the timetable fixes, never how it's running, which could be old.
 */

import type { QueryClient } from '@tanstack/react-query';
import type { FindDirectTripsResponse, Route, RunningTrain, StationBoardResponse } from '@/types/transit';

export interface KnownTrain {
  number: string | null;
  route: Route;
  headsign: string;
}

export function knownTrain(client: QueryClient, tripId: string): KnownTrain | null {
  const lists = <T>(key: string) => client.getQueriesData<T>({ queryKey: [key] }).flatMap(([, data]) => (data ? [data] : []));

  const running = lists<RunningTrain[]>('running-trains').flat().find((train) => train.trip_id === tripId);
  if (running) return { number: running.train_number, route: running.route, headsign: running.headsign };

  const trip = [...lists<FindDirectTripsResponse>('direct-trips'), ...lists<FindDirectTripsResponse>('direct-trips-underway')]
    .flatMap(({ trips }) => trips)
    .find((train) => train.trip_id === tripId);
  if (trip) return { number: trip.train_number, route: trip.route, headsign: trip.trip_headsign };

  const row = lists<StationBoardResponse>('board')
    .flatMap(({ rows }) => rows)
    .find((train) => train.tripId === tripId);
  return row ? { number: row.trainNumber, route: row.route, headsign: row.place } : null;
}
