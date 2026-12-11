/**
 * Station search: every way of picking a station finds it the same way.
 */

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from '@/lib/api';
import { searchStations } from '@/lib/stations';
import { queryKeys } from '@/shared/lib';
import { QUERY_CONFIG, APP_CONFIG } from '@/config';
import geoData from '@/map/geo.json';
import type { Stop } from '@/types/transit';

/** The map's own stations: searchable before the API answers, or if it doesn't */
const BUNDLED: Stop[] = (geoData as unknown as { stations: Array<{ id: string; name: string }> }).stations.map(
  ({ id, name }) => ({ stop_id: id, stop_name: name, stop_desc: '', also_known_as: [] })
);

/** Every station */
export function useStations(): Stop[] {
  const { data } = useQuery({
    queryKey: queryKeys.stops.list(),
    queryFn: ({ signal }) => api.getStations({ signal }),
    staleTime: QUERY_CONFIG.staleTime.stops,
  });
  return data ?? BUNDLED;
}

export interface UseStationSearchResult {
  /** Stations to pick from, best match first */
  stops: readonly Stop[];
  /** Matches with no direct train to the connecting station */
  unreachable: readonly Stop[];
  /** The station these connect with, once that's known */
  connectsWith: Stop | null;
  isChecking: boolean;
  /** Couldn't check connections: `stops` are just matches */
  isUnchecked: boolean;
  retry: () => void;
}

const NONE: readonly Stop[] = [];

/**
 * Stations matching what's typed. With a station already chosen for the other
 * field, only those a direct train connects it with (all of them, until
 * something is typed).
 */
export function useStationSearch(
  query: string,
  connection?: { stopId: string; field: 'from' | 'to'; date: string } | null
): UseStationSearchResult {
  const stations = useStations();
  const { data: reachable, isError, isPending, refetch } = useQuery({
    queryKey: queryKeys.stops.reachable(connection?.stopId ?? '', connection?.field ?? 'to', connection?.date ?? ''),
    queryFn: ({ signal }) => api.getReachable(connection!.stopId, connection!.field, connection!.date, { signal }),
    enabled: !!connection,
    staleTime: QUERY_CONFIG.staleTime.search,
  });

  const q = query.trim();
  const { stops, unreachable } = useMemo(() => {
    if (reachable) {
      const ids = new Set(reachable.stopIds);
      const found = q
        ? searchStations(stations, q)
        : [...stations].sort((a, b) => a.stop_name.localeCompare(b.stop_name));
      return {
        stops: found.filter((stop) => ids.has(stop.stop_id)),
        unreachable: found.filter((stop) => !ids.has(stop.stop_id)),
      };
    }
    return { stops: q.length < APP_CONFIG.search.minQueryLength ? NONE : searchStations(stations, q), unreachable: NONE };
  }, [stations, q, reachable]);

  return {
    stops,
    unreachable,
    connectsWith: reachable?.stop ?? null,
    isChecking: !!connection && isPending,
    isUnchecked: isError,
    retry: refetch,
  };
}
