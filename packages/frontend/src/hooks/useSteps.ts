/**
 * Moving between the home page's screens by the browser's own history, which
 * is the only record of where a rider has been: every screen is a URL, and the
 * page's Back button goes to an entry already there, so it, the browser's Back
 * and a phone's swipe all agree.
 */

import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { pathAfter, read, screen } from '@/lib/homeQuestion';
import { chicagoToday } from '@/lib/time';

/** Kept with each history entry: how far behind it the entries the site itself made are */
export interface NavigationState {
  /** To the screen Back goes to */
  steps?: number;
  /** To the last screen that wasn't a search for a station */
  settled?: number;
  /** Stepping out, though it's a new entry */
  back?: boolean;
}

const searches = (query: string): boolean => screen(read(new URLSearchParams(query), chicagoToday())).kind === 'asking';

/** What a new entry remembers, on top of the one it's opened from. A search that got its answer isn't somewhere to go back to. */
export function stateFor(fromQuery: string, from: NavigationState | null, toQuery: string): NavigationState {
  const settled = !searches(fromQuery) ? 1 : from?.settled === undefined ? undefined : from.settled + 1;
  return { settled, steps: searches(toQuery) ? 1 : settled };
}

export function useSteps() {
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();

  const go = useCallback(
    (path: string, { replace = false, back = false, viewTransition = false } = {}) => {
      if (path === pathname + search) return;
      const query = path.split('?')[1] ?? '';
      // What refines a screen takes its place, and what was behind it still is
      const kept = replace ? (state as NavigationState | null) : stateFor(search, state as NavigationState | null, query);
      navigate(path, { replace, viewTransition, state: { ...kept, back } satisfies NavigationState });
    },
    [navigate, pathname, search, state]
  );

  const goBack = useCallback(() => {
    const steps = (state as NavigationState | null)?.steps;
    if (steps) navigate(-steps);
    // Opened from a link: there's nothing behind it, so out to what it's part of
    else go(pathAfter(new URLSearchParams(search), { type: 'back' }, chicagoToday()), { replace: true, back: true });
  }, [navigate, search, state, go]);

  return { go, goBack };
}
