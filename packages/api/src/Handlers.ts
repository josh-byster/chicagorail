/**
 * Endpoint implementations. Each handler reads the current feed and (where it
 * matters) a realtime snapshot, runs a pure query from @chicagorail/transit,
 * and presents the result. "Now" comes only from Clock, so tests control it.
 */
import type { RouteId, StopId, TripId } from "@chicagorail/transit"
import { Alerts, Feed as F, Queries, Realtime, Time, Timetable } from "@chicagorail/transit"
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

interface WhenQuery {
  readonly after?: number
  readonly before?: number
  readonly service_date?: Time.ServiceDate
  readonly limit?: number
}

/** Which trains a request is about: a whole service day, or a window (the next 24 hours if it doesn't say) */
const resolveWhen = Effect.fnUntraced(function*(feed: F.Feed, query: WhenQuery, fallbackLimit: number) {
  const { after, before, service_date } = query
  const now = yield* Clock.currentTimeMillis
  if (service_date !== undefined) {
    if (after !== undefined || before !== undefined) {
      return yield* new Errors.InvalidRequest({ detail: "Use `service_date`, or `after` and `before`, but not both" })
    }
    return {
      ...Timetable.serviceDay(feed, service_date, Time.instantFromMillis(now)),
      limit: query.limit ?? Number.POSITIVE_INFINITY
    }
  }
  const from = after ?? now
  const to = before ?? from + DEFAULT_WINDOW
  if (to <= from) return yield* new Errors.InvalidRequest({ detail: "`before` must be later than `after`" })
  if (to - from > MAX_WINDOW) {
    return yield* new Errors.InvalidRequest({ detail: "The window from `after` to `before` can be at most 48 hours" })
  }
  return {
    window: { from: Time.instantFromMillis(from), to: Time.instantFromMillis(to) },
    limit: query.limit ?? fallbackLimit
  }
})

const noRoutes: ReadonlySet<RouteId> = new Set()

/** Alerts about the lines at every one of these stations */
const lineAlerts = ({ feed, snapshot }: Timetable.Timetable, stopIds: ReadonlyArray<StopId>) => {
  const [first = noRoutes, ...rest] = stopIds.map((id) => feed.routesByStop.get(id) ?? noRoutes)
  const routeIds = new Set([...first].filter((id) => rest.every((routes) => routes.has(id))))
  return Alerts.forLines(snapshot, { routeIds, stopIds }).map(Present.alert)
}

const presentWindow = (feed: F.Feed, window: Queries.Window) => ({
  after: Time.formatInstant(window.from, feed.timeZone),
  before: Time.formatInstant(window.to, feed.timeZone)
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
      const timetable: Timetable.Timetable = {
        feed,
        snapshot: Option.getOrElse(snapshot, () => Realtime.emptySnapshot(Time.instantFromMillis(0)))
      }
      const status = Present.realtimeStatus(
        feed,
        realtime.configured,
        Option.map(snapshot, (s) => s.fetchedAt)
      )
      return { feed, timetable, status }
    })

    const trainResponse = Effect.fnUntraced(function*(
      tripId: TripId,
      find: (timetable: Timetable.Timetable) => Result.Result<
        Timetable.TrainRun,
        Queries.TripNotFound | Queries.TripNotRunning
      >
    ) {
      const { feed, status, timetable } = yield* context
      const run = yield* Effect.fromResult(
        Result.mapError(find(timetable), (e) =>
          e._tag === "TripNotFound"
            ? new Errors.TripNotFound({ trip_id: tripId })
            : new Errors.TripNotRunning({ trip_id: tripId, service_date: e.serviceDate }))
      )
      const line_alerts = Alerts.forLines(timetable.snapshot, {
        routeIds: new Set([run.trip.routeId]),
        stopIds: run.calls.map((c) => c.stopTime.stopId)
      }).map(Present.alert)
      return { ...Present.trainRun(feed, run), line_alerts, realtime: status, generated_at: yield* generatedAt(feed) }
    })

    const stopEvents = (kind: "arrival" | "departure") =>
    ({ params, query }: {
      readonly params: { readonly stop_id: StopId }
      readonly query: WhenQuery & { readonly route_id?: RouteId }
    }) =>
      Effect.gen(function*() {
        const { feed, status, timetable } = yield* context
        const when = yield* resolveWhen(feed, query, 20)
        const stop = yield* findStop(feed, params.stop_id)
        if (query.route_id !== undefined) yield* findRoute(feed, query.route_id)
        const events = Timetable.stopEvents(timetable, stop.id, kind, {
          ...when,
          routeId: query.route_id
        })
        return {
          stop: Present.stop(feed, stop),
          events: events.map((e) => Present.stopEvent(feed, e)),
          alerts: lineAlerts(timetable, [stop.id]),
          window: presentWindow(feed, when.window),
          realtime: status,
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
          const { feed, status, timetable } = yield* context
          const when = yield* resolveWhen(feed, query, 10)
          const origin = yield* findStop(feed, query.origin)
          const destination = yield* findStop(feed, query.destination)
          const trips = Timetable.directTrips(timetable, origin.id, destination.id, when)
          return {
            origin: Present.stop(feed, origin),
            destination: Present.stop(feed, destination),
            trips: trips.map((t) => Present.directTrip(feed, t)),
            alerts: lineAlerts(timetable, [origin.id, destination.id]),
            window: presentWindow(feed, when.window),
            realtime: status,
            generated_at: yield* generatedAt(feed)
          }
        }),

      listVehicles: ({ query }) =>
        Effect.gen(function*() {
          const { feed, status, timetable } = yield* context
          if (query.route_id !== undefined) yield* findRoute(feed, query.route_id)
          const vehicles = Timetable.runningTrains(timetable)
            .filter((v) => query.route_id === undefined || v.trip.routeId === query.route_id)
            .map((v) => Present.runningTrain(feed, v))
            .sort((a, b) => a.route.route_id.localeCompare(b.route.route_id) || a.trip.trip_id.localeCompare(b.trip.trip_id))
          return {
            vehicles,
            realtime: status,
            generated_at: yield* generatedAt(feed)
          }
        }),

      getCurrentTrip: Effect.fnUntraced(function*({ params }) {
        const now = Time.instantFromMillis(yield* Clock.currentTimeMillis)
        return yield* trainResponse(params.trip_id, (t) => Timetable.currentTrainRun(t, params.trip_id, now))
      }),

      getTrip: ({ params }) =>
        trainResponse(params.trip_id, (t) => Timetable.trainRun(t, params.trip_id, params.service_date))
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
            realtime: Present.realtimeStatus(
              feed,
              realtime.configured,
              Option.map(snapshot, (s) => s.fetchedAt)
            )
          }
        }),

      health: () =>
        Effect.map(schedule.current, ({ feed }) => ({ status: "ok" as const, schedule_version: feed.version }))
    })
  })
)

/** Every handler group; requires ScheduleFeed and RealtimeFeed */
export const HandlersLayer = Layer.mergeAll(ScheduleHandlers, ServiceHandlers, SystemHandlers)
