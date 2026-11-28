/**
 * Endpoint implementations. Each handler reads the current feed and (where it
 * matters) a realtime snapshot, runs a pure query from @chicagorail/transit,
 * and presents the result. "Now" comes only from Clock, so tests control it.
 */
import type { RouteId, StopId } from "@chicagorail/transit"
import { Feed as F, Queries, Realtime, Time } from "@chicagorail/transit"
import { Clock, Effect, Layer, Option, Result } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { metraAliases } from "./Aliases.ts"
import { Api } from "./Api.ts"
import * as Errors from "./Errors.ts"
import * as Present from "./Present.ts"
import { RealtimeFeed } from "./RealtimeFeed.ts"
import { ScheduleFeed } from "./ScheduleFeed.ts"

const HOUR = 3600 * 1000
const DEFAULT_WINDOW = 24 * HOUR
const MAX_WINDOW = 48 * HOUR

const findStop = (feed: F.Feed, id: StopId) =>
  Effect.fromResult(Result.mapError(Queries.findStop(feed, id), () => new Errors.StopNotFound({ stop_id: id })))

const findRoute = (feed: F.Feed, id: RouteId) =>
  Effect.fromResult(Result.mapError(Queries.findRoute(feed, id), () => new Errors.RouteNotFound({ route_id: id })))

const resolveWindow = Effect.fnUntraced(function*(after: number | undefined, before: number | undefined) {
  const from = after ?? (yield* Clock.currentTimeMillis)
  const to = before ?? from + DEFAULT_WINDOW
  if (to <= from) return yield* new Errors.InvalidRequest({ detail: "`before` must be later than `after`" })
  if (to - from > MAX_WINDOW) {
    return yield* new Errors.InvalidRequest({ detail: "The window from `after` to `before` can be at most 48 hours" })
  }
  return { from: Time.instantFromMillis(from), to: Time.instantFromMillis(to) }
})

const generatedAt = (feed: F.Feed) =>
  Effect.map(Clock.currentTimeMillis, (now) => Time.formatInstant(Time.instantFromMillis(now), feed.timeZone))

export const ScheduleHandlers = HttpApiBuilder.group(
  Api,
  "schedule",
  Effect.fn(function*(handlers) {
    const schedule = yield* ScheduleFeed
    const feed = Effect.map(schedule.current, (c) => c.feed)

    return handlers.handleAll({
      listRoutes: () => Effect.map(feed, (f) => ({ routes: f.routes.map(Present.route) })),

      getRoute: ({ params }) =>
        Effect.gen(function*() {
          const f = yield* feed
          const route = yield* findRoute(f, params.route_id)
          return {
            route: Present.route(route),
            patterns: Queries.routePatterns(f, route.id).map((p) => Present.pattern(f, p))
          }
        }),

      listStops: ({ query }) =>
        Effect.gen(function*() {
          const f = yield* feed
          const routeId = query.route_id
          if (routeId !== undefined) yield* findRoute(f, routeId)
          const candidates = query.q === undefined ? f.stops : Queries.searchStops(f, query.q, metraAliases)
          const served = routeId === undefined
            ? candidates
            : candidates.filter((s) => f.routesByStop.get(s.id)?.has(routeId) === true)
          const near = query.near
          const withDistance = served.map((s) => ({
            stop: s,
            distance: near === undefined ? null : Queries.distanceMeters(near.lat, near.lon, s.lat, s.lon)
          }))
          // Array.prototype.sort is stable, so ties keep search / feed order
          const ordered = near === undefined
            ? withDistance
            : [...withDistance].sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))
          return {
            stops: ordered.slice(0, query.limit ?? 500).map(({ distance, stop }) => ({
              ...Present.stop(f, stop),
              distance_meters: distance === null ? null : Math.round(distance)
            }))
          }
        }),

      getStop: ({ params }) =>
        Effect.gen(function*() {
          const f = yield* feed
          return Present.stop(f, yield* findStop(f, params.stop_id))
        }),

      reachableStops: ({ params, query }) =>
        Effect.gen(function*() {
          const f = yield* feed
          const stop = yield* findStop(f, params.stop_id)
          const serviceDate = query.service_date ??
            Time.localDateOf(Time.instantFromMillis(yield* Clock.currentTimeMillis), f.timeZone)
          const reachable = Queries.reachableStops(f, stop.id, query.role, serviceDate)
          return {
            stop: Present.stop(f, stop),
            role: query.role,
            service_date: serviceDate,
            stops: f.stops.filter((s) => reachable.has(s.id)).map(Present.stopRef)
          }
        })
    })
  })
)

export const ServiceHandlers = HttpApiBuilder.group(
  Api,
  "service",
  Effect.fn(function*(handlers) {
    const schedule = yield* ScheduleFeed
    const realtime = yield* RealtimeFeed

    const context = Effect.gen(function*() {
      const { feed } = yield* schedule.current
      const snapshot = yield* realtime.snapshot
      const live: Present.Live = {
        configured: realtime.configured,
        available: Option.isSome(snapshot),
        snapshot: Option.getOrElse(snapshot, () => Realtime.emptySnapshot(Time.instantFromMillis(0)))
      }
      return { feed, live }
    })

    const stopEvents = (kind: "arrival" | "departure") =>
    ({ params, query }: {
      readonly params: { readonly stop_id: StopId }
      readonly query: {
        readonly after?: number
        readonly before?: number
        readonly route_id?: RouteId
        readonly limit?: number
      }
    }) =>
      Effect.gen(function*() {
        const window = yield* resolveWindow(query.after, query.before)
        const { feed, live } = yield* context
        const stop = yield* findStop(feed, params.stop_id)
        if (query.route_id !== undefined) yield* findRoute(feed, query.route_id)
        const events = Realtime.liveStopEvents(
          feed,
          live.snapshot,
          (q) => (kind === "departure" ? Queries.departures : Queries.arrivals)(feed, stop.id, q),
          { window, routeId: query.route_id, limit: query.limit ?? 20 },
          kind
        )
        return {
          stop: Present.stop(feed, stop),
          events: events.map((e) => Present.stopEvent(feed, live, e, kind)),
          window: {
            after: Time.formatInstant(window.from, feed.timeZone),
            before: Time.formatInstant(window.to, feed.timeZone)
          },
          realtime: Present.realtimeStatus(live, feed),
          generated_at: yield* generatedAt(feed)
        }
      })

    return handlers.handleAll({
      departures: stopEvents("departure"),
      arrivals: stopEvents("arrival"),

      directTrips: ({ query }) =>
        Effect.gen(function*() {
          if (query.origin === query.destination) {
            return yield* new Errors.InvalidRequest({ detail: "`origin` and `destination` must be different stops" })
          }
          const window = yield* resolveWindow(query.after, query.before)
          const { feed, live } = yield* context
          const origin = yield* findStop(feed, query.origin)
          const destination = yield* findStop(feed, query.destination)
          // Late trains scheduled before the window but leaving in it count too
          const trips = Queries.directTrips(feed, origin.id, destination.id, {
            window: Realtime.widenForLateTrains(window),
            limit: Number.POSITIVE_INFINITY
          })
            .map((t) => ({
              t,
              at: Realtime.expectedAt(
                Realtime.predict(feed, live.snapshot, t.trip, t.serviceDate, t.fromIndex, "departure"),
                t.departAt
              )
            }))
            .filter(({ at }) => Queries.inWindow(window, at))
            .sort((a, b) => a.at - b.at || a.t.departAt - b.t.departAt)
            .slice(0, query.limit ?? 10)
            .map(({ t }) => t)
          return {
            origin: Present.stop(feed, origin),
            destination: Present.stop(feed, destination),
            trips: trips.map((t) => Present.directTrip(feed, live, t)),
            window: {
              after: Time.formatInstant(window.from, feed.timeZone),
              before: Time.formatInstant(window.to, feed.timeZone)
            },
            realtime: Present.realtimeStatus(live, feed),
            generated_at: yield* generatedAt(feed)
          }
        }),

      listVehicles: ({ query }) =>
        Effect.gen(function*() {
          const { feed, live } = yield* context
          if (query.route_id !== undefined) yield* findRoute(feed, query.route_id)
          const vehicles = Realtime.vehiclesInService(feed, live.snapshot)
            .filter((v) => query.route_id === undefined || v.trip.routeId === query.route_id)
            .map((v) => Present.vehicleInService(feed, live, v))
            .sort((a, b) => a.route.route_id.localeCompare(b.route.route_id) || a.trip.trip_id.localeCompare(b.trip.trip_id))
          return {
            vehicles,
            realtime: Present.realtimeStatus(live, feed),
            generated_at: yield* generatedAt(feed)
          }
        }),

      getTrip: ({ params }) =>
        Effect.gen(function*() {
          const { feed, live } = yield* context
          const instance = yield* Effect.fromResult(
            Result.mapError(
              Queries.tripInstance(feed, params.trip_id, params.service_date),
              (e) =>
                e._tag === "TripNotFound"
                  ? new Errors.TripNotFound({ trip_id: params.trip_id })
                  : new Errors.TripNotRunning({ trip_id: params.trip_id, service_date: params.service_date })
            )
          )
          return {
            ...Present.tripInstance(feed, live, instance),
            realtime: Present.realtimeStatus(live, feed),
            generated_at: yield* generatedAt(feed)
          }
        })
    })
  })
)

export const SystemHandlers = HttpApiBuilder.group(
  Api,
  "system",
  Effect.fn(function*(handlers) {
    const schedule = yield* ScheduleFeed
    const realtime = yield* RealtimeFeed

    return handlers.handleAll({
      feed: () =>
        Effect.gen(function*() {
          const { current, lastRefreshError } = yield* schedule.state
          const { feed } = current
          const snapshot = yield* realtime.snapshot
          return {
            schedule: {
              version: feed.version,
              agency_name: feed.agencyName,
              timezone: feed.timeZoneId,
              valid_from: feed.validity.start,
              valid_to: feed.validity.end,
              source: current.source,
              loaded_at: Time.formatInstant(Time.instantFromMillis(current.loadedAt), feed.timeZone),
              last_refresh_error: Option.getOrNull(lastRefreshError)
            },
            realtime: {
              configured: realtime.configured,
              available: Option.isSome(snapshot),
              fetched_at: Option.match(snapshot, {
                onNone: () => null,
                onSome: (s) => Time.formatInstant(s.fetchedAt, feed.timeZone)
              })
            }
          }
        }),

      health: () =>
        Effect.map(schedule.current, ({ feed }) => ({ status: "ok" as const, schedule_version: feed.version }))
    })
  })
)

/** Every handler group; requires ScheduleFeed and RealtimeFeed */
export const HandlersLayer = Layer.mergeAll(ScheduleHandlers, ServiceHandlers, SystemHandlers)
