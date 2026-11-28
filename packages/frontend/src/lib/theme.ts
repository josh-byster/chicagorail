/**
 * Light or dark: follows the OS until someone picks one, then remembers the
 * pick. Applied by toggling the `dark` class on <html>.
 */

import { useSyncExternalStore } from 'react';

const query = '(prefers-color-scheme: dark)';
const KEY = 'theme';
type Choice = 'light' | 'dark' | null;

const listeners = new Set<() => void>();

function stored(): Choice {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

const isDark = () => (stored() ?? (window.matchMedia(query).matches ? 'dark' : 'light')) === 'dark';

function apply() {
  document.documentElement.classList.toggle('dark', isDark());
  listeners.forEach((listener) => listener());
}

export function syncThemeWithSystem(): void {
  apply();
  window.matchMedia(query).addEventListener('change', apply);
}

/** Pick light or dark from now on */
export function setDark(dark: boolean): void {
  try {
    localStorage.setItem(KEY, dark ? 'dark' : 'light');
  } catch {
    // Not remembered, but still applied for this visit
  }
  document.documentElement.classList.toggle('dark', dark);
  listeners.forEach((listener) => listener());
}

/** Whether the page is dark right now */
export function useDark(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => document.documentElement.classList.contains('dark')
  );
}
