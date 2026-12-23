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

export function RouteDot({ route, className }: { route: Route; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('size-2 shrink-0 rounded-full', className)}
      style={{ backgroundColor: `#${route.route_color}` }}
    />
  );
}
