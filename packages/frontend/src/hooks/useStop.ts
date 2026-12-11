/**
 * Hook for fetching stop metadata
 */

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { queryKeys, getErrorMessage } from '@/shared/lib';
import { QUERY_CONFIG } from '@/config';
import type { Stop } from '@/types/transit';

export interface UseStopResult {
  data: Stop | null;
  isLoading: boolean;
  isError: boolean;
  error: string | null;
}

/** One station (null to disable) */
export function useStop(stopId: string | null): UseStopResult {
  const query = useQuery({
    queryKey: queryKeys.stops.detail(stopId ?? ''),
    queryFn: () => api.getStop(stopId!),
    enabled: !!stopId,
    staleTime: QUERY_CONFIG.staleTime.stops,
  });

  return {
    data: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error ? getErrorMessage(query.error) : null,
  };
}
