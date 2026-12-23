import { TrainFront } from 'lucide-react';
import { inkOn } from '@/lib/color';
import { cn } from '@/lib/utils';
import type { Route } from '@/types/transit';

interface RouteBadgeProps {
  route: Route;
  className?: string;
}

const fill = (route: Route) => ({ backgroundColor: `#${route.route_color}`, color: inkOn(route.route_color) });

/** A line's short name on its colour, like the sign on the platform */
export function RouteBadge({ route, className }: RouteBadgeProps) {
  return (
    <span
      className={cn('inline-flex h-5 items-center rounded-md px-1.5 text-xs font-bold whitespace-nowrap', className)}
      style={fill(route)}
      title={route.route_long_name}
    >
      {route.route_short_name}
    </span>
  );
}

/** A train on its line's colour, to start a row */
export function RouteTile({ route, className }: { route: Route; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('flex size-8 shrink-0 items-center justify-center rounded-[10px]', className)}
      style={fill(route)}
    >
      <TrainFront className="size-[55%]" />
    </span>
  );
}

/** A line's tile with its name on it, to start a row where trains are on more than one line */
export function LineTile({ route, off = false }: { route: Route; /** Its train isn't running */ off?: boolean }) {
  return (
    <span
      className={cn(
        'flex size-11 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold tracking-tight whitespace-nowrap',
        off && 'bg-muted text-muted-foreground'
      )}
      style={off ? undefined : fill(route)}
      title={route.route_long_name}
    >
      {route.route_short_name}
    </span>
  );
}

/** Where every train is on the same line, its colour alone, down the side of the row */
export function LineBar({ route, off = false }: { route: Route; off?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="block h-12 w-1 rounded-full bg-hairline-strong"
      style={off ? undefined : { background: `#${route.route_color}` }}
    />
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
