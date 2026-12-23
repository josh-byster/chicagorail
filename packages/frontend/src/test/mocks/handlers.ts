/**
 * MSW request handlers that answer like the v1 API, typed by the generated
 * schema, so tests that use them also exercise lib/api.ts's conversions.
 */

import { http, HttpResponse } from 'msw';
import { API_CONFIG } from '@/config';
import type { components } from '@/lib/api-schema';

type Schemas = components['schemas'];
const base = `${API_CONFIG.origin}/v1`;

export const wireRoute = (route_id: string, long_name: string): Schemas['Route'] => ({
  route_id,
  name: long_name,
  short_name: route_id,
  long_name,
  color: '005DAA',
  text_color: 'FFFFFF',
  description: null,
  type: 2,
  url: null,
});

export const wireStop = (stop_id: string, name: string, also_known_as: string[] = []): Schemas['Stop'] => ({
  stop_id,
  name,
  also_known_as,
  description: null,
  lat: 41.88,
  lon: -87.64,
  zone_id: '1',
  url: null,
  wheelchair_boarding: 'accessible',
  route_ids: [],
});

const scheduled: Schemas['Realtime'] = { state: 'scheduled', delay_seconds: null, predicted: null };

export const wireEvent = (
  trip_id: string,
  at: string,
  overrides: { direction_id?: 0 | 1; route?: Schemas['RouteRef']; realtime?: Schemas['Realtime'] } = {}
): Schemas['StopEvent'] => ({
  trip: {
    trip_id,
    route_id: overrides.route?.route_id ?? 'UP-N',
    headsign: overrides.direction_id === 1 ? 'Chicago OTC' : 'Kenosha',
    short_name: null,
    direction_id: overrides.direction_id ?? 0,
    direction: overrides.direction_id === 1 ? 'inbound' : 'outbound',
    origin: { stop_id: 'OTC', name: 'Chicago OTC' },
    destination: { stop_id: 'KENOSHA', name: 'Kenosha' },
  },
  route: overrides.route ?? wireRoute('UP-N', 'Union Pacific North'),
  service_date: at.slice(0, 10),
  alerts: [],
  stop_sequence: 1,
  scheduled: at,
  realtime: overrides.realtime ?? scheduled,
  pickup: 'regular',
  drop_off: 'regular',
});

const stops = [
  wireStop('OTC', 'Chicago OTC', ['Ogilvie']),
  wireStop('CUS', 'Chicago Union Station', ['Union Station']),
  wireStop('MILLENNIUM', 'Millennium Station'),
  wireStop('LSS', 'LaSalle Street'),
];

const realtimeStatus: Schemas['RealtimeStatus'] = { configured: true, available: true, fetched_at: '2026-11-27T17:00:00-06:00' };

export const handlers = [
  http.get(`${base}/routes`, () =>
    HttpResponse.json<Schemas['RoutesResponse']>({
      routes: [wireRoute('UP-N', 'Union Pacific North'), wireRoute('BNSF', 'BNSF Railway'), wireRoute('ME', 'Metra Electric')],
    })
  ),

  http.get(`${base}/stops`, ({ request }) => {
    const q = new URL(request.url).searchParams.get('q')?.toLowerCase() ?? '';
    const matches = stops.filter((s) => [s.name, ...s.also_known_as].some((n) => n.toLowerCase().includes(q)));
    return HttpResponse.json<Schemas['StopsResponse']>({ stops: matches.map((s) => ({ ...s, distance_meters: null })) });
  }),

  http.get(`${base}/stops/:stopId/departures`, ({ params }) =>
    HttpResponse.json<Schemas['StopEventsResponse']>({
      stop: wireStop(String(params.stopId), `${String(params.stopId)} Station`),
      events: [
        wireEvent('trip-1', '2026-11-27T08:30:00-06:00'),
        wireEvent('trip-2', '2026-11-27T09:00:00-06:00', { direction_id: 1, route: wireRoute('BNSF', 'BNSF Railway') }),
      ],
      window: { after: '2026-11-27T08:00:00-06:00', before: '2026-11-28T08:00:00-06:00' },
      alerts: [],
      realtime: realtimeStatus,
      generated_at: '2026-11-27T08:00:00-06:00',
    })
  ),

  http.get(`${base}/trips`, ({ request }) => {
    const url = new URL(request.url);
    return HttpResponse.json<Schemas['DirectTripsResponse']>({
      origin: wireStop(url.searchParams.get('origin') ?? 'A', 'Origin'),
      destination: wireStop(url.searchParams.get('destination') ?? 'B', 'Destination'),
      trips: [],
      window: { after: '2026-11-27T08:00:00-06:00', before: '2026-11-28T08:00:00-06:00' },
      alerts: [],
      realtime: realtimeStatus,
      generated_at: '2026-11-27T08:00:00-06:00',
    });
  }),

  http.get(`${base}/feed`, () =>
    HttpResponse.json<Schemas['FeedResponse']>({
      schedule: {
        version: 'test',
        agency_name: 'Metra',
        timezone: 'America/Chicago',
        valid_from: '2026-01-01',
        valid_to: '2026-12-31',
        source: 'bundled',
        loaded_at: '2026-11-27T06:00:00-06:00',
        last_refresh_error: null,
      },
      runs_out: {
        metra: { last_day: '2026-12-31', days_left: 34 },
        cta: { last_day: '2026-12-31', days_left: 34 },
      },
      realtime: realtimeStatus,
    })
  ),
];
