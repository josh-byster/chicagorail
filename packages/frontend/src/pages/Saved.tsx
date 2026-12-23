/**
 * Saved: trips kept from results, and stations looked up lately, each with its
 * next train. A screen of the same panel as everything else (see `Home`).
 */

import { ArrowRight, Search } from 'lucide-react';
import { SavedTripCard } from '@/components/SavedTripCard';
import { StationNext } from '@/components/UpNext';
import { Button } from '@/components/ui/button';
import { useFlip } from '@/hooks/useFlip';
import { useRecentStops } from '@/hooks/useRecent';
import { useSavedTrips } from '@/hooks/useSavedTrips';
import type { EntryPoint } from '@/lib/links';

export function Saved({ onEnter }: { onEnter: (entry: EntryPoint) => void }) {
  const { data: savedTrips } = useSavedTrips();
  const { data: recentStops } = useRecentStops();
  const list = useFlip<HTMLUListElement>();

  return (
    <div className="flex flex-col gap-7">
      <h1 className="text-[28px] leading-tight font-semibold tracking-tight">Saved</h1>

      {savedTrips.length === 0 ? (
        <div className="flex flex-col gap-5 rounded-2xl bg-card p-5">
          <TripSketch />
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-semibold tracking-tight">Your usual trip, one tap away</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Save a trip from any set of results and it shows up here, with its next train.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className="h-11 flex-1" onClick={() => onEnter('trip')}>
              Plan a trip
              <ArrowRight data-icon="inline-end" />
            </Button>
            <Button variant="secondary" className="h-11 flex-1" onClick={() => onEnter('station')}>
              <Search data-icon="inline-start" />
              Find a station
            </Button>
          </div>
        </div>
      ) : (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold tracking-tight">Trips</h2>
          <ul ref={list} className="relative flex flex-col gap-2.5">
            {savedTrips.map((trip) => {
              const key = `${trip.origin.stop_id}-${trip.destination.stop_id}`;
              return (
                <li key={key} data-flip={key}>
                  <SavedTripCard trip={trip} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {recentStops.length > 0 && (
        <section className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold tracking-tight">Recent stations</h2>
          <ul className="-mx-2 flex flex-col">
            {recentStops.map((stop) => (
              <li key={stop.stop_id}>
                <StationNext stop={stop} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** From here to there, kept: draws once, like the planner's lines */
function TripSketch() {
  return (
    <svg
      viewBox="0 0 160 44"
      fill="none"
      aria-hidden="true"
      className="saved-sketch h-11 w-40 stroke-foreground"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M16 32 H58 Q66 32 71 26 L78 18 Q83 12 91 12 H132" pathLength="1" />
      <circle cx="10" cy="32" r="6" />
      <g className="saved-sketch-mark">
        <path d="M134 3 h16 v20 l-8 -6 l-8 6 z" className="fill-foreground" />
      </g>
    </svg>
  );
}
