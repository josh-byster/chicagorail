/**
 * A sheet over the full-screen map on phones, dragged between three heights:
 * low (the map first), middle, and nearly full.
 *
 * It moves the way iOS sheets do. The handle drags it, and so does the content:
 * pulling down on content already scrolled to its top lowers the sheet, and
 * pushing up on content below full height raises it. Once at full height the
 * content scrolls as usual. A quick flick moves one height in its direction;
 * a slow drag settles on the nearest.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';

/** Heights as fractions of the screen */
const SNAPS = [0.22, 0.55, 0.92] as const;
export type Snap = 0 | 1 | 2;
/** px/ms: faster than this on release counts as a flick */
const FLICK = 0.45;
const SETTLE = 'height 380ms cubic-bezier(0.2,0.9,0.25,1)';

export interface BottomSheetHandle {
  /** Raise the sheet to at least this height and show its content from the top */
  reveal: (snap: Snap) => void;
}

interface BottomSheetProps {
  children: ReactNode;
  /** The height the sheet settles at, in px, for framing the map above it */
  onHeightChange?: (px: number) => void;
  initial?: Snap;
}

interface Drag {
  startY: number;
  startHeight: number;
  lastY: number;
  lastT: number;
  /** Upward speed in px/ms */
  v: number;
  height: number;
}

/** The layout viewport's height, which the iOS keyboard leaves alone */
const viewportHeight = () => document.documentElement.clientHeight || window.innerHeight;

export const BottomSheet = forwardRef<BottomSheetHandle, BottomSheetProps>(function BottomSheet(
  { children, onHeightChange, initial = 1 },
  ref
) {
  const [viewport, setViewport] = useState(viewportHeight);
  const [snap, setSnap] = useState<Snap>(initial);
  const sheet = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);

  useEffect(() => {
    const on = () => setViewport(viewportHeight());
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => {
      window.removeEventListener('resize', on);
      window.removeEventListener('orientationchange', on);
    };
  }, []);

  const heightOf = useCallback((s: Snap) => Math.round(viewport * SNAPS[s]), [viewport]);
  const settled = heightOf(snap);

  useEffect(() => onHeightChange?.(settled), [settled, onHeightChange]);

  useImperativeHandle(
    ref,
    () => ({
      reveal: (at) => {
        setSnap((s) => (s < at ? at : s));
        content.current?.scrollTo({ top: 0 });
      },
    }),
    []
  );

  // A drag writes the height straight to the element, a frame at a time, with no
  // React render in between. Settling hands the height back to React.
  const frame = useRef(0);
  const paint = (height: number | null) => {
    const el = sheet.current;
    if (!el) return;
    cancelAnimationFrame(frame.current);
    if (height === null) {
      el.style.transition = SETTLE;
      return;
    }
    frame.current = requestAnimationFrame(() => {
      el.style.transition = 'none';
      el.style.height = `${height}px`;
    });
  };

  const begin = (y: number, t: number) => {
    drag.current = { startY: y, startHeight: settled, lastY: y, lastT: t, v: 0, height: settled };
  };

  const move = (y: number, t: number) => {
    const d = drag.current;
    if (!d) return;
    const dt = Math.max(1, t - d.lastT);
    d.v = (d.lastY - y) / dt;
    d.lastY = y;
    d.lastT = t;
    const min = heightOf(0) * 0.8;
    const max = heightOf(2);
    const want = d.startHeight + (d.startY - y);
    // Past the ends the sheet gives a little, then stops, instead of hitting a wall
    d.height = want > max ? max + Math.min(24, (want - max) / 4) : want < min ? min - Math.min(24, (min - want) / 4) : want;
    paint(d.height);
  };

  /** Where the sheet goes when the finger lifts; a tap (no movement) steps up, wrapping from the top */
  const end = (tap: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const all = [0, 1, 2] as const;
    let next: Snap;
    if (tap) {
      next = snap === 2 ? 1 : ((snap + 1) as Snap);
    } else if (Math.abs(d.v) > FLICK) {
      // A flick goes to the next height past where the finger let go, in its direction
      next =
        d.v > 0
          ? (all.find((s) => heightOf(s) > d.height) ?? 2)
          : ([...all].reverse().find((s) => heightOf(s) < d.height) ?? 0);
    } else {
      next = all.reduce((best, s) => (Math.abs(heightOf(s) - d.height) < Math.abs(heightOf(best) - d.height) ? s : best));
    }
    paint(null);
    // Same snap: React won't re-render, so put the height back by hand
    if (next === snap && sheet.current) sheet.current.style.height = `${heightOf(next)}px`;
    setSnap(next);
  };

  // The handle: pointer events, so a mouse can drag it too
  const handleDown = (event: React.PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    begin(event.clientY, event.timeStamp);
  };
  const handleMove = (event: React.PointerEvent) => move(event.clientY, event.timeStamp);
  const handleUp = () => {
    const d = drag.current;
    end(!!d && Math.abs(d.height - d.startHeight) <= 6);
  };

  // The content: touch events, because only a non-passive touchmove can take a
  // gesture away from the browser's scrolling once it has decided it is a drag
  const latest = useRef({ snap, begin, move, end });
  useEffect(() => {
    latest.current = { snap, begin, move, end };
  });
  useEffect(() => {
    const el = content.current;
    if (!el) return;
    /** null: undecided; 'scroll': the content's; 'sheet': ours */
    let mode: 'scroll' | 'sheet' | null = null;
    let startX = 0;
    let startY = 0;

    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      mode = null;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
    };
    const onMove = (event: TouchEvent) => {
      if (mode === 'scroll' || event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (mode === null) {
        // Decide on the first move: iOS commits to scrolling if that one isn't
        // cancelled, and ignores preventDefault on every move after it
        const dx = touch.clientX - startX;
        const dy = touch.clientY - startY;
        if (dx === 0 && dy === 0) return;
        // A mostly sideways swipe (a row of route filters) is never the sheet's
        const vertical = Math.abs(dy) >= Math.abs(dx);
        const atTop = el.scrollTop <= 0;
        const { snap } = latest.current;
        mode = vertical && ((dy > 0 && atTop) || (dy < 0 && snap < 2)) ? 'sheet' : 'scroll';
        if (mode === 'scroll') return;
        latest.current.begin(startY, event.timeStamp);
      }
      event.preventDefault();
      latest.current.move(touch.clientY, event.timeStamp);
    };
    const onEnd = () => {
      if (mode === 'sheet') latest.current.end(false);
      mode = null;
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowUp') setSnap((s) => Math.min(2, s + 1) as Snap);
    else if (event.key === 'ArrowDown') setSnap((s) => Math.max(0, s - 1) as Snap);
    else return;
    event.preventDefault();
  };

  return (
    <div
      ref={sheet}
      className="fixed inset-x-0 bottom-0 z-20 flex flex-col overflow-hidden rounded-t-2xl border-t bg-card shadow-[0_-4px_16px_rgb(0_0_0/0.08)] will-change-[height] motion-reduce:!transition-none"
      style={{ height: settled, transition: SETTLE }}
      data-snap={snap}
    >
      <div
        role="slider"
        tabIndex={0}
        aria-label="Panel height"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={2}
        aria-valuenow={snap}
        aria-valuetext={['Low', 'Middle', 'Full'][snap]}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        onKeyDown={onKeyDown}
        className="flex h-7 shrink-0 cursor-grab touch-none items-center justify-center outline-none select-none focus-visible:bg-accent active:cursor-grabbing"
      >
        <span className="h-1.5 w-10 rounded-full bg-muted-foreground/30" />
      </div>
      <div
        ref={content}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)]"
      >
        {children}
      </div>
    </div>
  );
});
