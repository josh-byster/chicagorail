import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { API_CONFIG } from '@/config';
import { ApiError } from '@/shared/lib';
import { server } from '@/test/mocks/server';
import { wireEvent, wireRoute, wireStop } from '@/test/mocks/handlers';
import type { components } from './api-schema';
import { api, toPrediction } from './api';
import { chicagoToday, formatTime, relativeDeparture } from './time';
import { delayLabel, isShifted, nextTrip, rideMinutes, tripTrouble } from './liveTime';
import { trainPath } from './links';
import { searchStations } from './stations';
import { createMockRoute } from '@/test/utils/factories';
import type { DirectTrip, RealtimePrediction } from '@/types/transit';

type Schemas = components['schemas'];
const base = `${API_CONFIG.origin}/v1`;

const tripResponse = (service_date: string): Schemas['TripInstanceResponse'] => ({
  trip: wireEvent('T2', `${service_date}T23:50:00-06:00`).trip,
  route: wireRoute('UP-N', 'Union Pacific North'),
  service_date,
  canceled: false,
  alerts: [],
  line_alerts: [],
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
    expect(res.rows[0]?.call.realtime).toBeUndefined();
  });

  it('asks for one whole service day, today unless told otherwise', async () => {
    const seen: Array<[string | null, string | null]> = [];
    server.use(
      http.get(`${base}/stops/:stopId/departures`, ({ request }) => {
        const q = new URL(request.url).searchParams;
        seen.push([q.get('service_date'), q.get('limit')]);
        return HttpResponse.json<Schemas['StopEventsResponse']>({
          stop: wireStop('CUS', 'Chicago Union Station'),
          events: [],
          alerts: [],
          window: { after: '2026-11-27T00:00:00-06:00', before: '2026-11-28T00:00:00-06:00' },
          realtime: { configured: true, available: false, fetched_at: null },
          generated_at: '2026-11-27T00:00:00-06:00',
        });
      })
    );
    await api.getBoard('departures', 'CUS', { date: '2030-03-10' });
    await api.getBoard('departures', 'CUS');
    expect(seen).toEqual([
      ['2030-03-10', null],
      [chicagoToday(), null],
    ]);
  });

  it("gives a train's first stop the time it leaves, and the rest the time it gets there", async () => {
    const realtime = (state: 'on_time' | 'late', delay_seconds: number, predicted: string) => ({ state, delay_seconds, predicted });
    const at = '2026-11-27T17:00:00-06:00';
    const call: Schemas['TripCall'] = {
      stop: { stop_id: 'OTC', name: 'OTC Station' },
      stop_sequence: 1,
      pickup: 'regular',
      drop_off: 'regular',
      arrival: { scheduled: at, realtime: realtime('on_time', 0, at) },
      departure: { scheduled: at, realtime: realtime('late', 600, '2026-11-27T17:10:00-06:00') },
    };
    server.use(
      http.get(`${base}/trips/:tripId`, () => HttpResponse.json({ ...tripResponse('2026-11-27'), calls: [call, call] }))
    );
    const { stops } = await api.getTripDetails('T2');
    expect(stops.map((stop) => stop.call.realtime?.delay_seconds)).toEqual([600, 0]);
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

  it('counts whole minutes left, so it never promises a minute that is not there', () => {
    const now = Date.parse('2026-11-27T17:00:00Z');
    expect(relativeDeparture('2026-11-27T17:00:40Z', now)).toBe('Now');
    expect(relativeDeparture('2026-11-27T17:28:40Z', now)).toBe('in 28 min');
    expect(relativeDeparture('2026-11-27T18:05:00Z', now)).toBe('in 1 hr 5 min');
  });

  it('train links open the train in place, keeping the query and carrying the service date', () => {
    expect(trainPath('T 1', '2026-11-27', '?from=A&to=B')).toBe('/?from=A&to=B&train=T+1&service_date=2026-11-27');
  });
});

describe('live times', () => {
  const trip = (departs?: RealtimePrediction, arrives?: RealtimePrediction): DirectTrip => ({
    route: createMockRoute(),
    trip_id: 'T1',
    train_number: '1',
    trip_headsign: 'Fox Lake',
    service_date: '2026-11-27',
    departure: { scheduled: '2026-11-27T17:00:00-06:00', realtime: departs },
    arrival: { scheduled: '2026-11-27T17:30:00-06:00', realtime: arrives },
    duration_minutes: 30,
    alerts: [],
  });
  const skipped: RealtimePrediction = { status: 'skipped', delay_seconds: 0 };
  const late = (predicted: string, delay_seconds: number): RealtimePrediction => ({
    status: 'late',
    delay_seconds,
    predicted_time: `2026-11-27T${predicted}-06:00`,
  });

  it('says a trip is no use when the train skips either end', () => {
    expect(tripTrouble(trip())).toBeNull();
    expect(tripTrouble(trip(late('17:05:00', 300)))).toBeNull();
    expect(tripTrouble(trip({ status: 'canceled', delay_seconds: 0 }))?.realtime.status).toBe('canceled');
    expect(tripTrouble(trip(undefined, skipped))?.at).toBe('destination');
  });

  it('times the ride as it is running, when both ends are predicted', () => {
    expect(rideMinutes(trip(late('17:10:00', 600), late('17:35:00', 300)))).toBe(25);
    expect(rideMinutes(trip(late('17:10:00', 600)))).toBe(30);
  });

  it('shows both times only when they read differently', () => {
    expect(isShifted(trip(late('17:00:20', 20)).departure)).toBe(false);
    expect(isShifted(trip(late('17:01:00', 60)).departure)).toBe(true);
    expect(isShifted(trip(skipped).departure)).toBe(false);
  });

  it('takes the next train a rider can: not one skipping them, nor one that has gone', () => {
    const [off, ok] = [trip(skipped), trip()];
    expect(nextTrip([off, ok], Date.parse('2026-11-27T16:50:00-06:00'))).toBe(ok);
    expect(nextTrip([off, ok], Date.parse('2026-11-27T17:10:00-06:00'))).toBeNull();
  });
});
