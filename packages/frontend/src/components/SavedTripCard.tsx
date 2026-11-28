/**
 * A saved trip, showing its next real departure.
 *
 * `hero` is the home screen's "your usual" card: the answer before you type.
 */

import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import * as utils from '@/lib/time';
import { useDirectTrips } from '@/hooks/useTrips';
import { APP_CONFIG } from '@/config';
import { ChevronRight } from 'lucide-react';
import { formatDuration, relativeDeparture } from '@/lib/trainInfo';
import { RouteDot } from './RouteBadge';
import { Badge } from './ui/badge';
import type { SavedTrip } from '@/hooks/useSavedTrips';

interface SavedTripCardProps {
  trip: SavedTrip;
  variant?: 'row' | 'hero';
}

export function SavedTripCard({ trip, variant = 'row' }: SavedTripCardProps) {
  const today = format(new Date(), APP_CONFIG.dateFormats.url);
  const { data: trips, isLoading } = useDirectTrips(
    trip.origin.stop_id,
    trip.destination.stop_id,
    today
  );

  const next = trips[0] ?? null;
  const href = `/?from=${encodeURIComponent(trip.origin.stop_id)}&to=${encodeURIComponent(trip.destination.stop_id)}`;
  const hero = variant === 'hero';
  const status = next
    ? `${next.route.route_short_name} · arrives ${utils.formatTime(next.destination_arrival)} · ${formatDuration(next.duration_minutes)}`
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
          {next ? utils.formatTime(next.origin_departure) : '—'}
        </span>
        {next && (
          <Badge variant="secondary" className="tabular-nums">
            {relativeDeparture(next.origin_departure)}
          </Badge>
        )}
      </div>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
