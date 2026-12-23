import { cn } from '@/lib/utils';
import { Ticker } from './Ticker';

/**
 * The answer in a row: a wait ("4 min", "Due") or a clock time ("6:30 PM"), its
 * figure large and its unit small. The size comes from `className`.
 */
export function Wait({ children, className }: { children: string; className?: string }) {
  const [figure, ...unit] = children.split(/\s/);
  return (
    // The line height goes last: a text size after it would put it back to the page's, and a third more air around the figure
    <span className={cn('font-semibold tracking-tight whitespace-nowrap tabular-nums', className, 'leading-none')}>
      <Ticker>{figure}</Ticker>
      {unit.length > 0 && (
        <span className="text-[max(0.42em,13px)] font-medium tracking-normal text-muted-foreground"> {unit.join(' ')}</span>
      )}
    </span>
  );
}
