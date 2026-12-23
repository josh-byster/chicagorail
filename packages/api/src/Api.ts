/**
 * The Chicago Rail v1 API definition.
 *
 * This module is the contract: the server implements it, the MCP server and
 * tests call it through a generated client, and the OpenAPI document clients
 * generate their types from is derived from it. It must not import server code.
 */
import { RouteId, StopId, Time, TripId } from "@chicagorail/transit"
import { Context, DateTime, Effect, Option, Schema, SchemaIssue, SchemaTransformation } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware, OpenApi } from "effect/http-api"
import * as Errors from "./Errors.ts"
import * as Model from "./Model.ts"

/** How long an answer stays true, and so how long it may be cached */
export type CachePolicy =
  /** Changes only with the schedule or a deploy: long max-age, then an ETag of what it says */
  | { readonly _tag: "schedule" }
  /** Changes with the date or with realtime data */
  | { readonly _tag: "maxAge"; readonly seconds: number }
  | { readonly _tag: "noStore" }

/** Every endpoint says how its answers may be cached; the server's cache headers follow it */
export class Caching extends Context.Service<Caching, CachePolicy>()("@chicagorail/api/Api/Caching") {}

const SCHEDULE: CachePolicy = { _tag: "schedule" }
const LIVE: CachePolicy = { _tag: "maxAge", seconds: 15 }
const NO_STORE: CachePolicy = { _tag: "noStore" }

const isoWithOffset = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/

const isCalendarDate = Schema.is(Time.ServiceDate)

/** An ISO 8601 date-time with an explicit offset, decoded to epoch milliseconds */
export const InstantParam = Schema.String.annotate({
  format: "date-time",
  description: "ISO 8601 date-time with an explicit offset or Z, e.g. 2026-11-27T17:00:00-06:00"
}).pipe(
  Schema.decodeTo(
    Schema.Finite,
    SchemaTransformation.transformEffect({
      decode: (s: string, options) =>
        isoWithOffset.test(s)
          // DateTime rolls February 30 over to March 2, so check the date itself
          ? Option.match(isCalendarDate(s.slice(0, 10)) ? DateTime.make(s) : Option.none(), {
            onNone: () => Effect.fail(new SchemaIssue.InvalidValue({ message: "Not a real date-time" }, s, options)),
            onSome: (dt) => Effect.succeed(DateTime.toEpochMillis(dt))
          })
          : Effect.fail(
            new SchemaIssue.InvalidValue(
              { message: "Expected an ISO 8601 date-time with an offset, e.g. 2026-11-27T17:00:00-06:00" },
              s,
              options
            )
          ),
      encode: (millis: number) => Effect.succeed(DateTime.formatIso(DateTime.makeUnsafe(millis)))
    })
  )
)

const Limit = (max: number, fallback: number) =>
  Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: max })).annotate({
    description: `Maximum results, 1 to ${max} (default ${fallback})`
  })

const NearParam = Schema.String.annotate({ description: "A point as `lat,lon`, e.g. 41.8789,-87.6403" }).pipe(
  Schema.decodeTo(
    Schema.Struct({
      lat: Schema.Finite.check(Schema.isBetween({ minimum: -90, maximum: 90 })),
      lon: Schema.Finite.check(Schema.isBetween({ minimum: -180, maximum: 180 }))
    }),
    SchemaTransformation.transform({
      decode: (s: string) => {
        const [lat, lon, ...rest] = s.split(",").map((part) => part.trim())
        return rest.length > 0 || lat === undefined || lon === undefined || lat === "" || lon === ""
          ? { lat: Number.NaN, lon: Number.NaN }
          : { lat: Number(lat), lon: Number(lon) }
      },
      encode: ({ lat, lon }) => `${lat},${lon}`
    })
  )
)

/**
 * A whole service day instead of a window: what's still to come today, or all
 * of another day, including trains after the next midnight
 */
const ServiceDay = Schema.optionalKey(Model.ServiceDate)

const SERVICE_DAY =
  "With `service_date` instead of `after` and `before`: that whole service day (what's still to come, if it's today), through its trains after midnight, with no limit unless `limit` is given."

const UNSEEN =
  "While CTA is tracking an L line's trains, trips on it that should be well under way with no train making them are left out."

const AgencyParam = Schema.optionalKey(Model.Agency)

const eventQuery = {
  after: Schema.optionalKey(InstantParam).annotate({ description: "Start of the window (inclusive). Default: now" }),
  before: Schema.optionalKey(InstantParam).annotate({
    description: "End of the window (exclusive). Default: 24 hours after `after`. At most 48 hours after `after`"
  }),
  route_id: Schema.optionalKey(RouteId),
  service_date: ServiceDay,
  limit: Schema.optionalKey(Limit(100, 20))
}

export class ScheduleGroup extends HttpApiGroup.make("schedule")
  .add(
    HttpApiEndpoint.get("listRoutes", "/routes", {
      query: { agency: AgencyParam },
      success: Model.RoutesResponse
    }).annotate(Caching, SCHEDULE).annotateMerge(OpenApi.annotations({ summary: "All routes (lines)" })),
    HttpApiEndpoint.get("getRoute", "/routes/:route_id", {
      params: { route_id: RouteId },
      success: Model.RouteResponse,
      error: Errors.RouteNotFound
    }).annotate(Caching, SCHEDULE).annotateMerge(OpenApi.annotations({ summary: "A route and the stop patterns its trips follow" })),
    HttpApiEndpoint.get("listStops", "/stops", {
      query: {
        q: Schema.optionalKey(Schema.String.check(Schema.isMinLength(1))).annotate({
          description: "Search by name or id; case, punctuation and accents are ignored"
        }),
        near: Schema.optionalKey(NearParam).annotate({ description: "Sort by distance from this point" }),
        route_id: Schema.optionalKey(RouteId).annotate({ description: "Only stops served by this route" }),
        agency: AgencyParam,
        limit: Schema.optionalKey(Limit(500, 500))
      },
      success: Model.StopsResponse,
      error: Errors.RouteNotFound
    }).annotate(Caching, SCHEDULE).annotateMerge(OpenApi.annotations({
      summary: "List or search stops",
      description: "Without `q` or `near`, stops are in feed order. With `q`, best matches first. With `near`, nearest first."
    })),
    HttpApiEndpoint.get("getStop", "/stops/:stop_id", {
      params: { stop_id: StopId },
      success: Model.Stop,
      error: Errors.StopNotFound
    }).annotate(Caching, SCHEDULE).annotateMerge(OpenApi.annotations({ summary: "A stop" })),
    HttpApiEndpoint.get("reachableStops", "/stops/:stop_id/reachable", {
      params: { stop_id: StopId },
      query: {
        role: Schema.Literals(["origin", "destination"]).annotate({
          description: "origin: stops you can ride to from this stop; destination: stops you can ride from to this stop"
        }),
        service_date: Schema.optionalKey(Model.ServiceDate).annotate({ description: "Default: today" })
      },
      success: Model.ReachableResponse,
      error: Errors.StopNotFound
    })
      // Without service_date, reachable means "today", which changes at midnight
      .annotate(Caching, { _tag: "maxAge", seconds: 300 }).annotateMerge(OpenApi.annotations({ summary: "Stops served directly (one train, no transfer) on a service date" }))
  )
  .prefix("/v1")
  .annotateMerge(OpenApi.annotations({ title: "Schedule", description: "Routes and stops from the published schedule" }))
{}

export class ServiceGroup extends HttpApiGroup.make("service")
  .add(
    HttpApiEndpoint.get("departures", "/stops/:stop_id/departures", {
      params: { stop_id: StopId },
      query: eventQuery,
      success: Model.StopEventsResponse,
      error: [Errors.StopNotFound, Errors.RouteNotFound, Errors.InvalidRequest]
    }).annotate(Caching, LIVE).annotateMerge(OpenApi.annotations({
      summary: "Trains a rider can board at a stop",
      description:
        "Ordered by when they are expected to leave. Excludes trains ending here and stops where pickup is not allowed. Includes trains of the previous service day that run past midnight. " + UNSEEN + " " + SERVICE_DAY
    })),
    HttpApiEndpoint.get("arrivals", "/stops/:stop_id/arrivals", {
      params: { stop_id: StopId },
      query: eventQuery,
      success: Model.StopEventsResponse,
      error: [Errors.StopNotFound, Errors.RouteNotFound, Errors.InvalidRequest]
    }).annotate(Caching, LIVE).annotateMerge(OpenApi.annotations({
      summary: "Trains a rider can get off at a stop",
      description:
        "Ordered by when they are expected to arrive. Excludes trains starting here and stops where drop off is not allowed. " +
        UNSEEN + " " + SERVICE_DAY
    })),
    HttpApiEndpoint.get("directTrips", "/trips", {
      query: {
        origin: StopId,
        destination: StopId,
        after: eventQuery.after,
        before: eventQuery.before,
        service_date: ServiceDay,
        limit: Schema.optionalKey(Limit(50, 10))
      },
      success: Model.DirectTripsResponse,
      error: [Errors.StopNotFound, Errors.InvalidRequest]
    }).annotate(Caching, LIVE).annotateMerge(OpenApi.annotations({
      summary: "Direct trains between two stops",
      description:
        "One train, no transfers, departing the origin within the window, ordered by when they are expected to leave. " +
        UNSEEN + " " + SERVICE_DAY
    })),
    HttpApiEndpoint.get("getCurrentTrip", "/trips/:trip_id", {
      params: { trip_id: TripId },
      success: Model.TripInstanceResponse,
      error: [Errors.TripNotFound, Errors.TripNotRunning]
    }).annotate(Caching, LIVE).annotateMerge(OpenApi.annotations({
      summary: "One trip's current run, with every stop and the train's position",
      description:
        "Today's run, or yesterday's while that train is still out after midnight. The response's `service_date` says which."
    })),
    HttpApiEndpoint.get("getTrip", "/trips/:trip_id/:service_date", {
      params: { trip_id: TripId, service_date: Model.ServiceDate },
      success: Model.TripInstanceResponse,
      error: [Errors.TripNotFound, Errors.TripNotRunning]
    }).annotate(Caching, LIVE).annotateMerge(OpenApi.annotations({
      summary: "One trip on one service date, with every stop and the train's position"
    })),
    HttpApiEndpoint.get("listVehicles", "/vehicles", {
      query: { route_id: Schema.optionalKey(RouteId), agency: AgencyParam },
      success: Model.VehiclesResponse,
      error: Errors.RouteNotFound
    }).annotate(Caching, { _tag: "maxAge", seconds: 10 }).annotateMerge(OpenApi.annotations({
      summary: "Trains in service right now, where Metra or CTA reports their position",
      description:
        "Every train with a position from the railroad's realtime feed in the last 15 minutes, with the stop it is at or heading to and how it is running there. Metra's unless `agency=cta` or `route_id` is one of the L's. CTA doesn't say which trip an L train is making: that is worked out from where it is and when. Empty when realtime is unavailable; check `realtime.available`."
    })),
    HttpApiEndpoint.get("listAlerts", "/alerts", {
      query: { agency: AgencyParam },
      success: Model.AlertsResponse
    }).annotate(Caching, LIVE).annotateMerge(OpenApi.annotations({
      summary: "Everything Metra, or CTA about the L, is saying about its service right now",
      description:
        "Service alerts in force, in the railroad's own words, for every line. Metra's unless `agency=cta`. Empty when they are unavailable; check `realtime.available`."
    }))
  )
  .prefix("/v1")
  .annotateMerge(OpenApi.annotations({ title: "Service", description: "Scheduled service merged with live predictions" }))
{}

export class SystemGroup extends HttpApiGroup.make("system")
  .add(
    HttpApiEndpoint.get("feed", "/v1/feed", {
      success: Model.FeedResponse
    }).annotate(Caching, NO_STORE).annotateMerge(OpenApi.annotations({ summary: "Which schedule is loaded, when it runs out, and whether realtime data is flowing" })),
    HttpApiEndpoint.get("health", "/health", {
      success: Model.HealthResponse
    }).annotate(Caching, NO_STORE).annotateMerge(OpenApi.annotations({ summary: "Health check" }))
  )
  .annotateMerge(OpenApi.annotations({ title: "System" }))
{}

export class Api extends HttpApi.make("chicagorail")
  .add(ScheduleGroup)
  .add(ServiceGroup)
  .add(SystemGroup)
  .middleware(HttpApiMiddleware.ProblemDetails)
  .annotateMerge(OpenApi.annotations({
    title: "Chicago Rail API",
    version: "1.0.0",
    description:
      "Schedules and live train predictions for Metra and CTA's L. A stop, route or trip id says which railroad it belongs to; lists are Metra's unless `agency=cta`. Not affiliated with Metra or CTA. Times are ISO 8601 with the America/Chicago offset; service dates are the agency's calendar days. Errors are RFC 9457 problems (application/problem+json)."
  }))
{}
