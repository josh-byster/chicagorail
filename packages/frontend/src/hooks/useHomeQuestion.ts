/**
 * The home page's question, read from the URL, and a way to change it.
 *
 * What each change leaves behind is decided in `lib/homeQuestion.ts`; this
 * only reads and writes the URL.
 */

import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as serviceDay from '@/lib/serviceDay';
import { asking, next, read, replacesHistory, screen, type HomeEvent, type StationField } from '@/lib/homeQuestion';
import { chicagoToday } from '@/lib/time';
import { useRecentStops } from '@/hooks/useRecent';
import type { Stop } from '@/types/transit';

export function useHomeQuestion() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { addRecentStop } = useRecentStops();
  const today = chicagoToday();
  const question = useMemo(() => read(searchParams, today), [searchParams, today]);

  const dispatch = useCallback(
    (event: HomeEvent) =>
      setSearchParams((prev) => next(prev, event, chicagoToday()), {
        replace: replacesHistory(event),
        viewTransition: true,
      }),
    [setSearchParams]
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
