/**
 * The home page's question, read from the URL, and a way to change it.
 *
 * What each change leaves behind is decided in `lib/homeQuestion.ts`; this
 * only reads and writes the URL.
 */

import { useCallback, useMemo } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import * as serviceDay from '@/lib/serviceDay';
import { asking, next, read, replacesHistory, screen, type HomeEvent, type StationField } from '@/lib/homeQuestion';
import { chicagoToday } from '@/lib/time';
import { useRecentStops } from '@/hooks/useRecent';
import { normalUrl, previousIs } from '@/lib/historyTrail';
import type { Stop } from '@/types/transit';

export function useHomeQuestion() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { addRecentStop } = useRecentStops();
  const today = chicagoToday();
  const question = useMemo(() => read(searchParams, today), [searchParams, today]);

  const navigate = useNavigate();
  const dispatch = useCallback(
    (event: HomeEvent) => {
      // Back to the screen just behind in history: step back to it, as Safari's
      // swipe back would, instead of stacking a copy of it on top
      if (event.type === 'back') {
        const target = next(new URLSearchParams(window.location.search), event, chicagoToday());
        if (previousIs(normalUrl(window.location.pathname, target))) return stepBack(navigate);
      }
      setSearchParams((prev) => next(prev, event, chicagoToday()), {
        replace: replacesHistory(event),
        viewTransition: true,
      });
    },
    [setSearchParams, navigate]
  );

  /** A station picked from a search: remembered as recent too */
  const choose = useCallback(
    (field: StationField, stop: Stop) => {
      addRecentStop(stop);
      dispatch({ type: 'choose', field, stopId: stop.stop_id });
    },
    [addRecentStop, dispatch]
  );

  const search = useMemo(() => {
    const query = searchParams.toString();
    return query ? `?${query}` : '';
  }, [searchParams]);

  return {
    question,
    screen: screen(question),
    /** Which station a way in is waiting for */
    asking: asking(question),
    dispatch,
    choose,
    /** The service day, for the calendar */
    selectedDate: useMemo(() => serviceDay.calendarDate(question.date), [question.date]),
    isToday: question.date === today,
    isTomorrow: serviceDay.isTomorrow(question.date),
    /** "Today" / "Tomorrow" / "Tuesday, September 8" */
    dateLabel: serviceDay.dayLabel(question.date),
    /** The current query as a query string, for links that come back to it */
    search,
  };
}

/**
 * history.back() with the same view transition a forward step gets. The
 * transition waits for the router to render the entry it pops to.
 */
function stepBack(navigate: (delta: number) => void | Promise<void>) {
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    void navigate(-1);
    return;
  }
  document.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        const done = () => {
          window.clearTimeout(timer);
          window.removeEventListener('popstate', done);
          // The router renders on popstate; let it finish before the new snapshot
          flushSync(() => {});
          requestAnimationFrame(() => resolve());
        };
        const timer = window.setTimeout(done, 300);
        window.addEventListener('popstate', done);
        void navigate(-1);
      })
  );
}
