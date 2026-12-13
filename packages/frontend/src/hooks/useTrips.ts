import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import { getErrorMessage } from '@/shared/lib';

/** Direct trains between two stations */
export function useDirectTrips(from: string, to: string, date: string) {
  const { data, error, dataUpdatedAt, refetch, isFetching } = useQuery(queries.directTrips(from, to, date));
  return {
    retry: refetch,
    isFetching,
    /** Null until there's an answer; a failed refresh leaves the last one */
    trips: data?.trips ?? null,
    alerts: data?.alerts ?? [],
    error: error ? getErrorMessage(error) : null,
    /** Epoch ms of the last successful fetch */
    updatedAt: dataUpdatedAt,
    /** The last answer was fed by Metra's realtime */
    live: data?.realtimeAvailable ?? false,
  };
}
