import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { components } from '@/lib/api-schema';

export type Vehicle = components['schemas']['VehicleInService'];

const REFRESH_MS = 15_000;

/** Every train in service with its live position, refreshed every 15 seconds while the page is open */
export function useVehicles() {
  const query = useQuery({
    queryKey: ['vehicles'],
    queryFn: ({ signal }) => api.getVehicles({ signal }),
    refetchInterval: REFRESH_MS,
    refetchIntervalInBackground: false,
    staleTime: REFRESH_MS / 2,
  });
  return {
    vehicles: query.data?.vehicles ?? [],
    live: query.data?.realtime.available ?? false,
    isLoading: query.isLoading,
  };
}
