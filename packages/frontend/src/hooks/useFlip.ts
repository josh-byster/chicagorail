import { useLayoutEffect, useRef, type RefObject } from 'react';

const MOVE: KeyframeAnimationOptions = { duration: 300, easing: 'cubic-bezier(0.3, 0.7, 0.1, 1)' };

/**
 * Glides a list's rows to their new places when it changes, and brings new ones
 * in. Put the ref on the list, make it `relative` (places are measured from it,
 * so what opens above doesn't count) and `data-flip={key}` on each of its rows. Still
 * on first sight, and always with reduced motion.
 */
export function useFlip<E extends HTMLElement>(): RefObject<E | null> {
  const list = useRef<E>(null);
  const places = useRef<Map<string, number> | null>(null);
  useLayoutEffect(() => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-flip]') ?? [])];
    const before = places.current;
    // Offsets, not boxes on screen: scrolling isn't moving
    places.current = new Map(rows.map((row) => [row.dataset.flip!, row.offsetTop]));
    if (!before || before.size === 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const row of rows) {
      const from = before.get(row.dataset.flip!);
      const by = from === undefined ? 0 : from - row.offsetTop;
      if (from === undefined) row.animate?.([{ opacity: 0, transform: 'translateY(8px)' }, {}], MOVE);
      else if (by !== 0) row.animate?.([{ transform: `translateY(${by}px)` }, {}], MOVE);
    }
  });
  return list;
}
