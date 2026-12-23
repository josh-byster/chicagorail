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

/** Something Metra says about its service, in its own words */
export interface Alert {
  id: string;
  title: string;
  text: string;
}

/** An alert out of context, so it says what it's about */
export interface ServiceAlert extends Alert {
  /** About a particular train rather than a line or station */
  aboutTrain: boolean;
  routes: Route[];
}

export type Direction = 'inbound' | 'outbound';

/** One train on a station's board */
export interface BoardRow {
  tripId: string;
  /** Null on the L, whose trains have none */
  trainNumber: string | null;
  /** The agency service day the train belongs to (YYYY-MM-DD); differs from the calendar date after midnight */
  serviceDate: string;
  /** When it leaves (or gets to) this station */
  call: LiveCall;
  route: Route;
  /** Where it's going */
  place: string;
  /** About this train, e.g. that it isn't running its whole route */
  alerts: Alert[];
  /** Which way along its line; on the L, where a train turning short of the end goes the same way as the rest */
  direction?: 0 | 1 | null;
  /** Toward downtown; when given for both directions, the board splits by it */
  inbound?: boolean;
}

/** A scheduled moment and how it is actually running */
export interface LiveCall {
  /** By the timetable; for an L train that's `live`, when it's really coming */
  scheduled: string;
  /** How late or early it is. Never on the L, where that isn't known. */
  realtime?: RealtimePrediction;
  /** An L train's time that comes from where the train is, not the timetable */
  live?: boolean;
}

/** A train Metra or CTA reports a position for right now */
export interface RunningTrain {
  trip_id: string;
  service_date: string;
  train_number: string | null;
  headsign: string;
  /** Unknown when the schedule doesn't say */
  direction: Direction | null;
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
  /** Leaving where the rider gets on */
  departure: LiveCall;
  /** Reaching where they get off */
  arrival: LiveCall;
  /** As scheduled */
  duration_minutes: number;
  /** About this train */
  alerts: Alert[];
}

export interface TripStop {
  stop: Stop;
  stop_sequence: number;
  /** When it leaves the first stop, or gets to any other */
  call: LiveCall;
}

export interface StationBoardResponse {
  stop: Stop;
  rows: BoardRow[];
  /** About its lines */
  alerts: Alert[];
  /** Metra's realtime fed this answer; false means times are the schedule alone */
  realtimeAvailable: boolean;
}

export interface FindDirectTripsResponse {
  origin: Stop;
  destination: Stop;
  trips: DirectTrip[];
  /** About the lines between them */
  alerts: Alert[];
  realtimeAvailable: boolean;
}

export interface GetTripDetailsResponse {
  trip_id: string;
  train_number: string | null;
  route: Route;
  trip_headsign: string;
  service_date: string;
  canceled: boolean;
  /** About this train */
  alerts: Alert[];
  /** About its line */
  lineAlerts: Alert[];
  direction: Direction | null;
  stops: TripStop[];
  /** Where it is along its run, as the API worked it out; `stop_index` is into `stops` */
  progress: TripProgress;
}

export interface TripProgress {
  state: 'not_started' | 'running' | 'finished' | 'canceled';
  stop_index: number | null;
  /** reported: Metra says where it is; schedule: worked out from the clock */
  source: 'reported' | 'schedule' | null;
}

/** Where a direct train goes from (or comes to) a station */
export interface ReachableResponse {
  stop: Stop;
  stopIds: string[];
}
