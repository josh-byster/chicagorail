/**
 * MCP tools for Metra. Every tool is read-only and calls the v1 API; nothing
 * here knows GTFS. Outputs are compact and phrased for a model to relay to a
 * rider: times are ISO 8601 in Chicago time, delays in minutes.
 */
import { InstantParam } from "@chicagorail/api/Api"
import type * as Model from "@chicagorail/api/Model"
import { RouteId, StationNames, Time, TripId } from "@chicagorail/transit"
import { Duration, Effect, Option, Schema } from "effect"
import { Tool, Toolkit } from "effect/ai"
import { Rail } from "./Rail.ts"

type Wire<S extends { readonly Type: unknown }> = S["Type"]

// ---------------------------------------------------------------------------
// Shared schemas
// ---------------------------------------------------------------------------

export const ToolError = Schema.Struct({
  error: Schema.Literals(["station_not_found", "ambiguous_station", "line_not_found", "trip_not_found", "invalid_request", "unavailable"]),
  message: Schema.String,
  candidates: Schema.optionalKey(Schema.Array(Schema.Struct({
    station_id: Schema.String,
    name: Schema.String,
    // Some stations differ only by their line: two are called Lake Forest
    lines: Schema.Array(Schema.String)
  })))
}).annotate({ identifier: "ToolError" })
type ToolError = typeof ToolError.Type

const fail = (error: ToolError["error"], message: string, extra: Partial<ToolError> = {}) =>
  Effect.fail<ToolError>({ error, message, ...extra })

const Station = Schema.Struct({
  station_id: Schema.String,
  name: Schema.String
})

const StationParam = Schema.String.check(Schema.isMinLength(1)).annotate({
  description: "A station id from find_stations (e.g. CUS) or a station name (e.g. \"Ogilvie\", \"Naperville\")"
})

const LineParam = Schema.String.check(Schema.isMinLength(1)).annotate({
  description: "A line id from list_lines, e.g. BNSF, UP-N, MD-W"
})

const AfterParam = InstantParam.annotate({
  description: "Only trains at or after this time, ISO 8601 with offset, e.g. 2026-11-27T17:00:00-06:00. Default: now"
})

const Status = Schema.Struct({
  status: Schema.Literals(["scheduled", "on_time", "late", "early", "canceled", "skipped"]).annotate({
    description: "scheduled means no live data for this train yet; the other values come from Metra's live feed"
  }),
  delay_minutes: Schema.NullOr(Schema.Number),
  expected: Schema.NullOr(Schema.String).annotate({ description: "Predicted time from live data" })
})

const statusOf = (rt: Wire<typeof Model.Realtime>): typeof Status.Type => ({
  status: rt.state,
  delay_minutes: rt.delay_seconds === null ? null : Math.round(rt.delay_seconds / 6) / 10,
  expected: rt.predicted
})

const NOTE_DIRECT =
  "Direct trains only (no transfers). Times are Chicago time. Live status covers trains Metra is tracking; others show 'scheduled'."

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

const readOnly = <T extends Tool.Any>(tool: T): T =>
  tool
    .annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(Tool.Idempotent, true)
    .annotate(Tool.OpenWorld, false) as T

export const FindStations = readOnly(Tool.make("find_stations", {
  description:
    "Find Metra (Chicago commuter rail) stations by name, by location, or on a line. Use this to get station ids. Names riders use (Ogilvie, Union Station, O'Hare) work.",
  parameters: Schema.Struct({
    query: Schema.optionalKey(Schema.String).annotate({ description: "Name to search for" }),
    near_lat: Schema.optionalKey(Schema.Finite).annotate({ description: "Latitude to sort stations by distance from" }),
    near_lon: Schema.optionalKey(Schema.Finite),
    line: Schema.optionalKey(LineParam),
    limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))).annotate({
      description: "Default 10"
    })
  }),
  success: Schema.Struct({
    stations: Schema.Array(Schema.Struct({
      ...Station.fields,
      also_known_as: Schema.Array(Schema.String),
      lines: Schema.Array(Schema.String),
      distance_km: Schema.NullOr(Schema.Number),
      accessible: Schema.NullOr(Schema.Boolean)
    }))
  }),
  failure: ToolError,
  failureMode: "return"
}))

const Alerts = Schema.Array(Schema.String).annotate({
  description:
    "What Metra says about this, in its own words. Tell the rider: it's often the only notice that a train isn't running its whole route"
})
const alertText = (alerts: ReadonlyArray<Wire<typeof Model.Alert>>) =>
  alerts.map((a) => a.text === "" ? a.title : `${a.title}: ${a.text}`)

const Departure = Schema.Struct({
  time: Schema.String.annotate({ description: "Scheduled departure" }),
  ...Status.fields,
  line: Schema.String,
  line_id: Schema.String,
  headsign: Schema.String,
  final_stop: Schema.String,
  train_number: Schema.NullOr(Schema.String),
  trip_id: Schema.String,
  service_date: Schema.String,
  alerts: Alerts
})

export const NextDepartures = readOnly(Tool.make("next_departures", {
  description:
    "Upcoming Metra trains leaving a station, with live delays and cancellations. Includes late trains that run past midnight.",
  parameters: Schema.Struct({
    station: StationParam,
    line: Schema.optionalKey(LineParam),
    after: Schema.optionalKey(AfterParam),
    limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 30 }))).annotate({
      description: "Default 8"
    })
  }),
  success: Schema.Struct({
    station: Station,
    departures: Schema.Array(Departure),
    line_alerts: Alerts,
    live_data: Schema.Boolean.annotate({ description: "Whether Metra's live feed was available" }),
    as_of: Schema.String
  }),
  failure: ToolError,
  failureMode: "return"
}))

export const PlanDirectTrip = readOnly(Tool.make("plan_direct_trip", {
  description:
    "Direct Metra trains (no transfers) from one station to another, with departure and arrival times and live status. If none are found, the stations aren't on a common line; suggest the downtown terminals as transfer points.",
  parameters: Schema.Struct({
    from: StationParam,
    to: StationParam,
    after: Schema.optionalKey(AfterParam),
    limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 }))).annotate({
      description: "Default 5"
    })
  }),
  success: Schema.Struct({
    from: Station,
    to: Station,
    trips: Schema.Array(Schema.Struct({
      departs: Schema.String,
      departure_status: Status,
      arrives: Schema.String,
      arrival_status: Status,
      duration_minutes: Schema.Number,
      stops_between: Schema.Int,
      line: Schema.String,
      line_id: Schema.String,
      train_number: Schema.NullOr(Schema.String),
      trip_id: Schema.String,
      service_date: Schema.String,
      alerts: Alerts
    })),
    line_alerts: Alerts,
    note: Schema.String
  }),
  failure: ToolError,
  failureMode: "return"
}))

export const TripStatus = readOnly(Tool.make("trip_status", {
  description:
    "Every stop of one Metra train with scheduled and expected times, whether it is canceled, and where the train is now. Use trip_id and service_date from next_departures or plan_direct_trip.",
  parameters: Schema.Struct({
    trip_id: Schema.String.check(Schema.isMinLength(1)),
    service_date: Schema.optionalKey(Time.ServiceDate).annotate({
      description: "YYYY-MM-DD service day the train belongs to. Default: today, or yesterday for a train still running past midnight"
    })
  }),
  success: Schema.Struct({
    trip_id: Schema.String,
    line: Schema.String,
    headsign: Schema.String,
    train_number: Schema.NullOr(Schema.String),
    service_date: Schema.String,
    canceled: Schema.Boolean,
    progress: Schema.Struct({
      state: Schema.Literals(["not_started", "running", "finished", "canceled"]),
      at_or_next_stop: Schema.NullOr(Schema.String).annotate({ description: "While running: the stop it's at or heading to" }),
      source: Schema.NullOr(Schema.Literals(["reported", "schedule"])).annotate({
        description: "reported: Metra says where the train is; schedule: worked out from the clock, so say it's an estimate"
      })
    }),
    alerts: Alerts,
    line_alerts: Alerts,
    stops: Schema.Array(Schema.Struct({
      station: Station,
      arrives: Schema.String,
      departs: Schema.String,
      ...Status.fields
    })),
    position: Schema.NullOr(Schema.Struct({
      lat: Schema.Number,
      lon: Schema.Number,
      status: Schema.NullOr(Schema.String),
      next_or_current_stop: Schema.NullOr(Schema.String),
      measured_at: Schema.String
    })),
    live_data: Schema.Boolean
  }),
  failure: ToolError,
  failureMode: "return"
}))

export const ListLines = readOnly(Tool.make("list_lines", {
  description: "All Metra lines with their ids and colors",
  success: Schema.Struct({
    lines: Schema.Array(Schema.Struct({ line_id: Schema.String, name: Schema.String, color: Schema.NullOr(Schema.String) }))
  }),
  failure: ToolError,
  failureMode: "return"
}))

export const ServiceStatus = readOnly(Tool.make("service_status", {
  description: "Which Metra schedule is loaded, its valid dates, and whether live train data is available right now",
  success: Schema.Struct({
    schedule_valid_from: Schema.String,
    schedule_valid_to: Schema.String,
    schedule_version: Schema.String,
    live_data_configured: Schema.Boolean,
    live_data_available: Schema.Boolean,
    live_data_as_of: Schema.NullOr(Schema.String)
  }),
  failure: ToolError,
  failureMode: "return"
}))

export const RailToolkit = Toolkit.make(FindStations, NextDepartures, PlanDirectTrip, TripStatus, ListLines, ServiceStatus)

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/** API failures as tool errors the model can act on */
const toToolError = (e: { readonly _tag: string; readonly message?: string }): ToolError => {
  switch (e._tag) {
    case "StopNotFound":
      return { error: "station_not_found", message: "No Metra station with that id; use find_stations" }
    case "RouteNotFound":
      return { error: "line_not_found", message: "No Metra line with that id; use list_lines" }
    case "TripNotFound":
      return { error: "trip_not_found", message: "No Metra train with that trip_id; get one from next_departures or plan_direct_trip (it isn't the train number)" }
    case "TripNotRunning":
      return { error: "trip_not_found", message: "That train does not run on that service date" }
    case "InvalidRequest":
    case "BadRequestProblem":
      return { error: "invalid_request", message: e.message ?? "Invalid request" }
    default:
      return { error: "unavailable", message: "The Chicago Rail API is unavailable right now" }
  }
}

/** The API answers in well under a second, or something is wrong with it */
const API_TIMEOUT = Duration.seconds(10)

const decodeRouteId = Schema.decodeUnknownOption(RouteId)
const decodeTripId = Schema.decodeUnknownOption(TripId)

export const RailToolkitLayer = RailToolkit.toLayer(Effect.gen(function*() {
  const rail = yield* Rail

  const call = <A, E extends { readonly _tag: string; readonly message?: string }>(effect: Effect.Effect<A, E>) =>
    Effect.mapError(Effect.timeout(effect, API_TIMEOUT), toToolError)

  const lineId = (line: string | undefined) =>
    line === undefined ? Effect.succeed(undefined) : Option.match(decodeRouteId(line.trim().toUpperCase()), {
      onNone: () => fail("line_not_found", `No Metra line "${line}"; use list_lines`),
      onSome: Effect.succeed
    })

  /** A station id, or a name resolved by search; ambiguous names fail with candidates */
  const resolveStation = Effect.fnUntraced(function*(input: string) {
    const trimmed = input.trim()
    const { stops } = yield* call(rail.schedule.listStops({ query: { q: trimmed, limit: 10 } }))
    const resolved = StationNames.resolve(stops, trimmed, (s) => ({ id: s.stop_id, name: s.name, aliases: s.also_known_as }))
    if (resolved._tag === "One") return resolved.station
    const candidates = stops.map((s) => ({ station_id: s.stop_id, name: s.name, lines: s.route_ids }))
    return yield* candidates.length === 0
      ? fail("station_not_found", `No Metra station matches "${input}"; try find_stations with a shorter name`)
      : fail("ambiguous_station", `"${input}" matches several stations; pick one and pass its station_id`, { candidates })
  })

  const station = (s: Wire<typeof Model.Stop>) => ({ station_id: s.stop_id, name: s.name })

  return RailToolkit.of({
    find_stations: Effect.fn("find_stations")(function*({ limit, line, near_lat, near_lon, query }) {
      if ((near_lat === undefined) !== (near_lon === undefined)) {
        return yield* fail("invalid_request", "Pass both near_lat and near_lon, or neither")
      }
      const route_id = yield* lineId(line)
      const { stops } = yield* call(rail.schedule.listStops({
        query: {
          ...(query !== undefined && query.trim() !== "" ? { q: query } : {}),
          ...(near_lat !== undefined && near_lon !== undefined ? { near: { lat: near_lat, lon: near_lon } } : {}),
          ...(route_id !== undefined ? { route_id } : {}),
          limit: limit ?? 10
        }
      }))
      return {
        stations: stops.map((s) => ({
          ...station(s),
          also_known_as: s.also_known_as,
          lines: s.route_ids,
          distance_km: s.distance_meters === null ? null : Math.round(s.distance_meters / 100) / 10,
          accessible: s.wheelchair_boarding === "unknown" ? null : s.wheelchair_boarding === "accessible"
        }))
      }
    }),

    next_departures: Effect.fn("next_departures")(function*({ after, limit, line, station: input }) {
      const stop = yield* resolveStation(input)
      const route_id = yield* lineId(line)
      const res = yield* call(rail.service.departures({
        params: { stop_id: stop.stop_id },
        query: {
          ...(after !== undefined ? { after } : {}),
          ...(route_id !== undefined ? { route_id } : {}),
          limit: limit ?? 8
        }
      }))
      return {
        station: station(res.stop),
        departures: res.events.map((e) => ({
          time: e.scheduled,
          ...statusOf(e.realtime),
          line: e.route.name,
          line_id: e.route.route_id,
          headsign: e.trip.headsign,
          final_stop: e.trip.destination.name,
          train_number: e.trip.short_name,
          trip_id: e.trip.trip_id,
          service_date: e.service_date,
          alerts: alertText(e.alerts)
        })),
        line_alerts: alertText(res.alerts),
        live_data: res.realtime.available,
        as_of: res.generated_at
      }
    }),

    plan_direct_trip: Effect.fn("plan_direct_trip")(function*({ after, from, limit, to }) {
      const [origin, destination] = yield* Effect.all([resolveStation(from), resolveStation(to)])
      if (origin.stop_id === destination.stop_id) {
        return yield* fail("invalid_request", `"${from}" and "${to}" are the same station`)
      }
      const res = yield* call(rail.service.directTrips({
        query: {
          origin: origin.stop_id,
          destination: destination.stop_id,
          ...(after !== undefined ? { after } : {}),
          limit: limit ?? 5
        }
      }))
      return {
        from: station(res.origin),
        to: station(res.destination),
        trips: res.trips.map((t) => ({
          departs: t.departure.scheduled,
          departure_status: statusOf(t.departure.realtime),
          arrives: t.arrival.scheduled,
          arrival_status: statusOf(t.arrival.realtime),
          duration_minutes: Math.round(t.scheduled_duration_seconds / 60),
          stops_between: t.stops_between,
          line: t.route.name,
          line_id: t.route.route_id,
          train_number: t.trip.short_name,
          trip_id: t.trip.trip_id,
          service_date: t.service_date,
          alerts: alertText(t.alerts)
        })),
        line_alerts: alertText(res.alerts),
        note: NOTE_DIRECT
      }
    }),

    trip_status: Effect.fn("trip_status")(function*({ service_date, trip_id }) {
      const id = yield* Option.match(decodeTripId(trip_id.trim()), {
        onNone: () => fail("trip_not_found", "trip_id is empty"),
        onSome: Effect.succeed
      })
      const res = yield* call(
        service_date === undefined
          ? rail.service.getCurrentTrip({ params: { trip_id: id } })
          : rail.service.getTrip({ params: { trip_id: id, service_date } })
      )
      return {
        trip_id: res.trip.trip_id,
        line: res.route.name,
        headsign: res.trip.headsign,
        train_number: res.trip.short_name,
        service_date: res.service_date,
        canceled: res.canceled,
        progress: {
          state: res.progress.state,
          at_or_next_stop: res.progress.stop_index === null ? null : res.calls[res.progress.stop_index]?.stop.name ?? null,
          source: res.progress.source
        },
        alerts: alertText(res.alerts),
        line_alerts: alertText(res.line_alerts),
        stops: res.calls.map((c) => ({
          station: { station_id: c.stop.stop_id, name: c.stop.name },
          arrives: c.arrival.scheduled,
          departs: c.departure.scheduled,
          ...statusOf(c.time.realtime)
        })),
        position: res.vehicle === null ? null : {
          lat: res.vehicle.lat,
          lon: res.vehicle.lon,
          status: res.vehicle.current_status,
          next_or_current_stop: res.stop_index === null ? null : res.calls[res.stop_index]?.stop.name ?? null,
          measured_at: res.vehicle.measured_at
        },
        live_data: res.realtime.available
      }
    }),

    list_lines: Effect.fn("list_lines")(function*() {
      const { routes } = yield* call(rail.schedule.listRoutes({ query: {} }))
      return { lines: routes.map((r) => ({ line_id: r.route_id, name: r.name, color: r.color })) }
    }),

    service_status: Effect.fn("service_status")(function*() {
      const { realtime, schedule } = yield* call(rail.system.feed())
      return {
        schedule_valid_from: schedule.valid_from,
        schedule_valid_to: schedule.valid_to,
        schedule_version: schedule.version,
        live_data_configured: realtime.configured,
        live_data_available: realtime.available,
        live_data_as_of: realtime.fetched_at
      }
    })
  })
}))
