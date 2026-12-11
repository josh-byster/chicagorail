/** The stations picked most recently, on this browser */

import { APP_CONFIG } from '@/config';
import { isStop } from '@/lib/stations';
import { storedList } from '@/lib/storedList';
import type { Stop } from '@/types/transit';

const recent = storedList<Stop>({
  storageKey: APP_CONFIG.storage.recentStops,
  limit: APP_CONFIG.limits.maxRecentStops,
  isValid: isStop,
  keyOf: (stop) => stop.stop_id,
});

export function useRecentStops() {
  return { data: recent.use(), addRecentStop: recent.add };
}
