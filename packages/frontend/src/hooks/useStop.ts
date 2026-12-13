import { useQuery, useQueryClient } from '@tanstack/react-query';
import { bundledStation } from './useStations';
import { queries } from '@/lib/queries';
import type { Stop } from '@/types/transit';

/** One station (null until it's known which) */
export function useStop(stopId: string | null): { data: Stop | null } {
  const client = useQueryClient();
  const stations = queries.stations().queryKey;
  const { data } = useQuery({
    ...queries.station(stopId ?? ''),
    initialData: () => client.getQueryData(stations)?.find(stop => stop.stop_id === stopId),
    initialDataUpdatedAt: () => client.getQueryState(stations)?.dataUpdatedAt,
  });
  return { data: data ?? (stopId ? bundledStation(stopId) : null) };
}
