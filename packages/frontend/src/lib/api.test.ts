import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { API_CONFIG } from '@/config';
import { ApiError } from '@/shared/lib';
import { server } from '@/test/mocks/server';
import { wireEvent, wireRoute, wireStop } from '@/test/mocks/handlers';
import type { components } from './api-schema';
import { api, toPrediction } from './api';
import { chicagoToday, formatTime, relativeDeparture } from './time';
import { delayLabel, isShifted, nameOf, nextTrip, rideMinutes, tripTrouble, tripsUnderway } from './liveTime';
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
  progress: { state: 'not_started', stop_index: null, source: null },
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

  it('says as many minutes as the two times beside it are apart', () => {
    const at = (time: string) => `2026-11-27T${time}-06:00`;
    // 5:16 and 5:13; then 5:08 and 5:10
    expect(delayLabel({ status: 'early', delay_seconds: -140, predicted_time: at('17:13:40') })).toBe('3 min early');
    expect(delayLabel({ status: 'late', delay_seconds: 170, predicted_time: at('17:10:50') })).toBe('2 min late');
    expect(delayLabel({ status: 'late', delay_seconds: 60, predicted_time: at('17:09:00') })).toBe('1 min late');
  });
});

describe('api', () => {
  it('maps departures, keeping the service date and direction', async () => {
    const res = await api.getBoard('OTC');
    expect(res.stop.stop_name).toBe('OTC Station');
    expect(res.rows.map((d) => [d.tripId, d.inbound, d.serviceDate])).toEqual([
      ['trip-1', false, '2026-11-27'],
      ['trip-2', true, '2026-11-27'],
    ]);
    expect(res.rows[0]?.call.realtime).toBeUndefined();
  });

  it('gives an L train the time it is really coming, and never how late that is', async () => {
    const event = (id: string, realtime: Schemas['Realtime']) => ({
      ...wireEvent(id, '2026-11-27T17:10:00-06:00'),
      route: wireRoute('Brn', 'Brown Line'),
      realtime,
    });
    server.use(
      http.get(`${base}/stops/:stopId/departures`, () =>
        HttpResponse.json<Schemas['StopEventsResponse']>({
          stop: wireStop('41320', 'Belmont'),
          events: [
            event('1', { state: 'late', delay_seconds: 120, predicted: '2026-11-27T17:12:00-06:00' }),
            event('2', { state: 'scheduled', delay_seconds: null, predicted: null }),
          ],
          alerts: [],
          window: { after: '2026-11-27T00:00:00-06:00', before: '2026-11-28T00:00:00-06:00' },
          realtime: { configured: true, available: true, fetched_at: null },
          generated_at: '2026-11-27T17:00:00-06:00',
        })
      )
    );
    expect((await api.getBoard('41320')).rows.map((r) => r.call)).toEqual([
      { scheduled: '2026-11-27T17:12:00-06:00', live: true },
      { scheduled: '2026-11-27T17:10:00-06:00' },
    ]);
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
    await api.getBoard('CUS', { date: '2030-03-10' });
    await api.getBoard('CUS');
    expect(seen).toEqual([
      ['2030-03-10', null],
      [chicagoToday(), null],
    ]);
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
    const error = await api.getBoard('NOPE').catch((e: unknown) => e);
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
    // Shown as 5:10 → 5:35, so 25, though it's nearer 26
    expect(rideMinutes(trip(late('17:10:05', 605), late('17:35:55', 355)))).toBe(25);
  });

  it('names a train by its line only where it could be another line’s', () => {
    const train = { ...trip(late('17:10:00', 600)), train_number: '1251' };
    expect(nameOf(train, true)).toBe('Train 1251');
    expect(nameOf(train, false)).toBe(`${train.route.route_short_name} 1251`);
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

  it('keeps a train that has left but not yet arrived, going by when it is expected', () => {
    const at = (time: string) => Date.parse(`2026-11-27T${time}-06:00`);
    const onTime = trip();
    const running = { ...trip(late('17:10:00', 600), late('17:40:00', 600)), trip_id: 'T2' };
    expect(tripsUnderway([onTime], at('16:59:00'))).toEqual([]);
    expect(tripsUnderway([onTime], at('17:15:00'))).toEqual([onTime]);
    expect(tripsUnderway([onTime], at('17:30:00'))).toEqual([]);
    // Most recently departed first; the late one is still out after the other is in
    expect(tripsUnderway([onTime, running], at('17:20:00'))).toEqual([running, onTime]);
    expect(tripsUnderway([onTime, running], at('17:35:00'))).toEqual([running]);
    expect(tripsUnderway([trip({ status: 'canceled', delay_seconds: 0 })], at('17:15:00'))).toEqual([]);
  });
});

describe('trains running now', () => {
  it('lists a train once when two of its units report', async () => {
    const event = wireEvent('T48', '2026-12-23T13:50:00-06:00');
    const time = { scheduled: event.scheduled, realtime: event.realtime, stop_sequence: 1 };
    const unit = (service_date: string, lon: number): Schemas['VehicleInService'] => ({
      trip: event.trip,
      route: event.route,
      service_date,
      position: { lat: 41.89, lon, bearing: null, current_stop_sequence: null, current_status: null, measured_at: event.scheduled },
      stop: null,
      realtime: event.realtime,
      stop_arrival: null,
      stop_index: null,
      stop_count: 2,
      origin_departure: time,
      destination_arrival: time,
    });
    const vehicles = [unit('2026-12-23', -87.7), unit('2026-12-23', -87.6), unit('2026-12-22', -87.5)];
    server.use(
      http.get(`${base}/vehicles`, () =>
        HttpResponse.json({ vehicles, realtime: { configured: true, available: true, fetched_at: null }, generated_at: event.scheduled })
      )
    );
    expect((await api.getVehicles('metra')).map((v) => v.position.lon)).toEqual([-87.7, -87.5]);
  });
});
