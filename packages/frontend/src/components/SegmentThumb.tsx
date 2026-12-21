/**
 * The highlight behind a segmented control's chosen segment, which slides to a
 * newly chosen one the way iOS's does instead of jumping.
 *
 * Put it first inside the control (which must be `relative`); it follows
 * whichever segment inside it has aria-selected or aria-pressed "true". Segments draw no
 * background of their own when chosen.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export function SegmentThumb({ className }: { className?: string }) {
  const thumb = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ x: number; width: number } | null>(null);
  /** No slide the first time it's placed, only when it moves */
  const [placed, setPlaced] = useState(false);

  useLayoutEffect(() => {
    const control = thumb.current?.parentElement;
    if (!control) return;
    const place = () => {
      const chosen = control.querySelector<HTMLElement>('[aria-selected="true"], [aria-pressed="true"]');
      // Offsets rather than client rects, which an entrance animation would skew
      let x = 0;
      for (let el: HTMLElement | null = chosen; el && el !== control; el = el.offsetParent as HTMLElement | null) x += el.offsetLeft;
      setBox((old) => {
        if (!chosen) return null;
        const next = { x, width: chosen.offsetWidth };
        return old && old.x === next.x && old.width === next.width ? old : next;
      });
    };
    place();
    const observer = new MutationObserver(place);
    observer.observe(control, { subtree: true, attributes: true, attributeFilter: ['aria-selected', 'aria-pressed'] });
    const resize = new ResizeObserver(place);
    resize.observe(control);
    return () => {
      observer.disconnect();
      resize.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    if (box && !placed) requestAnimationFrame(() => setPlaced(true));
  }, [box, placed]);

  return (
    <span
      ref={thumb}
      aria-hidden
      className={cn(
        'pointer-events-none absolute top-1 bottom-1 left-0',
        placed && 'transition-[translate,width] duration-300 ease-[cubic-bezier(0.25,1,0.3,1)] motion-reduce:transition-none',
        !box && 'opacity-0',
        className
      )}
      style={box ? { translate: `${box.x}px 0`, width: box.width } : undefined}
    />
  );
}
