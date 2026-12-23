import { useCallback, useEffect, useState } from 'react';
import { chicagoToday } from '@/lib/time';

/** Calls back every so often, and at once when the tab is looked at again: its timers stop while it's away */
function useTick(tick: () => void, everyMs: number) {
  useEffect(() => {
    const id = setInterval(tick, everyMs);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [tick, everyMs]);
}

/** The time now, in epoch ms, kept current so countdowns count down */
export function useNow(everyMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useTick(useCallback(() => setNow(Date.now()), []), everyMs);
  return now;
}

/** Today in Chicago, YYYY-MM-DD, moving on at midnight for a page left open */
export function useToday(): string {
  const [today, setToday] = useState(() => chicagoToday());
  useTick(useCallback(() => setToday(chicagoToday()), []), 15_000);
  return today;
}
