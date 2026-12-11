import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import { getErrorMessage } from '@/shared/lib';

/** One train, stop by stop; its position and delay change while you watch */
export function useTripDetails(tripId: string | null, serviceDate?: string) {
  const { data, isLoading, error, dataUpdatedAt } = useQuery(queries.train(tripId ?? '', serviceDate));
  return {
    data: data ?? null,
    isLoading,
    // A failed refresh keeps the last answer
    error: error && !data ? getErrorMessage(error) : null,
    /** When the data was last fetched (ms) */
    updatedAt: dataUpdatedAt,
  };
}
