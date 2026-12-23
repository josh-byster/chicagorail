interface Dot {
  x: number;
  y: number;
}

/** The dot closest to the pointer, if any is within `reach` pixels */
export function nearest<T extends Dot>(pointer: Dot, dots: readonly T[], reach: number): T | null {
  let best: T | null = null;
  let closest = reach;
  for (const dot of dots) {
    const distance = Math.hypot(dot.x - pointer.x, dot.y - pointer.y);
    if (distance > closest) continue;
    best = dot;
    closest = distance;
  }
  return best;
}
