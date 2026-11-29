/**
 * The shapes the UI renders. These are view models, not API responses:
 * `lib/api.ts` builds them from the generated v1 API types
 * (`lib/api-schema.d.ts`), so a change in the API fails type checking there.
 */

export interface Route {
  route_id: string;
  route_short_name: string;
  route_long_name: string;
  /** Six hex digits without # */
  route_color: string;
  route_text_color: string;
}

export interface Stop {
  stop_id: string;
  stop_name: string;
  stop_desc: string;
  /** Other names riders use, e.g. "Ogilvie" */
  also_known_as: string[];
}

export type RealtimeStatus = 'on_time' | 'late' | 'early' | 'canceled' | 'skipped';

/** Live information for one event; absent when Metra has none */
export interface RealtimePrediction {
  status: RealtimeStatus;
  /** Positive is late; 0 for canceled / skipped */
  delay_seconds: number;
  /** When the event is now expected; absent for canceled / skipped */
  predicted_time?: string;
}

export type Direction = 'inbound' | 'outbound';

export interface Departure {
  route: Route;
  trip_id: string;
  trip_headsign: string;
  /** The agency service day the train belongs to (YYYY-MM-DD); differs from the calendar date after midnight */
  service_date: string;
  departure_time: string;
  arrival_time: string;
  direction: Direction;
  realtime?: RealtimePrediction;
}

export interface Arrival extends Departure {
  origin_name: string;
}

export interface DirectTrip {
  route: Route;
  trip_id: string;
  trip_headsign: string;
  service_date: string;
  origin_departure: string;
  destination_arrival: string;
  duration_minutes: number;
  realtime?: RealtimePrediction;
  realtime_arrival?: RealtimePrediction;
}

export interface TripStop {
  stop: Stop;
  arrival_time: string;
  departure_time: string;
  stop_sequence: number;
  realtime?: RealtimePrediction;
}

export type VehicleStopStatus = 'incoming_at' | 'stopped_at' | 'in_transit_to';

export interface VehiclePosition {
  latitude: number;
  longitude: number;
  current_stop_sequence?: number;
  current_status?: VehicleStopStatus;
  timestamp: string;
}

export interface RealtimeStatusInfo {
  enabled: boolean;
  lastUpdated: string | null;
}

export interface GetRoutesResponse {
  routes: Route[];
}

export interface SearchStopsResponse {
  stops: Stop[];
}

export interface GetDeparturesResponse {
  stop: Stop;
  departures: Departure[];
  timestamp: string;
  /** Metra's realtime fed this answer; false means times are the schedule alone */
  realtimeAvailable: boolean;
}

export interface GetArrivalsResponse {
  stop: Stop;
  arrivals: Arrival[];
  timestamp: string;
  /** Metra's realtime fed this answer; false means times are the schedule alone */
  realtimeAvailable: boolean;
}

export interface FindDirectTripsResponse {
  origin: Stop;
  destination: Stop;
  trips: DirectTrip[];
}

export interface GetSystemInfoResponse {
  lastUpdated: string;
  realtime: RealtimeStatusInfo;
}

export interface GetTripDetailsResponse {
  trip_id: string;
  route: Route;
  trip_headsign: string;
  service_date: string;
  canceled: boolean;
  direction: Direction;
  stops: TripStop[];
  vehicle?: VehiclePosition;
}

export interface GetStopConnectionsResponse {
  stop: Stop;
  stops: Stop[];
  eligibleStopIds: string[];
}
