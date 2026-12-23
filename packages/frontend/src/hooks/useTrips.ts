import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import { getErrorMessage, isRefusal } from '@/shared/lib';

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
    /** There's no such trip to ask about, so no use trying again */
    refused: isRefusal(error),
    /** Epoch ms of the last successful fetch */
    updatedAt: dataUpdatedAt,
    /** The last answer was fed by Metra's realtime */
    live: data?.realtimeAvailable ?? false,
  };
}

/** Direct trains already on their way between two stations; only asked for today */
export function useTripsUnderway(from: string, to: string, enabled: boolean) {
  const { data, isPending, failureCount } = useQuery({
    ...queries.directTripsUnderway(from, to),
    enabled: enabled && !!from && !!to,
  });
  return {
    // A disabled query still hands back what it cached for today, which is no answer for another day
    trips: enabled ? (data?.trips ?? []) : [],
    /** Asked and not yet answered. Once it has failed there's no use waiting for it. */
    awaited: enabled && isPending && failureCount === 0,
  };
}
