import { cn } from '@/lib/utils';
import type { Route } from '@/types/transit';

interface RouteBadgeProps {
  route: Route;
  /** Board rows align badges to a common width */
  wide?: boolean;
  className?: string;
}

/** A line's short name with its colour as a dot: quiet enough to repeat on every row. */
export function RouteBadge({ route, wide = false, className }: RouteBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-md border bg-background px-2 text-xs font-medium whitespace-nowrap dark:bg-input/30',
        wide && 'min-w-[4.25rem]',
        className
      )}
      title={route.route_long_name}
    >
      <RouteDot route={route} />
      {route.route_short_name}
    </span>
  );
}

export function RouteDot({ route, className }: { route: Route; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('size-2 shrink-0 rounded-full', className)}
      style={{ backgroundColor: `#${route.route_color}` }}
    />
  );
}
