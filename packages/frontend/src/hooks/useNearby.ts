/**
 * Where the rider is, asked of the browser only when they press for it, or at
 * once if they've allowed it before. It's used here and goes nowhere else.
 */

import { useCallback, useEffect, useState } from 'react';
import type { Point } from '@/lib/nearby';

type Where = { state: 'unasked' | 'finding' | 'refused' | 'unknown' } | { state: 'here'; point: Point };

/** Kept while the page is open, so that the next search has it already */
let last: Where = { state: 'unasked' };

export function useNearby(wanted: boolean): { where: Where; find: () => void } {
  const [where, setWhere] = useState(last);
  const find = useCallback(() => {
    const settle = (next: Where) => {
      last = next;
      setWhere(next);
    };
    if (last.state !== 'here') setWhere({ state: 'finding' });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => settle({ state: 'here', point: { lat: coords.latitude, lon: coords.longitude } }),
      (error) => settle({ state: error.code === error.PERMISSION_DENIED ? 'refused' : 'unknown' }),
      { maximumAge: 60_000, timeout: 10_000 }
    );
  }, []);
  useEffect(() => {
    if (!wanted) return;
    let isOpen = true;
    navigator.permissions?.query({ name: 'geolocation' }).then(
      ({ state }) => isOpen && state === 'granted' && find(),
      () => {} // Can't say, so it's asked on a press
    );
    return () => {
      isOpen = false;
    };
  }, [wanted, find]);
  return { where, find };
}
