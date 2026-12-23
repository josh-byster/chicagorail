/**
 * CTA's L beside Metra: its schedule and its service alerts.
 *
 * Kept apart from Metra's feeds so nothing wrong with CTA's can touch Metra. If
 * its schedule can't be loaded the API runs without the L, and says so in the
 * log. The schedule is the bundled `schedule-cta/` (CTA's own download is every
 * bus stop time too, far more than this server can read), rebuilt with
 * `scripts/build-cta-schedule.ts`.
 *
 * There are no live trains: that takes a Train Tracker key. Alerts need none.
 * They are fetched every minute in the background, so no request waits for
 * them, and dropped once they are 15 minutes old.
 */
import { Cta, Feed, Gtfs, Realtime, RouteId, StopId, Time } from "@chicagorail/transit"
import {
  Clock,
  Config,
  Context,
  type DateTime,
  Duration,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Ref,
  Result,
  Schedule,
  Schema
} from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"

const ALERTS_EVERY = Duration.minutes(1)
const ALERTS_MAX_AGE = Duration.minutes(15)
const FETCH_TIMEOUT = Duration.seconds(10)

export const CtaConfig = Config.all({
  dir: Config.String("CTA_SCHEDULE_DIR").pipe(Config.withDefault("schedule-cta")),
  alertsUrl: Config.String("CTA_ALERTS_URL").pipe(
    Config.withDefault("https://lapi.transitchicago.com/api/1.0/alerts.aspx?activeonly=true&outputType=JSON")
  )
})

export class CtaLoadError extends Schema.TaggedError<CtaLoadError>()("CtaLoadError", {
  message: Schema.String
}) {}

const FILES = ["agency.txt", "routes.txt", "stops.txt", "trips.txt", "stop_times.txt", "calendar.txt", "calendar_dates.txt"]

/** Decode and validate the L's schedule from its files */
export const buildFeed = (files: Gtfs.GtfsFiles): Result.Result<Feed.Feed, CtaLoadError> =>
  Result.mapError(
    Result.flatMap(
      Result.mapError(Gtfs.decodeTables(files), (e) => ({ message: `${e.file} line ${e.line}: ${e.message}` })),
      (tables) => Feed.build("cta-bundled", Cta.byStation(tables))
    ),
    ({ message }) => new CtaLoadError({ message })
  )

// CTA's JSON is converted from XML: text can be wrapped, and a list of one is just the one
const Text = Schema.Union([Schema.String, Schema.Struct({ "#cdata-section": Schema.String })])
const textOf = (text: typeof Text.Type) => typeof text === "string" ? text : text["#cdata-section"]
const listOf = <S extends Schema.Top>(item: S) => Schema.Union([Schema.Array(item), item])

const Service = Schema.Struct({
  /** R: a train line; T: a station; B: a bus route; X: the whole system */
  ServiceType: Schema.String,
  ServiceId: Schema.NullOr(Schema.String)
})

/** "2026-12-22T23:00:00" on Chicago's clocks, or just a date */
const LocalTime = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?$/))

const CtaAlert = Schema.Struct({
  AlertId: Schema.String,
  Headline: Text,
  ShortDescription: Text,
  EventStart: Schema.NullOr(LocalTime),
  EventEnd: Schema.NullOr(LocalTime),
  AlertURL: Schema.optionalKey(Schema.NullOr(Text)),
  ImpactedService: Schema.Struct({ Service: listOf(Service) })
})

export const AlertsBody = Schema.Struct({
  CTAAlerts: Schema.Struct({
    ErrorCode: Schema.String,
    ErrorMessage: Schema.NullOr(Schema.String),
    Alert: Schema.optionalKey(Schema.NullOr(listOf(CtaAlert)))
  })
})

const decodeDate = Schema.decodeUnknownOption(Time.ServiceDate)
const decodeTime = Schema.decodeUnknownOption(Time.GtfsTimeFromString)

/** An end given as a date lasts through that day */
const instantOf = (local: string | null, zone: DateTime.TimeZone, end: boolean): Time.Instant | undefined => {
  const [day, clock] = (local ?? "").split("T")
  return Option.getOrUndefined(
    Option.flatMap(decodeDate(day), (date) =>
      clock === undefined
        ? Option.some(Time.midnightOf(end ? Time.addDays(date, 1) : date, zone))
        : Option.map(decodeTime(clock), (time) => Time.instantOf(date, time, zone)))
  )
}

const isList = <A>(value: A | ReadonlyArray<A>): value is ReadonlyArray<A> => Array.isArray(value)
const toList = <A>(value: A | ReadonlyArray<A> | null | undefined): ReadonlyArray<A> =>
  value === null || value === undefined ? [] : isList(value) ? value : [value]

/** What CTA says about the L: alerts only about buses are left out */
export const railAlerts = (feed: Feed.Feed, body: typeof AlertsBody.Type): ReadonlyArray<Realtime.Alert> =>
  toList(body.CTAAlerts.Alert).flatMap((alert) => {
    const services = toList(alert.ImpactedService.Service)
    const idsOf = (type: string) =>
      services.flatMap((s) => (s.ServiceType === type && s.ServiceId !== null ? [s.ServiceId] : []))
    const routeIds = idsOf("R").map((id) => RouteId.make(id)).filter((id) => feed.routesById.has(id))
    const stopIds = idsOf("T").map((id) => StopId.make(id)).filter((id) => feed.stopsById.has(id))
    if (routeIds.length === 0 && stopIds.length === 0 && !services.some((s) => s.ServiceType === "X")) return []
    return [{
      id: `cta-${alert.AlertId}`,
      title: textOf(alert.Headline).trim(),
      text: textOf(alert.ShortDescription).trim(),
      url: alert.AlertURL ? textOf(alert.AlertURL).replace(/^http:/, "https:") : undefined,
      activePeriods: [{
        from: instantOf(alert.EventStart, feed.timeZone, false),
        to: instantOf(alert.EventEnd, feed.timeZone, true)
      }],
      routeIds,
      stopIds,
      tripIds: []
    }]
  })

export class CtaFeed extends Context.Service<CtaFeed, {
  /** The L's schedule, or none when it couldn't be loaded */
  readonly feed: Option.Option<Feed.Feed>
  /** CTA's alerts about the L, with no trains in it; none while they can't be had */
  readonly alerts: Effect.Effect<Option.Option<Realtime.Snapshot>>
}>()("@chicagorail/api/CtaFeed") {
  static readonly layer = Layer.effect(
    CtaFeed,
    Effect.gen(function*() {
      const config = yield* CtaConfig
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const client = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk)

      const feed = yield* Effect.gen(function*() {
        const files: Record<string, string> = {}
        for (const name of FILES) files[name] = yield* fs.readFileString(path.join(path.resolve(config.dir), name))
        return yield* Effect.fromResult(buildFeed(files))
      }).pipe(
        Effect.tap((f) => Effect.logInfo("Loaded CTA schedule", { trips: f.tripsById.size, until: f.validity.end })),
        Effect.asSome,
        Effect.catch((e) => Effect.as(Effect.logError("Running without the L", { error: e.message }), Option.none<Feed.Feed>()))
      )
      if (Option.isNone(feed)) return CtaFeed.of({ feed, alerts: Effect.succeedNone })

      const latest = yield* Ref.make(Option.none<Realtime.Snapshot>())
      const refresh = Effect.gen(function*() {
        const response = yield* client.get(config.alertsUrl)
        const body = yield* HttpClientResponse.schemaBodyJson(AlertsBody)(response)
        if (body.CTAAlerts.ErrorCode !== "0") {
          return yield* new CtaLoadError({ message: `CTA said ${body.CTAAlerts.ErrorCode}: ${body.CTAAlerts.ErrorMessage ?? ""}` })
        }
        const fetchedAt = Time.instantFromMillis(yield* Clock.currentTimeMillis)
        yield* Ref.set(
          latest,
          Option.some({ ...Realtime.emptySnapshot(fetchedAt), alerts: railAlerts(feed.value, body) })
        )
      }).pipe(
        Effect.timeout(FETCH_TIMEOUT),
        Effect.catch((e) => Effect.logWarning("CTA alerts unavailable", { error: e.message }))
      )
      yield* refresh.pipe(Effect.repeat(Schedule.spaced(ALERTS_EVERY)), Effect.forkScoped)

      const alerts = Effect.gen(function*() {
        const now = yield* Clock.currentTimeMillis
        return Option.filter(yield* Ref.get(latest), (s) => now - s.fetchedAt <= Duration.toMillis(ALERTS_MAX_AGE))
      })
      return CtaFeed.of({ feed, alerts })
    })
  )

  /** A fixed schedule and alerts, or neither, for tests */
  static readonly layerStatic = (
    feed: Option.Option<Feed.Feed> = Option.none(),
    alerts: Option.Option<Realtime.Snapshot> = Option.none()
  ) => Layer.succeed(CtaFeed, CtaFeed.of({ feed, alerts: Effect.succeed(alerts) }))
}
