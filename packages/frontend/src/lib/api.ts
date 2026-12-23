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
  Alert,
  BoardRow,
  FindDirectTripsResponse,
  GetTripDetailsResponse,
  LiveCall,
  ReachableResponse,
  RealtimePrediction,
  Route,
  RunningTrain,
  ServiceAlert,
  StationBoardResponse,
  Stop,
} from '@/types/transit';
import { API_CONFIG } from '@/config';
import { ApiError, NetworkError, logger } from '@/shared/lib';
import { cta, isL } from '@/map/cta';
import { chicagoToday } from './time';
import { runKey } from './vehicles';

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
  // The L's lines have no short names: "Red" from "Red Line", rather than an id like "Brn"
  route_short_name: r.short_name ?? r.name.replace(/ Line$/, ''),
  route_long_name: r.name,
  route_color: r.color ?? '6B7280',
  route_text_color: r.text_color ?? 'FFFFFF',
});

/** Under an L station's name in a list, where Metra has stations of the same name: "L · Red, Purple" */
export const describeL = (stopId: string): string => {
  const lines = cta.stationById.get(stopId)?.lines ?? [];
  return lines.length === 0 ? '' : `L · ${lines.map((id) => cta.lineById.get(id)?.name.replace(/ Line$/, '')).join(', ')}`;
};

/** An L board is only ever its next trains, and this is hours of them at most stations */
const L_BOARD_TRAINS = 100;
const L_TRIPS = 50;

const toStop = (s: Schemas['Stop'] | Schemas['StopListItem']): Stop => ({
  stop_id: s.stop_id,
  stop_name: s.name,
  stop_desc: describeL(s.stop_id) || (s.description ?? ''),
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

type TimedCall = Pick<Schemas['TimedCall'], 'scheduled' | 'realtime'>;

/**
 * An L train's time is when it's really coming, but not how late that is: which
 * trip it's making is worked out from where it is, and could be the one before.
 */
const toLCall = (c: TimedCall): LiveCall =>
  c.realtime.predicted === null ? { scheduled: c.scheduled } : { scheduled: c.realtime.predicted, live: true };

const toCall = (c: TimedCall, route: Schemas['RouteRef']): LiveCall =>
  cta.lineById.has(route.route_id) ? toLCall(c) : { scheduled: c.scheduled, realtime: toPrediction(c.realtime) };

const toAlerts = (alerts: readonly Schemas['Alert'][]): Alert[] => alerts.map(({ id, title, text }) => ({ id, title, text }));

const toBoardRow = (e: Schemas['StopEvent']): BoardRow => ({
  tripId: e.trip.trip_id,
  serviceDate: e.service_date,
  call: toCall(e, e.route),
  route: toRoute(e.route),
  place: e.trip.headsign,
  alerts: toAlerts(e.alerts),
  ...(e.trip.direction !== null ? { inbound: e.trip.direction === 'inbound' } : {}),
});

const toRunningTrain = (v: Schemas['VehicleInService']): RunningTrain => ({
  trip_id: v.trip.trip_id,
  service_date: v.service_date,
  train_number: v.trip.short_name,
  headsign: v.trip.headsign,
  direction: v.trip.direction,
  route: toRoute(v.route),
  position: { lat: v.position.lat, lon: v.position.lon, bearing: v.position.bearing },
  next:
    v.stop && v.stop_arrival
      ? { ...toCall(v.stop_arrival, v.route), name: v.stop.name, isLast: v.stop.stop_id === v.trip.destination.stop_id }
      : null,
  departs: toCall(v.origin_departure, v.route),
  arrives: toCall(v.destination_arrival, v.route),
});

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

class ApiClient {
  /** Every station */
  async getStations(options?: RequestOptions): Promise<Stop[]> {
    const of = async (agency: Schemas['Agency']) => {
      const data = await call(() => client.GET('/v1/stops', { params: { query: { agency } }, signal: options?.signal }));
      return data.stops;
    };
    // Without the L's, Metra's are still an answer
    const [metra, l] = await Promise.all([of('metra'), of('cta').catch(() => [])]);
    return [...metra, ...l.filter((s) => isL(s.stop_id))].map(toStop);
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

  /** A station's board: the trains a rider can catch there */
  async getBoard(
    stopId: string,
    params?: { routeId?: string; date?: string },
    options?: RequestOptions
  ): Promise<StationBoardResponse> {
    const data = await call(() =>
      client.GET('/v1/stops/{stop_id}/departures', {
        params: {
          path: { stop_id: stopId },
          query: {
            service_date: params?.date ?? chicagoToday(),
            ...(params?.routeId ? { route_id: params.routeId } : {}),
            ...(isL(stopId) && (params?.date ?? chicagoToday()) === chicagoToday() ? { limit: L_BOARD_TRAINS.toString() } : {}),
          },
        },
        signal: options?.signal,
      })
    );
    return {
      stop: toStop(data.stop),
      rows: data.events.map(toBoardRow),
      alerts: toAlerts(data.alerts),
      realtimeAvailable: data.realtime.available,
    };
  }

  /** Direct trains (no transfers) between two stations */
  async findDirectTrips(
    originStopId: string,
    destinationStopId: string,
    params?: { date?: string } | { after: string; before: string; limit?: number },
    options?: RequestOptions
  ): Promise<FindDirectTripsResponse> {
    const when =
      params && 'after' in params
        ? { after: params.after, before: params.before, limit: params.limit?.toString() }
        : { service_date: params?.date ?? chicagoToday(), ...(isL(originStopId) ? { limit: L_TRIPS.toString() } : {}) };
    const data = await call(() =>
      client.GET('/v1/trips', {
        params: {
          query: { origin: originStopId, destination: destinationStopId, ...when },
        },
        signal: options?.signal,
      })
    );
    return {
      origin: toStop(data.origin),
      destination: toStop(data.destination),
      trips: data.trips.map((t) => ({
        route: toRoute(t.route),
        trip_id: t.trip.trip_id,
        train_number: t.trip.short_name,
        trip_headsign: t.trip.headsign,
        service_date: t.service_date,
        departure: toCall(t.departure, t.route),
        arrival: toCall(t.arrival, t.route),
        alerts: toAlerts(t.alerts),
        duration_minutes: Math.round(t.scheduled_duration_seconds / 60),
      })),
      alerts: toAlerts(data.alerts),
      realtimeAvailable: data.realtime.available,
    };
  }

  /** When the schedule being served was loaded */
  async getScheduleLoadedAt(options?: RequestOptions): Promise<string> {
    const data = await call(() => client.GET('/v1/feed', { signal: options?.signal }));
    return data.schedule.loaded_at;
  }

  /** Everything Metra, or CTA about the L, is saying about its service right now; about particular trains first */
  async getAlerts(agency: Schemas['Agency'], options?: RequestOptions): Promise<ServiceAlert[]> {
    const data = await call(() => client.GET('/v1/alerts', { params: { query: { agency } }, signal: options?.signal }));
    return data.alerts.map(({ id, title, text, about_train, routes }) => ({
      id,
      title,
      text,
      aboutTrain: about_train,
      routes: routes.map(toRoute),
    }));
  }

  /** Every train Metra, or CTA on the L, is reporting a position for right now */
  async getVehicles(agency: Schemas['Agency'], options?: RequestOptions): Promise<RunningTrain[]> {
    const data = await call(() => client.GET('/v1/vehicles', { params: { query: { agency } }, signal: options?.signal }));
    // Two units can report one train (one at each end, or a stray): it's still one train, where its own page says it is
    const trains = new Map<string, RunningTrain>();
    for (const train of data.vehicles.map(toRunningTrain)) {
      if (!trains.has(runKey(train))) trains.set(runKey(train), train);
    }
    return [...trains.values()];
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
    return {
      trip_id: data.trip.trip_id,
      train_number: data.trip.short_name,
      route: toRoute(data.route),
      trip_headsign: data.trip.headsign,
      service_date: data.service_date,
      canceled: data.canceled,
      alerts: toAlerts(data.alerts),
      lineAlerts: toAlerts(data.line_alerts),
      direction: data.trip.direction,
      stops: data.calls.map((c) => ({
        stop: refToStop(c.stop),
        stop_sequence: c.stop_sequence,
        call: toCall(c.time, data.route),
      })),
      progress: data.progress,
    };
  }
}

/** Singleton API client instance */
export const api = new ApiClient();
