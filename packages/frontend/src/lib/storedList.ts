/**
 * A short list kept in this browser, newest first: recent stations, saved trips.
 *
 * localStorage is the only copy, so everything showing the list, in this tab
 * or another, shows the same one. Whatever can't be read is left out.
 */

import { useSyncExternalStore } from 'react';
import { logger } from '@/shared/lib';

export interface StoredList<A> {
  /** The list, re-rendering when it changes */
  use: () => readonly A[];
  /** Put an item first, replacing any other with its key */
  add: (item: A) => void;
  remove: (key: string) => void;
}

export function storedList<A>(options: {
  storageKey: string;
  limit: number;
  isValid: (value: unknown) => value is A;
  keyOf: (item: A) => string;
}): StoredList<A> {
  const { storageKey, limit, isValid, keyOf } = options;
  const listeners = new Set<() => void>();
  // The last thing read, so an unchanged list keeps its identity between renders
  let raw: string | null = null;
  let items: readonly A[] = [];

  const parse = (text: string | null): readonly A[] => {
    try {
      const parsed: unknown = JSON.parse(text ?? '[]');
      return Array.isArray(parsed) ? parsed.filter(isValid) : [];
    } catch {
      return [];
    }
  };

  const read = () => {
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored !== raw) {
        raw = stored;
        items = parse(stored);
      }
    } catch {
      // Storage is off: keep the list for this visit
    }
    return items;
  };

  const write = (next: readonly A[]) => {
    const text = JSON.stringify(next);
    try {
      localStorage.setItem(storageKey, text);
      raw = text;
    } catch (error) {
      logger.error(`Couldn't save ${storageKey}`, error instanceof Error ? error : undefined);
    }
    items = next;
    listeners.forEach((listener) => listener());
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    window.addEventListener('storage', listener);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', listener);
    };
  };

  return {
    use: () => useSyncExternalStore(subscribe, read),
    add: (item) => write([item, ...read().filter((other) => keyOf(other) !== keyOf(item))].slice(0, limit)),
    remove: (key) => write(read().filter((item) => keyOf(item) !== key)),
  };
}
