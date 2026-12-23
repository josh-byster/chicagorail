import type { Route } from '@/types/transit';
import { inkOn } from '@/lib/color';
import { Chip } from './Chip';
import { RouteMark } from './RouteBadge';

interface RouteFilterButtonsProps {
  routes: Route[];
  selectedRoute: string | undefined;
  onFilterChange: (routeId: string | undefined) => void;
  /** Label for the unfiltered state */
  allLabel?: string;
  /** Trailing content (e.g. an "add destination" chip or a result count) */
  suffix?: React.ReactNode;
}

export function RouteFilterButtons({
  routes,
  selectedRoute,
  onFilterChange,
  allLabel = 'All lines',
  suffix,
}: RouteFilterButtonsProps) {
  if (routes.length === 0) {
    return null;
  }

  return (
    // One row to swipe by touch, wrapping where there's a mouse. Padded so focus rings aren't cut off
    <div className="no-scrollbar -mx-5 -my-1 flex gap-1.5 overflow-x-auto px-5 py-1 pointer-fine:mx-0 pointer-fine:flex-wrap pointer-fine:overflow-visible pointer-fine:px-0">
      <Chip selected={!selectedRoute} onClick={() => onFilterChange(undefined)}>
        {allLabel}
      </Chip>
      {routes.map((route) => (
        <Chip
          key={route.route_id}
          selected={selectedRoute === route.route_id}
          onClick={() => onFilterChange(route.route_id)}
          style={
            selectedRoute === route.route_id
              ? { background: `#${route.route_color}`, color: inkOn(route.route_color) }
              : undefined
          }
        >
          {selectedRoute !== route.route_id && <RouteMark route={route} />}
          {route.route_short_name}
        </Chip>
      ))}
      {suffix}
    </div>
  );
}
