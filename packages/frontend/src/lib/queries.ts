/**
 * Everything the website asks the API for: how each answer is cached, and how
 * long it stays true.
 *
 * Two kinds of answer. The schedule (stations, what connects to what) hardly
 * changes. Anything with a time in it is live, and asked for again while it's
 * on screen.
 */

import { queryOptions, replaceEqualDeep, type QueryClient } from '@tanstack/react-query';
import { isL } from '@/map/cta';
import type { GetTripDetailsResponse } from '@/types/transit';
import { api } from './api';
import { screen, type Question } from './homeQuestion';
import { chicagoToday } from './time';
import { withLastWord } from './trainInfo';

const SCHEDULE = { staleTime: 5 * 60_000 };
const LIVE = { staleTime: 10_000, refetchInterval: 30_000 };
/** Longer than any Metra ride, late trains included */
const UNDERWAY_LOOKBACK_MS = 4 * 60 * 60_000;
/** Trains on the map move more often than boards change */
const MOVING = { staleTime: 7_500, refetchInterval: 15_000 };
/** Alerts are written by hand, so there's no rush */
const NOTICES = { staleTime: 30_000, refetchInterval: 60_000 };

export const queries = {
  stations: () => queryOptions({ ...SCHEDULE, queryKey: ['stations'], queryFn: ({ signal }) => api.getStations({ signal }) }),

  station: (stopId: string) =>
    queryOptions({
      ...SCHEDULE,
      queryKey: ['station', stopId],
      queryFn: ({ signal }) => api.getStop(stopId, { signal }),
      enabled: !!stopId,
    }),

  /** Where direct trains go from (filling "to") or come from (filling "from") a station */
  reachable: (stopId: string, field: 'from' | 'to', date: string) =>
    queryOptions({
      ...SCHEDULE,
      queryKey: ['reachable', stopId, field, date],
      queryFn: ({ signal }) => api.getReachable(stopId, field, date, { signal }),
      enabled: !!stopId,
    }),

  board: (stopId: string, date: string, routeId?: string) =>
    queryOptions({
      ...LIVE,
      queryKey: ['board', stopId, date, routeId],
      queryFn: ({ signal }) => api.getBoard(stopId, { date, routeId }, { signal }),
      enabled: !!stopId,
    }),

  directTrips: (from: string, to: string, date: string) =>
    queryOptions({
      ...LIVE,
      queryKey: ['direct-trips', from, to, date],
      queryFn: ({ signal }) => api.findDirectTrips(from, to, { date }, { signal }),
      enabled: !!from && !!to,
    }),

  /**
   * Direct trains that left the origin in the last few hours, so a rider on
   * one still sees it after it drops off the list of trains to catch
   */
  directTripsUnderway: (from: string, to: string) =>
    queryOptions({
      ...LIVE,
      queryKey: ['direct-trips-underway', from, to],
      queryFn: ({ signal }) => {
        // To the minute, so that index.html can ask for the same ahead of this
        const now = Math.ceil(Date.now() / 60_000) * 60_000;
        const after = new Date(now - UNDERWAY_LOOKBACK_MS).toISOString();
        return api.findDirectTrips(from, to, { after, before: new Date(now).toISOString(), limit: 50 }, { signal });
      },
      enabled: !!from && !!to,
    }),

  train: (tripId: string, serviceDate?: string) =>
    queryOptions({
      ...LIVE,
      queryKey: ['train', tripId, serviceDate],
      queryFn: ({ signal }) => api.getTripDetails(tripId, serviceDate, { signal }),
      structuralSharing: (before, trip) =>
        replaceEqualDeep(
          before,
          withLastWord(before as GetTripDetailsResponse | undefined, trip as GetTripDetailsResponse, Date.now())
        ),
      enabled: !!tripId,
    }),

  runningTrains: (agency: 'metra' | 'cta') =>
    queryOptions({
      ...MOVING,
      queryKey: ['running-trains', agency],
      queryFn: ({ signal }) => api.getVehicles(agency, { signal }),
    }),

  alerts: (agency: 'metra' | 'cta') =>
    queryOptions({ ...NOTICES, queryKey: ['alerts', agency], queryFn: ({ signal }) => api.getAlerts(agency, { signal }) }),
};

/** What the screen a question opens is waiting for, in good time. Nothing is asked for that's still fresh. */
export function askAhead(client: QueryClient, question: Question): void {
  const { date, route } = question;
  const shown = screen(question);
  switch (shown.kind) {
    case 'train':
      void client.prefetchQuery(queries.train(shown.tripId, shown.serviceDate ?? undefined));
      break;
    case 'board':
      void client.prefetchQuery(queries.board(shown.stopId, date, route));
      break;
    case 'trip':
      void client.prefetchQuery(queries.directTrips(shown.from, shown.to, date));
      if (date === chicagoToday() && !isL(shown.from)) void client.prefetchQuery(queries.directTripsUnderway(shown.from, shown.to));
  }
}
