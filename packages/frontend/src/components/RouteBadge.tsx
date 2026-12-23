import { TrainFront } from 'lucide-react';
import type { CSSProperties } from 'react';
import { inkOn } from '@/lib/color';
import { cn } from '@/lib/utils';
import type { Route } from '@/types/transit';

interface RouteProps {
  route: Route;
  className?: string;
}

/** For `line-fill`, which lightens the darkest colours in the dark */
const line = (route: Route) => ({ '--line': `#${route.route_color}` }) as CSSProperties;

/** A line's colour beside its name: upright like `LineBar`, since a round dot means live */
export function RouteMark({ route, className }: RouteProps) {
  return <span aria-hidden="true" className={cn('line-fill h-3 w-1 shrink-0 rounded-full', className)} style={line(route)} />;
}

/** A line's short name beside its colour */
export function RouteBadge({ route, className }: RouteProps) {
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 text-[13px] leading-5 font-semibold whitespace-nowrap', className)}
      title={route.route_long_name}
    >
      <RouteMark route={route} />
      {route.route_short_name}
    </span>
  );
}

/** Which line a row's train is on: its colour alone, down the side, as tall as the row's text unless told */
export function LineBar({ route, off = false, className }: RouteProps & { /** Its train isn't running */ off?: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-grow
      className={cn('block h-11 w-1 shrink-0 rounded-full', off ? 'bg-hairline-strong' : 'line-fill', className)}
      style={off ? undefined : line(route)}
    />
  );
}

/** A train, as the map draws it, where one stands on its line */
export function TrainMarker({ route, className }: RouteProps) {
  return (
    <span
      aria-hidden="true"
      className={cn('flex size-7 shrink-0 items-center justify-center rounded-[9px]', className)}
      style={{ backgroundColor: `#${route.route_color}`, color: inkOn(route.route_color) }}
    >
      <TrainFront className="size-[55%]" />
    </span>
  );
}
