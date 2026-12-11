import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import type { RunningTrain } from '@/types/transit';

export type Vehicle = RunningTrain;

/** Every train in service with its live position, kept current while the page is open */
export function useVehicles(): { vehicles: Vehicle[] } {
  const { data } = useQuery(queries.runningTrains());
  return { vehicles: data ?? [] };
}
