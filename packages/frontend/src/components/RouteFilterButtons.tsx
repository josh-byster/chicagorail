import type { Route } from '@/types/transit';
import { Chip } from './Chip';
import { RouteDot } from './RouteBadge';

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
    <div className="flex flex-wrap gap-1.5">
      <Chip selected={!selectedRoute} onClick={() => onFilterChange(undefined)}>
        {allLabel}
      </Chip>
      {routes.map((route) => (
        <Chip
          key={route.route_id}
          selected={selectedRoute === route.route_id}
          onClick={() => onFilterChange(route.route_id)}
        >
          <RouteDot route={route} />
          {route.route_short_name}
        </Chip>
      ))}
      {suffix}
    </div>
  );
}
