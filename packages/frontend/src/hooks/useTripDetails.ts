/**
 * Hook for fetching a single trip's stop-by-stop schedule
 */

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { queryKeys, getErrorMessage } from '@/shared/lib';
import { QUERY_CONFIG } from '@/config';
import type { GetTripDetailsResponse } from '@/types/transit';

export interface UseTripDetailsResult {
  data: GetTripDetailsResponse | null;
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  /** When the data was last fetched (ms) */
  updatedAt: number;
}

export function useTripDetails(tripId: string | null, serviceDate?: string): UseTripDetailsResult {
  const query = useQuery({
    // Query key uses empty string as fallback - query won't execute when disabled
    queryKey: queryKeys.trips.details(tripId ?? '', serviceDate),
    queryFn: () => api.getTripDetails(tripId!, serviceDate),
    enabled: !!tripId,
    // A running train's position and delay change while you watch
    refetchInterval: QUERY_CONFIG.refetchInterval.departures,
    staleTime: QUERY_CONFIG.staleTime.departures,
  });

  return {
    data: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error ? getErrorMessage(query.error) : null,
    updatedAt: query.dataUpdatedAt,
  };
}
