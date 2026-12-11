/**
 * A saved trip, showing its next real departure.
 *
 * `hero` is the home screen's "your usual" card: the answer before you type.
 */

import { Link } from 'react-router-dom';
import * as utils from '@/lib/time';
import { useDirectTrips } from '@/hooks/useTrips';
import { ChevronRight } from 'lucide-react';
import { effectiveTime, rideMinutes, tripTrouble } from '@/lib/liveTime';
import { formatDuration, relativeDeparture } from '@/lib/trainInfo';
import { homePath } from '@/lib/links';
import { useNow } from '@/hooks/useNow';
import { RouteDot } from './RouteBadge';
import { Badge } from './ui/badge';
import type { SavedTrip } from '@/hooks/useSavedTrips';

interface SavedTripCardProps {
  trip: SavedTrip;
  variant?: 'row' | 'hero';
}

export function SavedTripCard({ trip, variant = 'row' }: SavedTripCardProps) {
  const now = useNow();
  const today = utils.chicagoToday();
  const { data: trips, isLoading } = useDirectTrips(
    trip.origin.stop_id,
    trip.destination.stop_id,
    today
  );

  // The next one a rider can actually take
  const next = trips.find((t) => !tripTrouble(t)) ?? null;
  const href = homePath({ from: trip.origin.stop_id, to: trip.destination.stop_id });
  const hero = variant === 'hero';
  const status = next
    ? `${next.route.route_short_name} · arrives ${utils.formatTime(effectiveTime(next.destination_arrival, next.realtime_arrival))} · ${formatDuration(rideMinutes(next))}`
    : isLoading
      ? 'Checking the schedule…'
      : 'No more direct trains today';

  return (
    <Link
      to={href}
      className="group flex items-center gap-4 rounded-xl border bg-card px-4 py-3.5 shadow-xs transition-colors outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-5"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {hero && <span className="text-xs font-medium text-muted-foreground">Your usual</span>}
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
          {next && <RouteDot route={next.route} />}
          <span className="truncate">
            {trip.origin.stop_name} &rarr; {trip.destination.stop_name}
          </span>
        </span>
        <span className="truncate text-xs text-muted-foreground tabular-nums">{status}</span>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className={`font-semibold tracking-tight tabular-nums ${hero ? 'text-2xl' : 'text-base'}`}>
          {next ? utils.formatTime(effectiveTime(next.origin_departure, next.realtime)) : '—'}
        </span>
        {next && (
          <Badge variant="secondary" className="tabular-nums">
            {relativeDeparture(effectiveTime(next.origin_departure, next.realtime), now)}
          </Badge>
        )}
      </div>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
