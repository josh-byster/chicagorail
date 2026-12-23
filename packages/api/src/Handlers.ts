/**
 * Endpoint implementations. Each handler reads the current feed and (where it
 * matters) a realtime snapshot, runs a pure query from @chicagorail/transit,
 * and presents the result. "Now" comes only from Clock, so tests control it.
 */
import type { RouteId, StopId, TripId } from "@chicagorail/transit"
import { Alerts, Cta, Feed as F, Queries, Realtime, Time, Timetable } from "@chicagorail/transit"
import { Clock, Effect, Layer, Option, Result } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { metraAliases } from "./Aliases.ts"
import { Api } from "./Api.ts"
import { CtaFeed } from "./CtaFeed.ts"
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

type Agency = "metra" | "cta"

/**
 * Metra's schedule and, when it loaded, the L's. They share no ids, so an id
 * says whose schedule to look in; one nobody has is looked for in Metra's, and
 * not found.
 */
const makeSchedules = Effect.gen(function*() {
  const schedule = yield* ScheduleFeed
  const cta = yield* CtaFeed
  const metra = Effect.map(schedule.current, (c) => c.feed)
  const having = (has: (feed: F.Feed) => boolean) =>
    Effect.map(metra, (feed) => has(feed) ? feed : Option.getOrElse(Option.filter(cta.feed, has), () => feed))
  return {
    /** None when the L's schedule didn't load */
    of: (agency: Agency = "metra"): Effect.Effect<Option.Option<F.Feed>> =>
      agency === "cta" ? Effect.succeed(cta.feed) : Effect.asSome(metra),
    withStop: (id: StopId) => having((feed) => feed.stopsById.has(id)),
    withRoute: (id: RouteId) => having((feed) => feed.routesById.has(id)),
    withTrip: (id: TripId) => having((feed) => feed.tripsById.has(id)),
    isCta: (feed: F.Feed) => Option.exists(cta.feed, (l) => l === feed)
  }
})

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
    const schedules = yield* makeSchedules

    return handlers.handleAll({
      listRoutes: ({ query }) =>
        Effect.map(schedules.of(query.agency), (feed) => ({
          routes: Option.match(feed, { onNone: () => [], onSome: (f) => f.routes.map(Present.route) })
        })),

      getRoute: ({ params }) =>
        Effect.gen(function*() {
          const f = yield* schedules.withRoute(params.route_id)
          const route = yield* findRoute(f, params.route_id)
          return {
            route: Present.route(route),
            patterns: Queries.routePatterns(f, route.id).map((p) => Present.pattern(f, p))
          }
        }),

      listStops: ({ query }) =>
        Effect.gen(function*() {
          const found = yield* schedules.of(query.agency)
          if (Option.isNone(found)) return { stops: [] }
          const f = found.value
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
          const f = yield* schedules.withStop(params.stop_id)
          return Present.stop(f, yield* findStop(f, params.stop_id))
        }),

      reachableStops: ({ params, query }) =>
        Effect.gen(function*() {
          const f = yield* schedules.withStop(params.stop_id)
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
    const schedules = yield* makeSchedules
    const realtime = yield* RealtimeFeed
    const cta = yield* CtaFeed
    const schedule = yield* ScheduleFeed
    const metra = Effect.map(schedule.current, (c) => c.feed)

    const contextOf = Effect.fnUntraced(function*(feed: F.Feed) {
      const isCta = schedules.isCta(feed)
      const live = isCta ? cta.trains : realtime
      const snapshot = yield* live.snapshot
      // CTA's alerts come apart from its trains, and either can be missing
      const alerts = isCta ? yield* cta.alerts : Option.none()
      const now = Time.instantFromMillis(yield* Clock.currentTimeMillis)
      const timetable: Timetable.Timetable = {
        feed,
        now,
        notRunning: isCta && Option.isSome(snapshot) ? Cta.unseen(feed, snapshot.value, now) : undefined,
        snapshot: Option.match(alerts, {
          onNone: () => Option.getOrElse(snapshot, () => Realtime.emptySnapshot(Time.instantFromMillis(0))),
          onSome: (a) => ({ ...Option.getOrElse(snapshot, () => a), alerts: a.alerts })
        })
      }
      const status = Present.realtimeStatus(feed, live.configured, Option.map(snapshot, (s) => s.fetchedAt))
      return { feed, timetable, status }
    })

    const trainResponse = Effect.fnUntraced(function*(
      tripId: TripId,
      find: (timetable: Timetable.Timetable) => Result.Result<
        Timetable.TrainRun,
        Queries.TripNotFound | Queries.TripNotRunning
      >
    ) {
      const { feed, status, timetable } = yield* Effect.flatMap(schedules.withTrip(tripId), contextOf)
      const run = yield* Effect.fromResult(
        Result.mapError(find(timetable), (e) =>
          e._tag === "TripNotFound"
            ? new Errors.TripNotFound({ trip_id: tripId })
            : new Errors.TripNotRunning({ trip_id: tripId, service_date: e.serviceDate }))
      )
      return { ...Present.trainRun(feed, run), realtime: status, generated_at: yield* generatedAt(feed) }
    })

    const stopEvents = (kind: "arrival" | "departure") =>
    ({ params, query }: {
      readonly params: { readonly stop_id: StopId }
      readonly query: WhenQuery & { readonly route_id?: RouteId }
    }) =>
      Effect.gen(function*() {
        const { feed, status, timetable } = yield* Effect.flatMap(schedules.withStop(params.stop_id), contextOf)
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
          alerts: Timetable.lineAlerts(timetable, [stop.id], when).map(Present.alert),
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
          const { feed, status, timetable } = yield* Effect.flatMap(schedules.withStop(query.origin), contextOf)
          if (feed !== (yield* schedules.withStop(query.destination)) && feed.stopsById.has(query.origin)) {
            yield* findStop(yield* schedules.withStop(query.destination), query.destination)
            return yield* new Errors.InvalidRequest({ detail: "No train runs between a Metra station and an L station" })
          }
          const when = yield* resolveWhen(feed, query, 10)
          const origin = yield* findStop(feed, query.origin)
          const destination = yield* findStop(feed, query.destination)
          const trips = Timetable.directTrips(timetable, origin.id, destination.id, when)
          return {
            origin: Present.stop(feed, origin),
            destination: Present.stop(feed, destination),
            trips: trips.map((t) => Present.directTrip(feed, t)),
            alerts: Timetable.lineAlerts(timetable, [origin.id, destination.id], when).map(Present.alert),
            window: presentWindow(feed, when.window),
            realtime: status,
            generated_at: yield* generatedAt(feed)
          }
        }),

      listVehicles: ({ query }) =>
        Effect.gen(function*() {
          // A line says whose trains are meant, unless `agency` does
          const found = query.agency === undefined && query.route_id !== undefined
            ? Option.some(yield* schedules.withRoute(query.route_id))
            : yield* schedules.of(query.agency)
          if (Option.isNone(found)) {
            const metraFeed = yield* metra
            return {
              vehicles: [],
              realtime: Present.realtimeStatus(metraFeed, cta.trains.configured, Option.none()),
              generated_at: yield* generatedAt(metraFeed)
            }
          }
          const { feed, status, timetable } = yield* contextOf(found.value)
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

      listAlerts: Effect.fnUntraced(function*({ query }) {
        const feed = Option.getOrUndefined(yield* schedules.of(query.agency)) ?? (yield* metra)
        const isCta = query.agency === "cta"
        const snapshot = yield* (isCta ? cta.alerts : realtime.snapshot)
        return {
          alerts: Option.match(snapshot, {
            onNone: () => [],
            onSome: (s) => Alerts.trainsFirst(s).map((a) => Present.serviceAlert(feed, a))
          }),
          realtime: Present.realtimeStatus(
            feed,
            isCta || realtime.configured,
            Option.map(snapshot, (s) => s.fetchedAt)
          ),
          generated_at: yield* generatedAt(feed)
        }
      }),

      getCurrentTrip: ({ params }) => trainResponse(params.trip_id, (t) => Timetable.currentTrainRun(t, params.trip_id)),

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
    const cta = yield* CtaFeed

    return handlers.handleAll({
      feed: () =>
        Effect.gen(function*() {
          const { current, lastRefreshError } = yield* schedule.state
          const { feed } = current
          const snapshot = yield* realtime.snapshot
          const now = Time.instantFromMillis(yield* Clock.currentTimeMillis)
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
            runs_out: {
              metra: Present.scheduleEnd(feed, now),
              cta: Option.getOrNull(Option.map(cta.feed, (l) => Present.scheduleEnd(l, now)))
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

/** Every handler group; requires ScheduleFeed, RealtimeFeed and CtaFeed */
export const HandlersLayer = Layer.mergeAll(ScheduleHandlers, ServiceHandlers, SystemHandlers)
