import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { API_CONFIG } from '@/config';
import { ApiError } from '@/shared/lib';
import { server } from '@/test/mocks/server';
import { wireEvent, wireRoute, wireStop } from '@/test/mocks/handlers';
import type { components } from './api-schema';
import { api, toPrediction } from './api';
import { chicagoMidnight, formatTime } from './time';
import { delayLabel, rideMinutes, tripTrouble } from './liveTime';
import { trainPath } from './links';
import { searchStations } from './stations';
import { createMockRoute } from '@/test/utils/factories';
import type { DirectTrip } from '@/types/transit';

type Schemas = components['schemas'];
const base = `${API_CONFIG.origin}/v1`;

const tripResponse = (service_date: string): Schemas['TripInstanceResponse'] => ({
  trip: wireEvent('T2', `${service_date}T23:50:00-06:00`).trip,
  route: wireRoute('UP-N', 'Union Pacific North'),
  service_date,
  canceled: false,
  calls: [],
  vehicle: null,
  stop_index: null,
  realtime: { configured: true, available: true, fetched_at: null },
  generated_at: `${service_date}T23:00:00-06:00`,
});

describe('toPrediction', () => {
  it('drops "scheduled" and keeps live states', () => {
    expect(toPrediction({ state: 'scheduled', delay_seconds: null, predicted: null })).toBeUndefined();
    expect(toPrediction({ state: 'late', delay_seconds: 300, predicted: '2026-11-27T18:46:00-06:00' })).toEqual({
      status: 'late',
      delay_seconds: 300,
      predicted_time: '2026-11-27T18:46:00-06:00',
    });
    expect(toPrediction({ state: 'canceled', delay_seconds: null, predicted: null })).toEqual({
      status: 'canceled',
      delay_seconds: 0,
    });
  });

  it('labels canceled and skipped stops for riders', () => {
    expect(delayLabel({ status: 'canceled', delay_seconds: 0 })).toBe('Canceled');
    expect(delayLabel({ status: 'skipped', delay_seconds: 0 })).toBe('Not stopping');
  });
});

describe('api', () => {
  it('maps departures, keeping the service date and direction', async () => {
    const res = await api.getBoard('departures', 'OTC');
    expect(res.stop.stop_name).toBe('OTC Station');
    expect(res.rows.map((d) => [d.tripId, d.inbound, d.serviceDate])).toEqual([
      ['trip-1', false, '2026-11-27'],
      ['trip-2', true, '2026-11-27'],
    ]);
    expect(res.rows[0]?.realtime).toBeUndefined();
  });

  it('asks for one service day: a future date from midnight Chicago time, today from now', async () => {
    const seen: Array<[string | null, string | null]> = [];
    server.use(
      http.get(`${base}/stops/:stopId/departures`, ({ request }) => {
        const q = new URL(request.url).searchParams;
        seen.push([q.get('after'), q.get('before')]);
        return HttpResponse.json<Schemas['StopEventsResponse']>({
          stop: wireStop('CUS', 'Chicago Union Station'),
          events: [],
          window: { after: '2026-11-27T00:00:00-06:00', before: '2026-11-28T00:00:00-06:00' },
          realtime: { configured: true, available: false, fetched_at: null },
          generated_at: '2026-11-27T00:00:00-06:00',
        });
      })
    );
    await api.getBoard('departures', 'CUS', { date: '2030-03-10' });
    await api.getBoard('departures', 'CUS');
    expect(seen[0]).toEqual(['2030-03-10T00:00:00-06:00', '2030-03-11T04:00:00-05:00']);
    expect(seen[1]?.[0]).toBeNull();
  });

  it("leaves out the next day's trains", async () => {
    server.use(
      http.get(`${base}/stops/:stopId/departures`, () =>
        HttpResponse.json<Schemas['StopEventsResponse']>({
          stop: wireStop('CUS', 'Chicago Union Station'),
          events: [
            wireEvent('tonight', '2026-07-04T23:30:00-05:00'),
            wireEvent('after-midnight', '2026-07-05T00:40:00-05:00'),
            { ...wireEvent('tomorrow', '2026-07-05T05:10:00-05:00'), service_date: '2026-07-05' },
          ].map((e, i) => (i === 1 ? { ...e, service_date: '2026-07-04' } : e)),
          window: { after: '2026-07-04T00:00:00-05:00', before: '2026-07-05T04:00:00-05:00' },
          realtime: { configured: true, available: false, fetched_at: null },
          generated_at: '2026-07-04T00:00:00-05:00',
        })
      )
    );
    const res = await api.getBoard('departures', 'CUS', { date: '2026-07-04' });
    expect(res.rows.map((d) => d.tripId)).toEqual(['tonight', 'after-midnight']);
  });

  it('leaves it to the API which run is meant when there is no service date', async () => {
    server.use(http.get(`${base}/trips/:tripId`, () => HttpResponse.json(tripResponse('2026-11-27'))));
    const trip = await api.getTripDetails('T2');
    expect(trip.service_date).toBe('2026-11-27');
  });

  it('turns problem responses into ApiError with the problem type as code', async () => {
    server.use(
      http.get(`${base}/stops/:stopId/departures`, () =>
        HttpResponse.json(
          { type: 'https://api.chicagorail.app/problems/stop-not-found', status: 404, title: 'Stop not found', stop_id: 'NOPE' },
          { status: 404, headers: { 'content-type': 'application/problem+json' } }
        )
      )
    );
    const error = await api.getBoard('departures', 'NOPE').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('stop-not-found');
    expect((error as ApiError).status).toBe(404);
  });

  it('finds stations by the names riders use', async () => {
    const found = searchStations(await api.getStations(), 'ogilvie');
    expect(found.map((s) => s.stop_id)).toEqual(['OTC']);
  });
});

describe('time', () => {
  it('shows Chicago time whatever the browser zone', () => {
    expect(formatTime('2026-11-27T23:05:00Z')).toBe('5:05 PM');
  });

  it("computes midnight's offset on daylight saving change days", () => {
    expect(chicagoMidnight('2026-03-08')).toBe('2026-03-08T00:00:00-06:00');
    expect(chicagoMidnight('2026-03-09')).toBe('2026-03-09T00:00:00-05:00');
    expect(chicagoMidnight('2026-11-01')).toBe('2026-11-01T00:00:00-05:00');
  });

  it('train links open the train in place, keeping the query and carrying the service date', () => {
    expect(trainPath('T 1', '2026-11-27', '?from=A&to=B')).toBe('/?from=A&to=B&train=T+1&service_date=2026-11-27');
  });
});

describe('live times', () => {
  const trip = (overrides: Partial<DirectTrip>): DirectTrip => ({
    route: createMockRoute(),
    trip_id: 'T1',
    train_number: '1',
    trip_headsign: 'Fox Lake',
    service_date: '2026-11-27',
    origin_departure: '2026-11-27T17:00:00-06:00',
    destination_arrival: '2026-11-27T17:30:00-06:00',
    duration_minutes: 30,
    ...overrides,
  });

  it('says a trip is no use when the train skips either end', () => {
    expect(tripTrouble(trip({}))).toBeNull();
    expect(tripTrouble(trip({ realtime: { status: 'late', delay_seconds: 300 } }))).toBeNull();
    expect(tripTrouble(trip({ realtime: { status: 'canceled', delay_seconds: 0 } }))?.realtime.status).toBe('canceled');
    expect(tripTrouble(trip({ realtime_arrival: { status: 'skipped', delay_seconds: 0 } }))?.at).toBe('destination');
  });

  it('times the ride as it is running, when both ends are predicted', () => {
    const left = { status: 'late', delay_seconds: 600, predicted_time: '2026-11-27T17:10:00-06:00' } as const;
    const gets = { status: 'late', delay_seconds: 300, predicted_time: '2026-11-27T17:35:00-06:00' } as const;
    expect(rideMinutes(trip({ realtime: left, realtime_arrival: gets }))).toBe(25);
    expect(rideMinutes(trip({ realtime: left }))).toBe(30);
  });
});
