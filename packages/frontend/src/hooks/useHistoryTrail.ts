/**
 * Keeps `lib/historyTrail` up to date and puts the page's scroll where a rider
 * expects it: at the top of a new screen, where they left it on going back, and
 * unmoved when a filter or date changes in place.
 */

import { useEffect, useLayoutEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { currentIndex, normalUrl, record, savedScroll, saveScroll } from '@/lib/historyTrail';

export function useHistoryTrail(): void {
  const { pathname, search } = useLocation();
  const kind = useNavigationType();

  useLayoutEffect(() => {
    const idx = currentIndex();
    if (idx === null) return;
    record(idx, normalUrl(pathname, search), kind);
    if (kind === 'PUSH') window.scrollTo(0, 0);
    else if (kind === 'POP') window.scrollTo(0, savedScroll(idx) ?? 0);
  }, [pathname, search, kind]);

  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const idx = currentIndex();
        if (idx !== null) saveScroll(idx, window.scrollY);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);
}
