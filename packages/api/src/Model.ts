/**
 * Wire format of the v1 API.
 *
 * Conventions (see docs/api-conventions.md):
 * - snake_case field names, matching GTFS
 * - absent values are `null`, never missing keys
 * - times are ISO 8601 with the agency's UTC offset and whole seconds,
 *   e.g. 2026-11-27T17:42:00-06:00; service days are YYYY-MM-DD
 * - every scheduled event carries a `realtime` object, so clients never have
 *   to guess whether live data was considered
 */
import { RouteId, StopId, Time, TripId } from "@chicagorail/transit"
import { Schema } from "effect"

const IsoDateTime = Schema.String.annotate({
  format: "date-time",
  description: "ISO 8601 date-time with UTC offset, e.g. 2026-11-27T17:42:00-06:00"
})

const nullable = Schema.NullOr

export const Agency = Schema.Literals(["metra", "cta"]).annotate({
  identifier: "Agency",
  description: "Whose trains: metra (the default), or cta for the L"
})

export const ServiceDate = Time.ServiceDate

export const BoardingRule = Schema.Literals(["regular", "none", "phone_agency", "coordinate_with_driver"]).annotate({
  identifier: "BoardingRule",
  description:
    "GTFS pickup_type / drop_off_type: regular, none (not allowed), phone_agency, or coordinate_with_driver (a flag stop)"
})

export const StopRef = Schema.Struct({
  stop_id: StopId,
  name: Schema.String
}).annotate({ identifier: "StopRef" })

export const RouteRef = Schema.Struct({
  route_id: RouteId,
  name: Schema.String.annotate({ description: "What to call the line: its long name, else its short name, else its id" }),
  short_name: nullable(Schema.String),
  long_name: nullable(Schema.String),
  color: nullable(Schema.String).annotate({ description: "Six hex digits without #, e.g. 2E8B57" }),
  text_color: nullable(Schema.String)
}).annotate({ identifier: "RouteRef" })

export const Route = Schema.Struct({
  ...RouteRef.fields,
  description: nullable(Schema.String),
  type: Schema.Int.annotate({ description: "GTFS route_type; 2 is commuter rail (Metra), 1 is the L (CTA)" }),
  url: nullable(Schema.String)
}).annotate({ identifier: "Route" })

export const Stop = Schema.Struct({
  stop_id: StopId,
  name: Schema.String,
  also_known_as: Schema.Array(Schema.String).annotate({ description: "Other names riders use, e.g. Ogilvie" }),
  description: nullable(Schema.String),
  lat: Schema.Finite,
  lon: Schema.Finite,
  zone_id: nullable(Schema.String).annotate({ description: "Fare zone" }),
  url: nullable(Schema.String),
  wheelchair_boarding: Schema.Literals(["unknown", "accessible", "not_accessible"]),
  route_ids: Schema.Array(RouteId).annotate({ description: "Routes with at least one trip calling here" })
}).annotate({ identifier: "Stop" })

export const StopListItem = Schema.Struct({
  ...Stop.fields,
  distance_meters: nullable(Schema.Finite).annotate({
    description: "Distance from the `near` point, or null when `near` was not given"
  })
}).annotate({ identifier: "StopListItem" })

export const TripRef = Schema.Struct({
  trip_id: TripId,
  route_id: RouteId,
  headsign: Schema.String.annotate({ description: "Where the train says it's going: its headsign, else its last stop" }),
  short_name: nullable(Schema.String).annotate({ description: "The number riders know the train by, e.g. 1200" }),
  direction_id: nullable(Schema.Literals([0, 1])),
  direction: nullable(Schema.Literals(["inbound", "outbound"])).annotate({
    description: "inbound: toward downtown Chicago (Metra's direction_id 1); outbound: away from it. null for the L, whose lines run through downtown"
  }),
  origin: StopRef,
  destination: StopRef
}).annotate({ identifier: "TripRef" })

export const Realtime = Schema.Struct({
  state: Schema.Literals(["scheduled", "on_time", "late", "early", "canceled", "skipped"]).annotate({
    description:
      "scheduled: no live information for this event; on_time: within a minute; late / early; canceled: the trip is canceled; skipped: the train won't stop here"
  }),
  delay_seconds: nullable(Schema.Int).annotate({ description: "Seconds behind schedule; negative is early" }),
  predicted: nullable(IsoDateTime).annotate({ description: "When the event is now expected" })
}).annotate({ identifier: "Realtime" })

export const RealtimeStatus = Schema.Struct({
  configured: Schema.Boolean.annotate({ description: "The server has realtime credentials" }),
  available: Schema.Boolean.annotate({ description: "A recent realtime snapshot was used for this response" }),
  fetched_at: nullable(IsoDateTime)
}).annotate({ identifier: "RealtimeStatus" })

export const Alert = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  text: Schema.String,
  url: nullable(Schema.String)
}).annotate({ identifier: "Alert", description: "Something Metra or CTA says about its service, in its own words" })

export const ServiceAlert = Schema.Struct({
  ...Alert.fields,
  about_train: Schema.Boolean.annotate({
    description: "It names a particular train, e.g. one not running its whole route, rather than a line or station"
  }),
  routes: Schema.Array(RouteRef).annotate({ description: "The lines it is tagged with" })
}).annotate({ identifier: "ServiceAlert" })

const LineAlerts = Schema.Array(Alert).annotate({ description: "About these lines or stations as a whole" })
const TrainAlerts = Schema.Array(Alert).annotate({
  description: "About this train, e.g. that it isn't running its whole route. Often the only notice of that"
})

export const StopEvent = Schema.Struct({
  trip: TripRef,
  route: RouteRef,
  service_date: ServiceDate,
  alerts: TrainAlerts,
  stop_sequence: Schema.Int,
  scheduled: IsoDateTime,
  realtime: Realtime,
  pickup: BoardingRule,
  drop_off: BoardingRule
}).annotate({ identifier: "StopEvent" })

export const StopEventsResponse = Schema.Struct({
  stop: Stop,
  events: Schema.Array(StopEvent),
  window: Schema.Struct({ after: IsoDateTime, before: IsoDateTime }),
  alerts: LineAlerts,
  realtime: RealtimeStatus,
  generated_at: IsoDateTime
}).annotate({ identifier: "StopEventsResponse" })

export const TimedCall = Schema.Struct({
  stop_sequence: Schema.Int,
  scheduled: IsoDateTime,
  realtime: Realtime
}).annotate({ identifier: "TimedCall" })

export const DirectTrip = Schema.Struct({
  trip: TripRef,
  route: RouteRef,
  service_date: ServiceDate,
  alerts: TrainAlerts,
  departure: TimedCall,
  arrival: TimedCall,
  scheduled_duration_seconds: Schema.Int,
  stops_between: Schema.Int.annotate({ description: "Intermediate stops between origin and destination" })
}).annotate({ identifier: "DirectTrip" })

export const DirectTripsResponse = Schema.Struct({
  origin: Stop,
  destination: Stop,
  trips: Schema.Array(DirectTrip),
  window: Schema.Struct({ after: IsoDateTime, before: IsoDateTime }),
  alerts: LineAlerts,
  realtime: RealtimeStatus,
  generated_at: IsoDateTime
}).annotate({ identifier: "DirectTripsResponse" })

const LiveTime = Schema.Struct({ scheduled: IsoDateTime, realtime: Realtime })

export const TripCall = Schema.Struct({
  stop: StopRef,
  stop_sequence: Schema.Int,
  arrival: LiveTime,
  departure: LiveTime,
  time: LiveTime.annotate({
    description: "The time to show for this stop: leaving it if it's the first, else reaching it"
  }),
  pickup: BoardingRule,
  drop_off: BoardingRule
}).annotate({ identifier: "TripCall" })

export const VehiclePosition = Schema.Struct({
  lat: Schema.Finite,
  lon: Schema.Finite,
  bearing: nullable(Schema.Finite),
  current_stop_sequence: nullable(Schema.Int),
  current_status: nullable(Schema.Literals(["incoming_at", "stopped_at", "in_transit_to"])),
  measured_at: IsoDateTime
}).annotate({ identifier: "VehiclePosition" })

export const VehicleInService = Schema.Struct({
  trip: TripRef,
  route: RouteRef,
  service_date: ServiceDate,
  position: VehiclePosition,
  stop: nullable(StopRef).annotate({
    description: "The stop the train is at or heading to: as the railroad reports it, else worked out from its position along the trip"
  }),
  realtime: Realtime.annotate({ description: "How the train is running at `stop`" }),
  stop_arrival: nullable(TimedCall).annotate({ description: "When the train reaches `stop`, scheduled and predicted" }),
  stop_index: nullable(Schema.Int).annotate({
    description: "Where `stop` falls among the trip's calls, from 0; with `stop_count`, how far along its run the train is"
  }),
  stop_count: Schema.Int.annotate({ description: "How many stops the trip calls at" }),
  origin_departure: TimedCall.annotate({ description: "When the train leaves the first stop of its trip" }),
  destination_arrival: TimedCall.annotate({ description: "When the train reaches the last stop of its trip" })
}).annotate({ identifier: "VehicleInService" })

export const VehiclesResponse = Schema.Struct({
  vehicles: Schema.Array(VehicleInService),
  realtime: RealtimeStatus,
  generated_at: IsoDateTime
}).annotate({ identifier: "VehiclesResponse" })

export const AlertsResponse = Schema.Struct({
  alerts: Schema.Array(ServiceAlert).annotate({ description: "Those about particular trains first" }),
  realtime: RealtimeStatus,
  generated_at: IsoDateTime
}).annotate({ identifier: "AlertsResponse" })

export const Progress = Schema.Struct({
  state: Schema.Literals(["not_started", "running", "finished", "canceled"]),
  stop_index: nullable(Schema.Int).annotate({
    description: "While running: which of `calls` the train is at or heading to, from 0. Never a stop it is skipping"
  }),
  source: nullable(Schema.Literals(["reported", "schedule"])).annotate({
    description: "While running: reported when the railroad says where the train is, schedule when it's worked out from the clock"
  })
}).annotate({
  identifier: "Progress",
  description: "Where the train is along its run as of `generated_at`, by when things are expected rather than scheduled"
})

export const TripInstanceResponse = Schema.Struct({
  trip: TripRef,
  route: RouteRef,
  service_date: ServiceDate,
  canceled: Schema.Boolean,
  alerts: TrainAlerts,
  line_alerts: LineAlerts,
  calls: Schema.Array(TripCall),
  vehicle: nullable(VehiclePosition).annotate({ description: "Where the train is, when it's out there reporting" }),
  stop_index: nullable(Schema.Int).annotate({
    description: "Which of `calls` the train is at or heading to, from 0; null unless `vehicle` says where it is. See `progress` for every run"
  }),
  progress: Progress,
  realtime: RealtimeStatus,
  generated_at: IsoDateTime
}).annotate({ identifier: "TripInstanceResponse" })

export const Pattern = Schema.Struct({
  direction_id: nullable(Schema.Literals([0, 1])),
  headsign: nullable(Schema.String),
  trip_count: Schema.Int,
  stops: Schema.Array(StopRef)
}).annotate({ identifier: "Pattern" })

export const RouteResponse = Schema.Struct({
  route: Route,
  patterns: Schema.Array(Pattern).annotate({
    description: "Distinct stop sequences the route's trips follow, most common first within each direction"
  })
}).annotate({ identifier: "RouteResponse" })

export const RoutesResponse = Schema.Struct({ routes: Schema.Array(Route) }).annotate({ identifier: "RoutesResponse" })

export const StopsResponse = Schema.Struct({ stops: Schema.Array(StopListItem) }).annotate({
  identifier: "StopsResponse"
})

export const ReachableResponse = Schema.Struct({
  stop: Stop,
  role: Schema.Literals(["origin", "destination"]),
  service_date: ServiceDate,
  stops: Schema.Array(StopRef)
}).annotate({ identifier: "ReachableResponse" })

export const ScheduleEnd = Schema.Struct({
  last_day: ServiceDate.annotate({ description: "The last service day it has trains for" }),
  days_left: Schema.Int.annotate({ description: "Days from today to `last_day`: 0 on the last one, negative once it has run out" })
}).annotate({ identifier: "ScheduleEnd" })

export const FeedResponse = Schema.Struct({
  schedule: Schema.Struct({
    version: Schema.String,
    agency_name: Schema.String,
    timezone: Schema.String,
    valid_from: ServiceDate,
    valid_to: ServiceDate,
    source: Schema.Literals(["download", "bundled"]),
    loaded_at: IsoDateTime,
    last_refresh_error: nullable(Schema.String)
  }),
  runs_out: Schema.Struct({
    metra: ScheduleEnd,
    cta: nullable(ScheduleEnd).annotate({ description: "null when the L's schedule isn't loaded" })
  }).annotate({ description: "When each railroad's schedule needs replacing by a newer one" }),
  realtime: RealtimeStatus
}).annotate({ identifier: "FeedResponse" })

export const HealthResponse = Schema.Struct({
  status: Schema.Literal("ok"),
  schedule_version: Schema.String
}).annotate({ identifier: "HealthResponse" })
