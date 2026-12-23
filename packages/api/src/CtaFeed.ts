/**
 * CTA's L beside Metra: its schedule, where its trains are, and its service alerts.
 *
 * Kept apart from Metra's feeds so nothing wrong with CTA's can touch Metra. If
 * its schedule can't be loaded the API runs without the L, and says so in the
 * log. The schedule is the bundled `schedule-cta/` (CTA's own download is every
 * bus stop time too, far more than this server can read), rebuilt with
 * `scripts/build-cta-schedule.ts`.
 *
 * Live trains come from Train Tracker and take a key (`CTA_TRAIN_TRACKER_KEY`);
 * without one the L runs on its schedule. Alerts need none. Both are fetched in
 * the background, so no request waits for them, and dropped once they are old.
 * All the lines' trains come in one request, so every 30 seconds is about 2,900
 * of the 100,000 a day CTA allows.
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
  Redacted,
  Ref,
  Result,
  Schedule,
  Schema
} from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"

const ALERTS_EVERY = Duration.minutes(1)
const ALERTS_MAX_AGE = Duration.minutes(15)
const TRAINS_EVERY = Duration.seconds(30)
/** Predictions are only for each train's next stop, so they go off quickly */
const TRAINS_MAX_AGE = Duration.minutes(3)
const FETCH_TIMEOUT = Duration.seconds(10)

export const CtaConfig = Config.all({
  dir: Config.String("CTA_SCHEDULE_DIR").pipe(Config.withDefault("schedule-cta")),
  alertsUrl: Config.String("CTA_ALERTS_URL").pipe(
    Config.withDefault("https://lapi.transitchicago.com/api/1.0/alerts.aspx?activeonly=true&outputType=JSON")
  ),
  trainsUrl: Config.String("CTA_TRAINS_URL").pipe(
    Config.withDefault("https://lapi.transitchicago.com/api/1.0/ttpositions.aspx")
  ),
  trainTrackerKey: Config.option(Config.Redacted("CTA_TRAIN_TRACKER_KEY")).pipe(
    Config.map(Option.filter((key) => Redacted.value(key).trim() !== ""))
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

/** Train Tracker's names for the lines, and the schedule's */
const LINES: ReadonlyMap<string, RouteId> = new Map(
  ["Red", "Blue", "Brn", "G", "Org", "P", "Pink", "Y"].map((id) => [id.toLowerCase(), RouteId.make(id)])
)

const TrackerTrain = Schema.Struct({
  /** Run number */
  rn: Schema.String,
  destNm: Schema.String,
  nextStaId: StopId,
  nextStpId: StopId,
  prdt: LocalTime,
  arrT: LocalTime,
  isApp: Schema.String,
  lat: Schema.FiniteFromString,
  lon: Schema.FiniteFromString,
  heading: Schema.NullOr(Schema.FiniteFromString)
})
const decodeTrain = Schema.decodeUnknownOption(TrackerTrain)

export const TrainsBody = Schema.Struct({
  ctatt: Schema.Struct({
    errCd: Schema.String,
    errNm: Schema.NullOr(Schema.String),
    route: Schema.optionalKey(Schema.NullOr(listOf(Schema.Struct({
      "@name": Schema.String,
      train: Schema.optionalKey(Schema.Unknown)
    }))))
  })
})

/** The trains CTA reports. One with no position or no next stop (just in or out of service) is left out. */
export const liveTrains = (feed: Feed.Feed, body: typeof TrainsBody.Type): ReadonlyArray<Cta.LiveTrain> =>
  toList(body.ctatt.route).flatMap((line) => {
    const routeId = LINES.get(line["@name"].toLowerCase())
    if (routeId === undefined) return []
    return toList(line.train).flatMap((raw) => {
      const train = Option.getOrUndefined(decodeTrain(raw))
      const arrivesAt = instantOf(train?.arrT ?? null, feed.timeZone, false)
      const measuredAt = instantOf(train?.prdt ?? null, feed.timeZone, false)
      if (train === undefined || arrivesAt === undefined || measuredAt === undefined) return []
      return [{
        run: train.rn,
        routeId,
        stationId: train.nextStaId,
        platformId: train.nextStpId,
        destination: train.destNm,
        arrivesAt,
        measuredAt,
        approaching: train.isApp === "1",
        latitude: train.lat,
        longitude: train.lon,
        bearing: train.heading ?? undefined
      }]
    })
  })

interface LatestTrains {
  readonly fetchedAt: Time.Instant
  readonly matches: ReadonlyArray<Cta.Match>
}

export class CtaFeed extends Context.Service<CtaFeed, {
  /** The L's schedule, or none when it couldn't be loaded */
  readonly feed: Option.Option<Feed.Feed>
  /** CTA's alerts about the L, with no trains in it; none while they can't be had */
  readonly alerts: Effect.Effect<Option.Option<Realtime.Snapshot>>
  readonly trains: {
    /** Whether there's a Train Tracker key */
    readonly configured: boolean
    /** How the L is running, with no alerts in it; none while that can't be had */
    readonly snapshot: Effect.Effect<Option.Option<Realtime.Snapshot>>
  }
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
      if (Option.isNone(feed)) {
        return CtaFeed.of({ feed, alerts: Effect.succeedNone, trains: { configured: false, snapshot: Effect.succeedNone } })
      }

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

      if (Option.isNone(config.trainTrackerKey)) {
        yield* Effect.logInfo("No Train Tracker key (CTA_TRAIN_TRACKER_KEY); the L runs on its schedule")
        return CtaFeed.of({ feed, alerts, trains: { configured: false, snapshot: Effect.succeedNone } })
      }
      // As parameters, never in the URL itself: those are left out of error messages
      const trainsRequest = HttpClientRequest.get(config.trainsUrl).pipe(
        HttpClientRequest.setUrlParams({
          key: Redacted.value(config.trainTrackerKey.value).trim(),
          rt: [...LINES.keys()].join(","),
          outputType: "JSON"
        })
      )
      const latestTrains = yield* Ref.make(Option.none<LatestTrains>())
      const refreshTrains = Effect.gen(function*() {
        const response = yield* client.execute(trainsRequest)
        const { ctatt } = yield* HttpClientResponse.schemaBodyJson(TrainsBody)(response)
        if (ctatt.errCd !== "0") {
          return yield* new CtaLoadError({ message: `CTA said ${ctatt.errCd}: ${ctatt.errNm ?? ""}` })
        }
        const fetchedAt = Time.instantFromMillis(yield* Clock.currentTimeMillis)
        yield* Ref.update(latestTrains, (before) =>
          Option.some({
            fetchedAt,
            matches: Cta.matchTrains(
              feed.value,
              liveTrains(feed.value, { ctatt }),
              fetchedAt,
              Option.match(before, { onNone: () => [], onSome: (b) => b.matches })
            )
          }))
      }).pipe(
        Effect.timeout(FETCH_TIMEOUT),
        Effect.catch((e) => Effect.logWarning("CTA trains unavailable", { error: e.message })),
        // Its span would carry the request's parameters, and the key is one
        Effect.withTracerEnabled(false)
      )
      yield* refreshTrains.pipe(Effect.repeat(Schedule.spaced(TRAINS_EVERY)), Effect.forkScoped)

      const trains = Effect.gen(function*() {
        const now = Time.instantFromMillis(yield* Clock.currentTimeMillis)
        return Option.map(
          Option.filter(yield* Ref.get(latestTrains), (t) => now - t.fetchedAt <= Duration.toMillis(TRAINS_MAX_AGE)),
          (t) => Cta.snapshotOf(t.matches, t.fetchedAt, now)
        )
      })
      return CtaFeed.of({ feed, alerts, trains: { configured: true, snapshot: trains } })
    })
  )

  /** A fixed schedule, alerts and trains, or none of them, for tests */
  static readonly layerStatic = (
    feed: Option.Option<Feed.Feed> = Option.none(),
    alerts: Option.Option<Realtime.Snapshot> = Option.none(),
    trains: Option.Option<Realtime.Snapshot> = Option.none()
  ) =>
    Layer.succeed(
      CtaFeed,
      CtaFeed.of({
        feed,
        alerts: Effect.succeed(alerts),
        trains: { configured: Option.isSome(trains), snapshot: Effect.succeed(trains) }
      })
    )
}
