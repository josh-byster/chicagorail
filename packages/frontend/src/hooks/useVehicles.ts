import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import { getErrorMessage } from '@/shared/lib';
import type { RunningTrain } from '@/types/transit';

/** Failing to hear about trains for longer than this, it's no longer known where they are */
const LOST_MS = 5 * 60_000;

const NONE: RunningTrain[] = [];

/** Every train of Metra's, or the L's, in service with its live position, kept current while the page is open */
export function useVehicles(agency: 'metra' | 'cta', enabled: boolean) {
  const { data, isLoading, isFetching, error, dataUpdatedAt, errorUpdatedAt, refetch } = useQuery({ ...queries.runningTrains(agency), enabled });
  const lost = error !== null && errorUpdatedAt - dataUpdatedAt > LOST_MS;
  return {
    vehicles: lost ? NONE : (data ?? NONE),
    isLoading,
    /** Why there has been no answer at all; a failed refresh keeps the last one for a while */
    error: error && (!data || lost) ? getErrorMessage(error) : null,
    isFetching,
    retry: refetch,
  };
}
