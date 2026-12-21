/**
 * What each entry of this tab's history showed, and how far down it was scrolled.
 *
 * Two things need it. The app's Back button should do what Safari's swipe back
 * does whenever the screen it wants is the one just behind in history: step
 * back, rather than push that screen again on top (after which swiping back
 * would land on the screen you just left). And coming back to a screen should
 * find it where you left it, scrolled to the same train.
 *
 * React Router numbers entries in `history.state.idx`; entries are keyed by it.
 */

export type NavigationKind = 'PUSH' | 'POP' | 'REPLACE';

/** URLs by entry, path plus query with its parameters in order */
const urls = new Map<number, string>();
/** Scroll offsets by entry */
const scrolls = new Map<number, number>();

/** A URL in one spelling, so the same screen always compares equal */
export function normalUrl(pathname: string, search: string | URLSearchParams): string {
  const params = new URLSearchParams(search);
  params.sort();
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function currentIndex(): number | null {
  const idx: unknown = window.history.state?.idx;
  return typeof idx === 'number' ? idx : null;
}

/** Note the entry now showing. A push drops whatever was ahead of it, as the browser does. */
export function record(idx: number, url: string, kind: NavigationKind): void {
  if (kind === 'PUSH') {
    for (const key of [...urls.keys()]) if (key > idx) urls.delete(key);
    for (const key of [...scrolls.keys()]) if (key >= idx) scrolls.delete(key);
  }
  urls.set(idx, url);
}

/** Whether the entry just behind this one shows `url` */
export function previousIs(url: string, idx: number | null = currentIndex()): boolean {
  return idx !== null && idx > 0 && urls.get(idx - 1) === url;
}

export function saveScroll(idx: number, y: number): void {
  scrolls.set(idx, y);
}

export function savedScroll(idx: number): number | undefined {
  return scrolls.get(idx);
}

/** For tests */
export function forget(): void {
  urls.clear();
  scrolls.clear();
}
