/**
 * Saved page - trips and stations you use most
 */

import { Link } from 'react-router-dom';
import { BackLink } from '@/components/BackLink';
import { SavedTripCard } from '@/components/SavedTripCard';
import { useSavedTrips } from '@/hooks/useSavedTrips';
import { useRecentStops } from '@/hooks/useRecent';
import { homePath } from '@/lib/links';
import { useSEO } from '@/hooks/useSEO';

export function Saved() {
  const { data: savedTrips } = useSavedTrips();
  const { data: recentStops } = useRecentStops();

  useSEO({ title: 'Saved trips - Chicago Rail' });

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pt-6 pb-16 sm:px-6 sm:pt-8">
      <BackLink />

      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Saved</h1>
        <p className="text-sm text-muted-foreground">Trips and stations you use most.</p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">Trips</h2>
        {savedTrips.length === 0 ? (
          <div className="rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
            Save a trip from any set of results and it shows up here, with its next train.
          </div>
        ) : (
          savedTrips.map((trip) => (
            <SavedTripCard
              key={`${trip.origin.stop_id}-${trip.destination.stop_id}`}
              trip={trip}
            />
          ))
        )}
      </section>

      {recentStops.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-muted-foreground">Stations</h2>
          <div className="flex flex-wrap gap-1.5">
            {recentStops.map((stop) => (
              <Link
                key={stop.stop_id}
                to={homePath({ from: stop.stop_id })}
                className="inline-flex h-8 items-center rounded-md border bg-background px-3 text-sm font-medium shadow-xs transition-colors hover:bg-accent dark:bg-input/30"
              >
                {stop.stop_name}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
