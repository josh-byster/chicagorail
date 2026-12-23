/** Which way the pane moves from one screen to the next, and where each screen was scrolled to */

import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router-dom';

/** Deeper comes in from the right; back from the left */
export type Way = 'forward' | 'back';

/** What a navigation says about itself */
export interface NavigationState {
  /** Pushed like any other, but a step out: the page's own Back button */
  back?: boolean;
}

/** Where the router says an entry is in the browser's history */
const historyIndex = (): number => (window.history.state as { idx?: number } | null)?.idx ?? 0;

export function wayOf(type: NavigationType, state: unknown, fromIndex: number, toIndex: number): Way {
  if (type === NavigationType.Pop) return toIndex < fromIndex ? 'back' : 'forward';
  return (state as NavigationState | null)?.back ? 'back' : 'forward';
}

/**
 * How the screen now showing came in; null for the one the page opened on.
 * Something changing within a screen isn't a move.
 */
export function useScreenMotion(screen: string): Way | null {
  const location = useLocation();
  const type = useNavigationType();
  const [now, setNow] = useState(() => ({ screen, key: location.key, index: historyIndex(), way: null as Way | null }));
  if (now.key !== location.key) {
    const index = historyIndex();
    setNow({
      screen,
      key: location.key,
      index,
      way: now.screen === screen ? now.way : wayOf(type, location.state, now.index, index),
    });
  }
  return now.way;
}

/**
 * Starts something new from its top, and puts a list back where it was on the
 * way back to it. Give the scrolling element's ref.
 */
export function useScrollMemory(url: string, subject: string, way: Way | null) {
  const element = useRef<HTMLElement | null>(null);
  const places = useRef(new Map<string, number>());
  const current = useRef({ url, subject });

  const ref = useCallback((next: HTMLElement | null) => {
    element.current?.removeEventListener('scroll', remember);
    element.current = next;
    next?.addEventListener('scroll', remember, { passive: true });
    function remember(event: Event) {
      places.current.set(current.current.url, (event.currentTarget as HTMLElement).scrollTop);
    }
  }, []);

  useLayoutEffect(() => {
    const was = current.current;
    current.current = { url, subject };
    if (was.url === url || was.subject === subject) return;
    element.current?.scrollTo({ top: way === 'back' ? (places.current.get(url) ?? 0) : 0 });
  }, [url, subject, way]);

  return ref;
}
