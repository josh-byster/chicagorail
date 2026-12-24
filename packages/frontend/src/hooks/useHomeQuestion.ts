/**
 * The home page's question, read from the URL, and a way to change it.
 *
 * What each change leaves behind is decided in `lib/homeQuestion.ts`; this
 * only reads and writes the URL.
 */

import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as serviceDay from '@/lib/serviceDay';
import { asking, pathAfter, read, replacesHistory, screen, type HomeEvent, type StationField } from '@/lib/homeQuestion';
import { chicagoToday } from '@/lib/time';
import { useToday } from '@/hooks/useNow';
import { useRecentStops } from '@/hooks/useRecent';
import { useSteps } from '@/hooks/useSteps';
import type { Stop } from '@/types/transit';

export function useHomeQuestion() {
  const [searchParams] = useSearchParams();
  const { go, goBack } = useSteps();
  const { addRecentStop } = useRecentStops();
  const today = useToday();
  const question = useMemo(() => read(searchParams, today), [searchParams, today]);

  // A path rather than just its query, so it's the home page's answer from anywhere
  const dispatch = useCallback(
    (event: HomeEvent) =>
      go(pathAfter(searchParams, event, chicagoToday()), { replace: replacesHistory(read(searchParams, chicagoToday()), event), back: event.type === 'clear' }),
    [go, searchParams]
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
    /** To where the rider was before this */
    goBack,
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
