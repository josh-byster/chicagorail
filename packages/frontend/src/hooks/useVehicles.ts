import { useQuery } from '@tanstack/react-query';
import { queries } from '@/lib/queries';
import type { RunningTrain } from '@/types/transit';

/** Failing to hear about trains for longer than this, it's no longer known where they are */
const LOST_MS = 5 * 60_000;

const NONE: RunningTrain[] = [];

/** Every train of Metra's, or the L's, in service with its live position, kept current while the page is open */
export function useVehicles(agency: 'metra' | 'cta', enabled: boolean): { vehicles: RunningTrain[] } {
  const { data, isError, dataUpdatedAt, errorUpdatedAt } = useQuery({ ...queries.runningTrains(agency), enabled });
  const lost = isError && errorUpdatedAt - dataUpdatedAt > LOST_MS;
  return { vehicles: lost ? NONE : (data ?? NONE) };
}
