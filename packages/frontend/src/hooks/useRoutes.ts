/**
 * Hook for fetching every route
 */

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { queryKeys, getErrorMessage } from '@/shared/lib';
import { QUERY_CONFIG } from '@/config';
import type { Route } from '@/types/transit';

export interface UseRoutesResult {
  data: Route[];
  isLoading: boolean;
  isError: boolean;
  error: string | null;
}

/**
 * Fetch all Metra routes
 *
 * Routes rarely change, so we cache aggressively.
 */
export function useRoutes(): UseRoutesResult {
  const query = useQuery({
    queryKey: queryKeys.routes.list(),
    queryFn: () => api.getRoutes(),
    staleTime: QUERY_CONFIG.staleTime.routes,
  });

  return {
    data: query.data?.routes ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error ? getErrorMessage(query.error) : null,
  };
}
