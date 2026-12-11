/**
 * Client for the Chicago Rail v1 API.
 *
 * Requests and responses are typed by `api-schema.d.ts`, generated from the
 * API's OpenAPI document (`pnpm openapi`); nothing here hand-writes a response
 * type. Each method converts v1 responses into the view models in
 * `@/types/transit` that the components render.
 */

import createClient from 'openapi-fetch';
import type { components, paths } from './api-schema';
import type {
  BoardRow,
  Direction,
  FindDirectTripsResponse,
  GetRoutesResponse,
  GetSystemInfoResponse,
  GetTripDetailsResponse,
  LiveCall,
  ReachableResponse,
  RealtimePrediction,
  Route,
  RunningTrain,
  StationBoardResponse,
  Stop,
} from '@/types/transit';
import { API_CONFIG } from '@/config';
import { ApiError, NetworkError, logger } from '@/shared/lib';
import { inService, windowFor } from './serviceDay';

type Schemas = components['schemas'];

interface RequestOptions {
  signal?: AbortSignal;
}

const client = createClient<paths>({
  baseUrl: API_CONFIG.origin,
  headers: { Accept: 'application/json' },
  // Look fetch up per request (not once at import), so test mocks and polyfills apply
  fetch: (request) => globalThis.fetch(request),
});

/** RFC 9457 problem body, as the API returns for every error */
interface Problem {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
}

/**
 * Unwraps an openapi-fetch result, turning problems into ApiError and
 * transport failures into NetworkError.
 */
async function call<T>(request: () => Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  let result: { data?: T; error?: unknown; response: Response };
  try {
    result = await request();
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    logger.error('Network request failed', error instanceof Error ? error : undefined);
    throw new NetworkError('Unable to connect to server');
  }
  const { data, error, response } = result;
  if (data !== undefined && response.ok) return data;
  const problem = (error ?? {}) as Problem;
  const code = problem.type?.split('/').pop() ?? 'unknown_error';
  const message = problem.detail ?? problem.title ?? `Request failed with status ${response.status}`;
  logger.error('API error response', undefined, { status: response.status, code, message });
  throw new ApiError(message, code, response.status, problem);
}

// ---------------------------------------------------------------------------
// v1 → view models
// ---------------------------------------------------------------------------

const toRoute = (r: Schemas['RouteRef']): Route => ({
  route_id: r.route_id,
  route_short_name: r.short_name ?? r.route_id,
  route_long_name: r.long_name ?? r.short_name ?? r.route_id,
  route_color: r.color ?? '6B7280',
  route_text_color: r.text_color ?? 'FFFFFF',
});

const toStop = (s: Schemas['Stop'] | Schemas['StopListItem']): Stop => ({
  stop_id: s.stop_id,
  stop_name: s.name,
  stop_desc: s.description ?? '',
  also_known_as: [...s.also_known_as],
});

const refToStop = (s: Schemas['StopRef']): Stop => ({
  stop_id: s.stop_id,
  stop_name: s.name,
  stop_desc: '',
  also_known_as: [],
});

/** Undefined when Metra has no live information ("scheduled") */
export function toPrediction(rt: Schemas['Realtime']): RealtimePrediction | undefined {
  switch (rt.state) {
    case 'scheduled':
      return undefined;
    case 'canceled':
    case 'skipped':
      return { status: rt.state, delay_seconds: 0 };
    default:
      return {
        status: rt.state,
        delay_seconds: rt.delay_seconds ?? 0,
        ...(rt.predicted !== null ? { predicted_time: rt.predicted } : {}),
      };
  }
}

/** Metra's direction_id 1 runs toward downtown Chicago */
const direction = (trip: Schemas['TripRef']): Direction => (trip.direction_id === 1 ? 'inbound' : 'outbound');

const headsign = (trip: Schemas['TripRef']) => trip.headsign ?? trip.destination.name;

const toCall = (c: Schemas['TimedCall']): LiveCall => ({ scheduled: c.scheduled, realtime: toPrediction(c.realtime) });

export type BoardKind = 'departures' | 'arrivals';

const toBoardRow = (kind: BoardKind) => (e: Schemas['StopEvent']): BoardRow => ({
  tripId: e.trip.trip_id,
  serviceDate: e.service_date,
  time: e.scheduled,
  route: toRoute(e.route),
  place: kind === 'departures' ? headsign(e.trip) : e.trip.origin.name,
  realtime: toPrediction(e.realtime),
  ...(kind === 'departures' ? { inbound: direction(e.trip) === 'inbound' } : {}),
});

const toRunningTrain = (v: Schemas['VehicleInService']): RunningTrain => ({
  trip_id: v.trip.trip_id,
  service_date: v.service_date,
  train_number: v.trip.short_name,
  headsign: headsign(v.trip),
  direction: direction(v.trip),
  route: toRoute(v.route),
  position: { lat: v.position.lat, lon: v.position.lon, bearing: v.position.bearing },
  next:
    v.stop && v.stop_arrival
      ? { ...toCall(v.stop_arrival), name: v.stop.name, isLast: v.stop.stop_id === v.trip.destination.stop_id }
      : null,
  departs: toCall(v.origin_departure),
  arrives: toCall(v.destination_arrival),
});

const clampLimit = (limit: number, max: number) => Math.max(1, Math.min(max, Math.round(limit)));

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

class ApiClient {
  /** All Metra routes */
  async getRoutes(options?: RequestOptions): Promise<GetRoutesResponse> {
    const data = await call(() => client.GET('/v1/routes', { signal: options?.signal }));
    return { routes: data.routes.map(toRoute) };
  }

  /** Every station */
  async getStations(options?: RequestOptions): Promise<Stop[]> {
    const data = await call(() => client.GET('/v1/stops', { params: { query: {} }, signal: options?.signal }));
    return data.stops.map(toStop);
  }

  /**
   * Stations reachable by a direct train on `date`. `field` is the picker
   * being filled: for 'to', the fixed station is the origin; for 'from', the
   * destination.
   */
  async getReachable(
    stopId: string,
    field: 'from' | 'to',
    date: string,
    options?: RequestOptions
  ): Promise<ReachableResponse> {
    const data = await call(() =>
      client.GET('/v1/stops/{stop_id}/reachable', {
        params: {
          path: { stop_id: stopId },
          query: { role: field === 'to' ? 'origin' : 'destination', service_date: date },
        },
        signal: options?.signal,
      })
    );
    return { stop: toStop(data.stop), stopIds: data.stops.map((s) => s.stop_id) };
  }

  /** One station */
  async getStop(stopId: string, options?: RequestOptions): Promise<Stop> {
    const data = await call(() =>
      client.GET('/v1/stops/{stop_id}', { params: { path: { stop_id: stopId } }, signal: options?.signal })
    );
    return toStop(data);
  }

  /** A station's board: trains a rider can board there (departures) or get off (arrivals) */
  async getBoard(
    kind: BoardKind,
    stopId: string,
    params?: { routeId?: string; date?: string; limit?: number },
    options?: RequestOptions
  ): Promise<StationBoardResponse> {
    const data = await call(() =>
      client.GET(`/v1/stops/{stop_id}/${kind}`, {
        params: {
          path: { stop_id: stopId },
          query: {
            ...windowFor(params?.date),
            ...(params?.routeId ? { route_id: params.routeId } : {}),
            limit: String(clampLimit(params?.limit ?? API_CONFIG.defaults.departuresLimit, 100)),
          },
        },
        signal: options?.signal,
      })
    );
    return {
      stop: toStop(data.stop),
      rows: data.events.filter(inService(params?.date)).map(toBoardRow(kind)),
      realtimeAvailable: data.realtime.available,
    };
  }

  /** Direct trains (no transfers) between two stations */
  async findDirectTrips(
    originStopId: string,
    destinationStopId: string,
    params?: { date?: string; limit?: number },
    options?: RequestOptions
  ): Promise<FindDirectTripsResponse> {
    const data = await call(() =>
      client.GET('/v1/trips', {
        params: {
          query: {
            origin: originStopId,
            destination: destinationStopId,
            ...windowFor(params?.date),
            limit: String(clampLimit(params?.limit ?? API_CONFIG.defaults.tripsLimit, 50)),
          },
        },
        signal: options?.signal,
      })
    );
    return {
      origin: toStop(data.origin),
      destination: toStop(data.destination),
      trips: data.trips.filter(inService(params?.date)).map((t) => ({
        route: toRoute(t.route),
        trip_id: t.trip.trip_id,
        train_number: t.trip.short_name,
        trip_headsign: headsign(t.trip),
        service_date: t.service_date,
        origin_departure: t.departure.scheduled,
        destination_arrival: t.arrival.scheduled,
        duration_minutes: Math.round(t.scheduled_duration_seconds / 60),
        realtime: toPrediction(t.departure.realtime),
        realtime_arrival: toPrediction(t.arrival.realtime),
      })),
    };
  }

  /** Which schedule is loaded, and whether live data is flowing */
  async getSystemInfo(options?: RequestOptions): Promise<GetSystemInfoResponse> {
    const data = await call(() => client.GET('/v1/feed', { signal: options?.signal }));
    return {
      lastUpdated: data.schedule.loaded_at,
      realtime: {
        enabled: data.realtime.configured && data.realtime.available,
        lastUpdated: data.realtime.fetched_at,
      },
    };
  }

  /** Every train Metra is reporting a position for right now */
  async getVehicles(options?: RequestOptions): Promise<RunningTrain[]> {
    const data = await call(() => client.GET('/v1/vehicles', { signal: options?.signal }));
    return data.vehicles.map(toRunningTrain);
  }

  /**
   * One train on one service day. Without a service date, its current run:
   * the API knows which that is, even after midnight.
   */
  async getTripDetails(
    tripId: string,
    serviceDate?: string,
    options?: RequestOptions
  ): Promise<GetTripDetailsResponse> {
    const signal = options?.signal;
    const data = await call(() =>
      serviceDate === undefined
        ? client.GET('/v1/trips/{trip_id}', { params: { path: { trip_id: tripId } }, signal })
        : client.GET('/v1/trips/{trip_id}/{service_date}', {
            params: { path: { trip_id: tripId, service_date: serviceDate } },
            signal,
          })
    );
    const vehicle = data.vehicle;
    return {
      trip_id: data.trip.trip_id,
      train_number: data.trip.short_name,
      route: toRoute(data.route),
      trip_headsign: headsign(data.trip),
      service_date: data.service_date,
      canceled: data.canceled,
      direction: direction(data.trip),
      stops: data.calls.map((c) => ({
        stop: refToStop(c.stop),
        arrival_time: c.arrival.scheduled,
        departure_time: c.departure.scheduled,
        stop_sequence: c.stop_sequence,
        realtime: toPrediction(c.arrival.realtime),
      })),
      ...(vehicle !== null
        ? {
            vehicle: {
              latitude: vehicle.lat,
              longitude: vehicle.lon,
              ...(vehicle.current_stop_sequence !== null
                ? { current_stop_sequence: vehicle.current_stop_sequence }
                : {}),
              ...(vehicle.current_status !== null ? { current_status: vehicle.current_status } : {}),
              timestamp: vehicle.measured_at,
            },
          }
        : {}),
    };
  }
}

/** Singleton API client instance */
export const api = new ApiClient();
