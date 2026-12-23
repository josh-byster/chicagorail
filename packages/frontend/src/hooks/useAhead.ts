/**
 * Asks for a screen's data once a finger lands on what opens it, or a pointer rests there, so
 * it's on its way before the tap is over. Spread `ahead(event)` on the button, with the event
 * pressing it sends.
 */

import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { next, read, type HomeEvent } from '@/lib/homeQuestion';
import { askAhead } from '@/lib/queries';
import { chicagoToday } from '@/lib/time';

/** A pointer crossing a list, or a finger starting to scroll it, is gone sooner than this */
const REST_MS = 50;

export function useAhead() {
  const client = useQueryClient();
  const [params] = useSearchParams();
  const rest = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(rest.current), []);
  return useCallback(
    (event: HomeEvent) => ({
      onPointerEnter: () => {
        window.clearTimeout(rest.current);
        rest.current = window.setTimeout(() => {
          const today = chicagoToday();
          askAhead(client, read(next(params, event, today), today));
        }, REST_MS);
      },
      // A finger that lifts, or that the page takes to scroll, leaves too
      onPointerLeave: () => window.clearTimeout(rest.current),
    }),
    [client, params]
  );
}
