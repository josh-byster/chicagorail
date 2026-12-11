/**
 * A saved trip, showing its next real departure.
 */

import { Link } from 'react-router-dom';
import * as utils from '@/lib/time';
import { useDirectTrips } from '@/hooks/useTrips';
import { ChevronRight } from 'lucide-react';
import { expected, nextTrip, rideMinutes } from '@/lib/liveTime';
import { homePath } from '@/lib/links';
import { useNow } from '@/hooks/useNow';
import { RouteDot } from './RouteBadge';
import { Badge } from './ui/badge';
import type { SavedTrip } from '@/hooks/useSavedTrips';

interface SavedTripCardProps {
  trip: SavedTrip;
}

export function SavedTripCard({ trip }: SavedTripCardProps) {
  const now = useNow();
  const today = utils.chicagoToday();
  const { trips, error } = useDirectTrips(
    trip.origin.stop_id,
    trip.destination.stop_id,
    today
  );

  const next = trips && nextTrip(trips, now);
  const href = homePath({ from: trip.origin.stop_id, to: trip.destination.stop_id });
  const status = next
    ? `${next.route.route_short_name} · arrives ${utils.formatTime(expected(next.arrival))} · ${utils.formatDuration(rideMinutes(next))}`
    : error
      ? 'Couldn’t check for trains'
      : trips
        ? 'No more direct trains today'
        : 'Checking the schedule…';

  return (
    <Link
      to={href}
      className="group flex items-center gap-4 rounded-xl border bg-card px-4 py-3.5 shadow-xs transition-colors outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-5"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
          {next && <RouteDot route={next.route} />}
          <span className="truncate">
            {trip.origin.stop_name} &rarr; {trip.destination.stop_name}
          </span>
        </span>
        <span className="truncate text-xs text-muted-foreground tabular-nums">{status}</span>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-base font-semibold tracking-tight tabular-nums">
          {next ? utils.formatTime(expected(next.departure)) : '—'}
        </span>
        {next && (
          <Badge variant="secondary" className="tabular-nums">
            {utils.relativeDeparture(expected(next.departure), now)}
          </Badge>
        )}
      </div>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
