/**
 * The published schedule, kept current.
 *
 * On startup the bundled copy (the repo's `schedule/` directory) is loaded
 * before the server accepts requests, so there is always a valid feed. Then
 * the live feed is downloaded, and again every hour. A download replaces the
 * current feed only if it decodes, passes every integrity check, and has
 * service today if the current one does; otherwise the error is logged and
 * recorded, and the previous feed keeps serving.
 */
import { Feed, Gtfs, Time } from "@chicagorail/transit"
import { Clock, Config, Context, Duration, Effect, FileSystem, Layer, Option, Path, Ref, Result, Schedule, Schema } from "effect"
import { HttpClient } from "effect/http"
import { unzipSync } from "fflate"
import { createHash } from "node:crypto"

export interface LoadedFeed {
  readonly feed: Feed.Feed
  readonly source: "download" | "bundled"
  /** Epoch ms */
  readonly loadedAt: number
}

export interface State {
  readonly current: LoadedFeed
  readonly lastRefreshError: Option.Option<string>
}

export class ScheduleLoadError extends Schema.TaggedError<ScheduleLoadError>()("ScheduleLoadError", {
  message: Schema.String
}) {}

/** The GTFS files the domain reads; everything else in the archive is ignored */
const wantedFiles = new Set([
  "agency.txt",
  "routes.txt",
  "stops.txt",
  "trips.txt",
  "stop_times.txt",
  "calendar.txt",
  "calendar_dates.txt"
])

const sha256 = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex").slice(0, 16)

/** Decode and validate a feed from its files. Pure apart from the hash. */
export const buildFeed = (version: string, files: Gtfs.GtfsFiles): Result.Result<Feed.Feed, ScheduleLoadError> =>
  Result.mapError(
    Result.flatMap(
      Result.mapError(Gtfs.decodeTables(files), (e) => `${e.file} line ${e.line}: ${e.message}`),
      (tables) => Result.mapError(Feed.build(version, tables), (e) => e.message)
    ),
    (message) => new ScheduleLoadError({ message })
  )

/** Whether a feed's service dates include the day an instant falls on */
const covers = (feed: Feed.Feed, at: Time.Instant): boolean => {
  const today = Time.localDateOf(at, feed.timeZone)
  return feed.validity.start <= today && today <= feed.validity.end
}

const unzip = (bytes: Uint8Array) =>
  Effect.try({
    try: () => {
      const entries = unzipSync(bytes, { filter: (file) => wantedFiles.has(file.name) })
      const decoder = new TextDecoder("utf-8")
      return Object.fromEntries(Object.entries(entries).map(([name, data]) => [name, decoder.decode(data)]))
    },
    catch: (cause) => new ScheduleLoadError({ message: `Not a readable zip archive: ${String(cause)}` })
  })

export const ScheduleConfig = Config.all({
  url: Config.String("SCHEDULE_URL").pipe(Config.withDefault("https://schedules.metrarail.com/gtfs/schedule.zip")),
  bundledDir: Config.String("SCHEDULE_DIR").pipe(Config.withDefault("schedule")),
  refreshInterval: Config.Duration("SCHEDULE_REFRESH_INTERVAL").pipe(Config.withDefault(Duration.hours(1))),
  downloadTimeout: Config.Duration("SCHEDULE_DOWNLOAD_TIMEOUT").pipe(Config.withDefault(Duration.seconds(60)))
})

export class ScheduleFeed extends Context.Service<ScheduleFeed, {
  /** The feed currently serving requests */
  readonly current: Effect.Effect<LoadedFeed>
  readonly state: Effect.Effect<State>
  /** Download now and swap the feed in if it is valid and new */
  readonly refresh: Effect.Effect<void, ScheduleLoadError>
}>()("@chicagorail/api/ScheduleFeed") {
  /** Load the bundled directory, then keep the downloaded feed current in the background */
  static readonly layer = Layer.effect(
    ScheduleFeed,
    Effect.gen(function*() {
      const config = yield* ScheduleConfig
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const client = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk)

      const loadBundled = Effect.gen(function*() {
        const dir = path.resolve(config.bundledDir)
        const names = (yield* fs.readDirectory(dir)).filter((name) => wantedFiles.has(name))
        const files: Record<string, string> = {}
        for (const name of names) files[name] = yield* fs.readFileString(path.join(dir, name))
        const version = sha256(names.sort().map((n) => files[n]).join("\u0000"))
        return yield* Effect.fromResult(buildFeed(`bundled-${version}`, files))
      }).pipe(
        Effect.mapError((e) =>
          e._tag === "ScheduleLoadError" ? e : new ScheduleLoadError({ message: `Reading ${config.bundledDir}: ${e.message}` })
        )
      )

      const bundled = yield* loadBundled
      const state = yield* Ref.make<State>({
        current: { feed: bundled, source: "bundled", loadedAt: yield* Clock.currentTimeMillis },
        lastRefreshError: Option.none()
      })
      yield* Effect.logInfo("Loaded bundled schedule", { version: bundled.version, trips: bundled.tripsById.size })

      const download = client.get(config.url).pipe(
        Effect.flatMap((response) => response.arrayBuffer),
        Effect.timeout(config.downloadTimeout),
        Effect.retry(Schedule.exponential(Duration.seconds(2)).pipe(Schedule.jittered, Schedule.upTo({ times: 3 }))),
        Effect.mapError((e) => new ScheduleLoadError({ message: `Download failed: ${e.message}` }))
      )

      const refresh = Effect.gen(function*() {
        const bytes = new Uint8Array(yield* download)
        const version = sha256(bytes)
        const { current } = yield* Ref.get(state)
        if (current.feed.version === version) {
          yield* Ref.update(state, (s) => ({ ...s, lastRefreshError: Option.none() }))
          return
        }
        const feed = yield* Effect.flatMap(unzip(bytes), (files) => Effect.fromResult(buildFeed(version, files)))
        const loadedAt = yield* Clock.currentTimeMillis
        const now = Time.instantFromMillis(loadedAt)
        // Next season's schedule published early, or an expired one: swapping it in would empty every board
        if (covers(current.feed, now) && !covers(feed, now)) {
          return yield* new ScheduleLoadError({
            message: `Schedule runs ${feed.validity.start} to ${feed.validity.end}, which doesn't include today`
          })
        }
        yield* Ref.set(state, { current: { feed, source: "download", loadedAt }, lastRefreshError: Option.none() })
        yield* Effect.logInfo("Loaded downloaded schedule", { version, trips: feed.tripsById.size })
      }).pipe(
        Effect.tapError((e) =>
          Effect.andThen(
            Ref.update(state, (s) => ({ ...s, lastRefreshError: Option.some(e.message) })),
            Effect.logWarning("Schedule refresh failed; keeping the current feed", { error: e.message })
          )
        ),
        Effect.withSpan("ScheduleFeed.refresh")
      )

      yield* refresh.pipe(
        Effect.ignore,
        Effect.repeat(Schedule.spaced(config.refreshInterval)),
        Effect.forkScoped
      )

      return ScheduleFeed.of({
        current: Effect.map(Ref.get(state), (s) => s.current),
        state: Ref.get(state),
        refresh
      })
    })
  )

  /** A fixed feed, for tests */
  static readonly layerStatic = (feed: Feed.Feed, loadedAt = 0) =>
    Layer.succeed(
      ScheduleFeed,
      ScheduleFeed.of({
        current: Effect.succeed({ feed, source: "bundled", loadedAt }),
        state: Effect.succeed({ current: { feed, source: "bundled", loadedAt }, lastRefreshError: Option.none() }),
        refresh: Effect.void
      })
    )
}

