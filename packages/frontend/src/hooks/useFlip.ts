import { useLayoutEffect, useRef, type RefObject } from 'react';

const MOVE: KeyframeAnimationOptions = { duration: 300, easing: 'cubic-bezier(0.3, 0.7, 0.1, 1)' };

/** About as many rows as a screen shows: the rest are just there */
const CASCADE = 12;

/**
 * Glides a list's rows to their new places when it changes, and brings new ones
 * in. Put the ref on the list, make it `relative` (places are measured from it,
 * so what opens above doesn't count) and `data-flip={key}` on each of its rows. On
 * first sight they come in one after another, their line's bar (`data-grow`)
 * growing with them; but not while their screen is itself sliding in, when they
 * come with it. Always still with reduced motion.
 */
export function useFlip<E extends HTMLElement>(): RefObject<E | null> {
  const list = useRef<E>(null);
  const places = useRef<Map<string, number> | null>(null);
  useLayoutEffect(() => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-flip]') ?? [])];
    const before = places.current;
    // Offsets, not boxes on screen: scrolling isn't moving
    places.current = new Map(rows.map((row) => [row.dataset.flip!, row.offsetTop]));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!before || before.size === 0) {
      if (list.current?.closest('.screen')?.getAnimations?.().length) return;
      rows.slice(0, CASCADE).forEach((row, i) => {
        const arriving = { ...MOVE, delay: i * 28, fill: 'backwards' } as const;
        row.animate?.([{ opacity: 0, transform: 'translateY(10px)' }, {}], arriving);
        for (const bar of row.querySelectorAll('[data-grow]')) bar.animate?.([{ transform: 'scaleY(0)' }, {}], { ...arriving, duration: 420 });
      });
      return;
    }
    for (const row of rows) {
      const from = before.get(row.dataset.flip!);
      const by = from === undefined ? 0 : from - row.offsetTop;
      if (from === undefined) row.animate?.([{ opacity: 0, transform: 'translateY(8px)' }, {}], MOVE);
      else if (by !== 0) row.animate?.([{ transform: `translateY(${by}px)` }, {}], MOVE);
    }
  });
  return list;
}
