import type { QueryClient } from '@tanstack/react-query';
import type { FindDirectTripsResponse, Route, RunningTrain, StationBoardResponse } from '@/types/transit';

export interface KnownTrain {
  route: Route;
  goingTo: string;
  /** Null when what listed it didn't say */
  number: string | null;
}

/**
 * What whatever listed a train already said about it, so opening one says which
 * train it is at once and only its times are waited for. A station's board
 * doesn't know numbers, so the others are asked first.
 */
export function knownTrain(client: QueryClient, tripId: string): KnownTrain | null {
  const answers = <T>(key: string) => client.getQueriesData<T>({ queryKey: [key] }).flatMap(([, data]) => data ?? []);
  const listed = [
    ...answers<RunningTrain[]>('running-trains').flat(),
    ...answers<FindDirectTripsResponse>('direct-trips').flatMap((a) => a.trips),
    ...answers<FindDirectTripsResponse>('direct-trips-underway').flatMap((a) => a.trips),
  ].find((t) => t.trip_id === tripId);
  if (listed) {
    return { route: listed.route, goingTo: 'headsign' in listed ? listed.headsign : listed.trip_headsign, number: listed.train_number };
  }
  const row = answers<StationBoardResponse>('board')
    .flatMap((a) => a.rows)
    .find((r) => r.tripId === tripId);
  return row ? { route: row.route, goingTo: row.place, number: null } : null;
}
