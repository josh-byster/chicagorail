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

/** One train on a station's board */
export interface BoardRow {
  tripId: string;
  /** The agency service day the train belongs to (YYYY-MM-DD); differs from the calendar date after midnight */
  serviceDate: string;
  /** Scheduled time at this station */
  time: string;
  route: Route;
  /** Headsign for departures, origin station for arrivals */
  place: string;
  realtime?: RealtimePrediction;
  /** Toward downtown; when given for both directions, the board splits by it */
  inbound?: boolean;
}

/** A scheduled moment and how it is actually running */
export interface LiveCall {
  scheduled: string;
  realtime?: RealtimePrediction;
}

/** A train Metra reports a position for right now */
export interface RunningTrain {
  trip_id: string;
  service_date: string;
  train_number: string | null;
  headsign: string;
  direction: Direction;
  route: Route;
  position: { lat: number; lon: number; bearing: number | null };
  /** The stop it's at or heading to */
  next: (LiveCall & { name: string; isLast: boolean }) | null;
  departs: LiveCall;
  arrives: LiveCall;
}

export interface DirectTrip {
  route: Route;
  trip_id: string;
  train_number: string | null;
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

export interface StationBoardResponse {
  stop: Stop;
  rows: BoardRow[];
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
  train_number: string | null;
  route: Route;
  trip_headsign: string;
  service_date: string;
  canceled: boolean;
  direction: Direction;
  stops: TripStop[];
  vehicle?: VehiclePosition;
}

/** Where a direct train goes from (or comes to) a station */
export interface ReachableResponse {
  stop: Stop;
  stopIds: string[];
}
