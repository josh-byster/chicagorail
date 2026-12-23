/**
 * A sheet over the full-screen map on phones, with three heights: low (the map
 * first), middle, and nearly full.
 *
 * It follows a finger on its handle or its contents and settles at the finger's
 * speed (`lib/sheet.ts`). The contents scroll by touch once it's full; pulling
 * down from their top brings the sheet down again, as one gesture.
 *
 * Only `translate` moves. The scrolling area is cut to what's on screen while
 * the sheet is still, so its end can be reached at any height.
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { releaseSpeed, rubberBand, settle, settleMs, type Sample } from '@/lib/sheet';

/** Heights as fractions of the screen */
const SNAPS = [0.22, 0.55, 0.92] as const;
export type Snap = 0 | 1 | 2;
const HANDLE = 24;
/** Sheet kept below the screen's edge, to show when it's pulled past full */
const SPARE = 96;
/** Less movement than this is a tap */
const TAP = 6;

export interface BottomSheetHandle {
  /** Raise the sheet to at least this height */
  reveal: (snap: Snap) => void;
  /** Bring it to this height, up or down */
  settle: (snap: Snap) => void;
}

interface BottomSheetProps {
  children: ReactNode;
  /** The height the sheet settles at, in px, for framing the map above it */
  onHeightChange?: (px: number) => void;
  initial?: Snap;
  /** Which screen the content is; a new one starts from its top */
  contentKey?: string;
  /** The element that scrolls */
  scroller?: (element: HTMLDivElement | null) => void;
  /** More for that element, which the page treats as its pane */
  pane?: HTMLAttributes<HTMLDivElement>;
}

interface Drag {
  startY: number;
  startHeight: number;
  samples: Sample[];
}

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const BottomSheet = forwardRef<BottomSheetHandle, BottomSheetProps>(function BottomSheet(
  { children, onHeightChange, initial = 1, contentKey, scroller, pane },
  ref
) {
  const [viewport, setViewport] = useState(() => window.innerHeight);
  const [snap, setSnap] = useState<Snap>(initial);
  /** Under a finger or on its way: the scrolling area is laid out for the full height */
  const [moving, setMoving] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement | null>(null);
  const drag = useRef<Drag | null>(null);
  const arrival = useRef(0);

  useEffect(() => {
    const on = () => setViewport(window.innerHeight);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  const heights = SNAPS.map((s) => Math.round(viewport * s));
  const settled = heights[snap];
  const full = heights[2];

  useEffect(() => onHeightChange?.(settled), [settled, onHeightChange]);

  const place = useCallback(
    (height: number, ms = 0) => {
      const { style } = sheet.current!;
      style.transition = ms > 0 ? `translate ${ms}ms var(--ease-move)` : 'none';
      style.translate = `0 ${full - height}px`;
    },
    [full]
  );

  /** How much of the sheet shows this instant, on its way or not */
  const showing = () => viewport - sheet.current!.getBoundingClientRect().top;

  const glide = useCallback(
    (to: Snap, velocity = 0) => {
      const target = Math.round(viewport * SNAPS[to]);
      const from = viewport - sheet.current!.getBoundingClientRect().top;
      window.clearTimeout(arrival.current);
      setSnap(to);
      if (still() || Math.abs(target - from) < 1) {
        place(target);
        setMoving(false);
        return;
      }
      const ms = settleMs(target - from, velocity);
      setMoving(true);
      place(target, ms);
      arrival.current = window.setTimeout(() => setMoving(false), ms + 20);
    },
    [place, viewport]
  );

  const snapNow = useRef(snap);
  useLayoutEffect(() => {
    snapNow.current = snap;
  }, [snap]);

  // First paint, and a turned phone: there at once
  useLayoutEffect(() => {
    if (!drag.current) place(Math.round(viewport * SNAPS[snapNow.current]));
  }, [place, viewport]);
  useEffect(() => () => window.clearTimeout(arrival.current), []);

  useImperativeHandle(
    ref,
    () => ({
      reveal: (at) => {
        if (snapNow.current < at) glide(at);
      },
      settle: (at) => {
        if (snapNow.current !== at) glide(at);
      },
    }),
    [glide]
  );

  const grab = (y: number, t: number) => {
    const startHeight = showing();
    window.clearTimeout(arrival.current);
    drag.current = { startY: y, startHeight, samples: [{ y, t }] };
    place(startHeight);
    setMoving(true);
  };

  /** Moves with the finger; returns how far past full it has gone */
  const follow = (y: number, t: number, contentsTakeOver = false): number => {
    const d = drag.current!;
    d.samples.push({ y, t });
    if (d.samples.length > 12) d.samples.shift();
    const wanted = d.startHeight + d.startY - y;
    place(contentsTakeOver ? Math.min(full, rubberBand(wanted, heights[0], full)) : rubberBand(wanted, heights[0], full));
    return Math.max(0, wanted - full);
  };

  const release = (t: number) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const velocity = releaseSpeed(d.samples, t);
    const last = d.samples[d.samples.length - 1];
    glide(settle(heights, d.startHeight + d.startY - last.y, velocity) as Snap, velocity);
  };

  const onPointerUp = (event: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (event.type === 'pointerup' && d.samples.every((s) => Math.abs(s.y - d.startY) <= TAP)) {
      drag.current = null;
      // A tap on the handle steps up, wrapping back down from the top
      glide(snap === 2 ? 1 : ((snap + 1) as Snap));
      return;
    }
    release(event.timeStamp);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowUp') glide(Math.min(2, snap + 1) as Snap);
    else if (event.key === 'ArrowDown') glide(Math.max(0, snap - 1) as Snap);
    else if (event.key === 'Home') glide(0);
    else if (event.key === 'End') glide(2);
    else return;
    event.preventDefault();
  };

  // A finger on the contents. React's touch listeners are passive, and this has to be able to stop the page's own scroll
  const touch = useRef({ grab, follow, release, snap });
  useLayoutEffect(() => {
    touch.current = { grab, follow, release, snap };
  });
  const setContent = useCallback(
    (element: HTMLDivElement | null) => {
      content.current = element;
      scroller?.(element);
      if (!element) return;
      let start: { x: number; y: number; scroll: number } | null = null;
      /** Whose gesture this is, once it's clear */
      let holds: 'sheet' | 'page' | null = null;

      const onStart = (event: TouchEvent) => {
        const [finger] = event.touches;
        holds = event.touches.length > 1 ? 'page' : null;
        start = { x: finger.clientX, y: finger.clientY, scroll: element.scrollTop };
      };
      const onMove = (event: TouchEvent) => {
        if (!start || holds === 'page') return;
        const [finger] = event.touches;
        if (holds === null) {
          const [across, down] = [finger.clientX - start.x, finger.clientY - start.y];
          if (Math.abs(across) < 3 && Math.abs(down) < 3) return;
          const forSheet =
            event.cancelable &&
            Math.abs(down) > Math.abs(across) &&
            (down > 0 ? element.scrollTop <= 0 : touch.current.snap < 2);
          holds = forSheet ? 'sheet' : 'page';
          if (!forSheet) return;
          touch.current.grab(finger.clientY, event.timeStamp);
        }
        event.preventDefault();
        // Once the sheet is full, the rest of the same pull scrolls what's in it
        const past = touch.current.follow(finger.clientY, event.timeStamp, true);
        element.scrollTop = start.scroll + past;
      };
      const onEnd = (event: TouchEvent) => {
        if (holds === 'sheet') touch.current.release(event.timeStamp);
        start = null;
        holds = null;
      };
      element.addEventListener('touchstart', onStart, { passive: true });
      element.addEventListener('touchmove', onMove, { passive: false });
      element.addEventListener('touchend', onEnd);
      element.addEventListener('touchcancel', onEnd);
      return () => {
        element.removeEventListener('touchstart', onStart);
        element.removeEventListener('touchmove', onMove);
        element.removeEventListener('touchend', onEnd);
        element.removeEventListener('touchcancel', onEnd);
        content.current = null;
        scroller?.(null);
      };
    },
    [scroller]
  );

  return (
    <div
      ref={sheet}
      className="sheet floating-panel fixed inset-x-0 z-20 flex flex-col overflow-hidden rounded-t-3xl will-change-[translate]"
      style={{ height: full + SPARE, bottom: -SPARE }}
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
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          grab(event.clientY, event.timeStamp);
        }}
        onPointerMove={(event) => {
          if (drag.current) follow(event.clientY, event.timeStamp);
        }}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        className="group flex shrink-0 cursor-grab touch-none items-center justify-center outline-none focus-visible:bg-accent active:cursor-grabbing"
        style={{ height: HANDLE }}
      >
        <span className="h-1.5 w-10 rounded-full bg-muted-foreground/40 transition-[scale] duration-(--t-quick) ease-(--ease-out) group-active:scale-x-125 motion-reduce:transition-none" />
      </div>
      <div
        key={contentKey}
        ref={setContent}
        {...pane}
        className="no-scrollbar shrink-0 overflow-y-auto outline-none overscroll-contain pb-[env(safe-area-inset-bottom,0px)]"
        style={{ height: (moving ? full : settled) - HANDLE }}
      >
        {children}
      </div>
    </div>
  );
});
