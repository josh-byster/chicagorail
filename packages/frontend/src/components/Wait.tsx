import { cn } from '@/lib/utils';
import { Rolling } from './Rolling';

/**
 * The answer in a row: a wait ("4 min", "Due") or a clock time ("6:30 PM"), its
 * figure large and its unit small. The size comes from `className`.
 */
export function Wait({ children, className }: { children: string; className?: string }) {
  const [figure, ...unit] = children.split(/\s/);
  return (
    <span className={cn('leading-none font-semibold tracking-tight whitespace-nowrap tabular-nums', className)}>
      <Rolling>{figure}</Rolling>
      {unit.length > 0 && (
        <span className="text-[max(0.42em,13px)] font-medium tracking-normal text-muted-foreground"> {unit.join(' ')}</span>
      )}
    </span>
  );
}
