/** Saved trips (origin and destination pairs), on this browser */

import { APP_CONFIG } from '@/config';
import { isStop } from '@/lib/stations';
import { storedList } from '@/lib/storedList';
import type { Stop } from '@/types/transit';

export interface SavedTrip {
  origin: Stop;
  destination: Stop;
}

const keyOf = (originId: string, destinationId: string) => `${originId}>${destinationId}`;

const isTrip = (value: unknown): value is SavedTrip =>
  typeof value === 'object' &&
  value !== null &&
  isStop((value as SavedTrip).origin) &&
  isStop((value as SavedTrip).destination);

const saved = storedList<SavedTrip>({
  storageKey: APP_CONFIG.storage.savedTrips,
  limit: APP_CONFIG.limits.maxSavedTrips,
  isValid: isTrip,
  keyOf: (trip) => keyOf(trip.origin.stop_id, trip.destination.stop_id),
});

const removeTrip = (originId: string, destinationId: string) => saved.remove(keyOf(originId, destinationId));

export function useSavedTrips() {
  const data = saved.use();
  return {
    data,
    saveTrip: saved.add,
    removeTrip,
    isSaved: (originId: string, destinationId: string) =>
      data.some((t) => t.origin.stop_id === originId && t.destination.stop_id === destinationId),
  };
}
