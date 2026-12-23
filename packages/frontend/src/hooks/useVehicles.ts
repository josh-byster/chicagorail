import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import type { RunningTrain } from '@/types/transit';

const NONE: RunningTrain[] = [];

/** Every train of Metra's, or the L's, in service with its live position, kept current while the page is open */
export function useVehicles(agency: 'metra' | 'cta', enabled: boolean): { vehicles: RunningTrain[] } {
  const { data } = useQuery({ ...queries.runningTrains(agency), enabled });
  return { vehicles: data ?? NONE };
}
