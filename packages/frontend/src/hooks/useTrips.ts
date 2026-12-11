import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import { getErrorMessage } from '@/shared/lib';

/** Direct trains between two stations, once both are known */
export function useDirectTrips(from: string | null, to: string | null, date: string) {
  const { data, isLoading, error } = useQuery(queries.directTrips(from ?? '', to ?? '', date));
  return {
    data: data?.trips ?? [],
    isLoading,
    // A failed refresh keeps the last answer
    error: error && !data ? getErrorMessage(error) : null,
  };
}
