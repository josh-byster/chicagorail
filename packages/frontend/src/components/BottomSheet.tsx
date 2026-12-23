/**
 * A sheet over the full-screen map on phones, dragged by its handle between
 * three heights: low (the map first), middle, and nearly full.
 *
 * A quick flick moves one height in its direction; a slow drag settles on the
 * nearest. The content scrolls inside the sheet at any height.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';

/** Heights as fractions of the screen */
const SNAPS = [0.22, 0.55, 0.92] as const;
export type Snap = 0 | 1 | 2;
/** px/ms: faster than this on release counts as a flick */
const FLICK = 0.45;

export interface BottomSheetHandle {
  /** Raise the sheet to at least this height and show its content from the top */
  reveal: (snap: Snap) => void;
}

interface BottomSheetProps {
  children: ReactNode;
  /** The height the sheet settles at, in px, for framing the map above it */
  onHeightChange?: (px: number) => void;
  initial?: Snap;
  /** Which screen the content is; a new one starts from its top */
  contentKey?: string;
}

export const BottomSheet = forwardRef<BottomSheetHandle, BottomSheetProps>(function BottomSheet(
  { children, onHeightChange, initial = 1, contentKey },
  ref
) {
  const [viewport, setViewport] = useState(() => window.innerHeight);
  const [snap, setSnap] = useState<Snap>(initial);
  /** Height while a finger is on the handle; null when settled */
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const drag = useRef<{ startY: number; startHeight: number; lastY: number; lastT: number; v: number } | null>(null);
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const on = () => setViewport(window.innerHeight);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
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

  const onPointerDown = (event: React.PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startY: event.clientY, startHeight: settled, lastY: event.clientY, lastT: event.timeStamp, v: 0 };
    setDragHeight(settled);
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dt = Math.max(1, event.timeStamp - d.lastT);
    d.v = (d.lastY - event.clientY) / dt; // up is positive
    d.lastY = event.clientY;
    d.lastT = event.timeStamp;
    const min = heightOf(0) * 0.8;
    const max = heightOf(2);
    setDragHeight(Math.min(max, Math.max(min, d.startHeight + (d.startY - event.clientY))));
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || dragHeight === null) return setDragHeight(null);
    const moved = Math.abs(dragHeight - d.startHeight) > 6;
    let next: Snap;
    if (!moved) {
      // A tap on the handle steps up, wrapping back down from the top
      next = snap === 2 ? 1 : ((snap + 1) as Snap);
    } else if (Math.abs(d.v) > FLICK) {
      // A flick goes to the next height past where the finger let go, in its direction
      const all = [0, 1, 2] as const;
      next =
        d.v > 0
          ? (all.find((s) => heightOf(s) > dragHeight) ?? 2)
          : ([...all].reverse().find((s) => heightOf(s) < dragHeight) ?? 0);
    } else {
      next = ([0, 1, 2] as const).reduce((best, s) =>
        Math.abs(heightOf(s) - dragHeight) < Math.abs(heightOf(best) - dragHeight) ? s : best
      );
    }
    setSnap(next);
    setDragHeight(null);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowUp') setSnap((s) => Math.min(2, s + 1) as Snap);
    else if (event.key === 'ArrowDown') setSnap((s) => Math.max(0, s - 1) as Snap);
    else return;
    event.preventDefault();
  };

  const height = dragHeight ?? settled;

  return (
    <div
      className={`sheet fixed inset-x-0 bottom-0 z-20 flex flex-col overflow-hidden rounded-t-3xl floating-panel ${
        dragHeight === null
          ? 'transition-[height] duration-[380ms] ease-[cubic-bezier(0.2,0.9,0.25,1)] motion-reduce:transition-none'
          : ''
      }`}
      style={{ height }}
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
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        className="flex h-6 shrink-0 cursor-grab touch-none items-center justify-center outline-none focus-visible:bg-accent active:cursor-grabbing"
      >
        <span className="h-1.5 w-10 rounded-full bg-muted-foreground/30" />
      </div>
      <div
        key={contentKey}
        ref={content}
        className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom,0px)]"
      >
        {children}
      </div>
    </div>
  );
});
