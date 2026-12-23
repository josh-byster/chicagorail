import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import { getErrorMessage } from '@/shared/lib';
import type { RunningTrain } from '@/types/transit';

const NONE: RunningTrain[] = [];

/** Every train of Metra's, or the L's, in service with its live position, kept current while the page is open */
export function useVehicles(agency: 'metra' | 'cta', enabled: boolean) {
  const { data, isLoading, isFetching, error, refetch } = useQuery({ ...queries.runningTrains(agency), enabled });
  return {
    vehicles: data ?? NONE,
    isLoading,
    /** Why there has been no answer at all; a failed refresh keeps the last one */
    error: error && !data ? getErrorMessage(error) : null,
    isFetching,
    retry: refetch,
  };
}
