import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import { ApiError, getErrorMessage } from '@/shared/lib';

/** One train, stop by stop; its position and delay change while you watch */
export function useTripDetails(tripId: string | null, serviceDate?: string) {
  const { data, isLoading, isFetching, error, dataUpdatedAt, refetch } = useQuery(queries.train(tripId ?? '', serviceDate));
  return {
    /** Null until there's an answer; a failed refresh leaves the last one */
    data: data ?? null,
    isLoading,
    error: error ? getErrorMessage(error) : null,
    /** The answer was that there's no such train, rather than no answer */
    notFound: error instanceof ApiError && error.status === 404,
    retry: refetch,
    isFetching,
    /** When the data was last fetched (ms) */
    updatedAt: dataUpdatedAt,
  };
}
