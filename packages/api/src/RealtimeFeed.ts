/**
 * Metra's GTFS-realtime feeds (trip updates and vehicle positions).
 *
 * Fetched on demand and cached for 30 seconds, one fetch at a time. Failures
 * back off (15 minutes after an auth rejection, since retrying won't fix
 * credentials). A snapshot older than five minutes is not used: stale
 * predictions are worse than none. Requests never fail because of realtime;
 * they fall back to the schedule and say so in `realtime.available`.
 */
import { Realtime, Time } from "@chicagorail/transit"
import { Clock, Config, Context, Duration, Effect, Layer, Option, Redacted, Ref, Schedule, Schema, Semaphore } from "effect"
import { HttpClient, HttpClientError, HttpClientRequest } from "effect/http"
import * as GtfsRt from "./GtfsRt.ts"

const CACHE_TTL = Duration.seconds(30)
const MAX_AGE = Duration.minutes(5)
const FAILURE_BACKOFF = Duration.minutes(1)
const AUTH_FAILURE_BACKOFF = Duration.minutes(15)
const FETCH_TIMEOUT = Duration.seconds(10)

export const RealtimeConfig = Config.all({
  baseUrl: Config.String("METRA_RT_URL").pipe(Config.withDefault("https://gtfspublic.metrarr.com/gtfs/public")),
  token: Config.option(Config.Redacted("GTFS_TOKEN")),
  key: Config.option(Config.String("METRA_RT_KEY")),
  secret: Config.option(Config.Redacted("METRA_RT_SECRET")),
  scheme: Config.option(Config.Literals(["basic", "bearer"], "GTFS_AUTH_SCHEME"))
})

/**
 * Metra has issued credentials in two shapes: a key/secret pair for HTTP Basic,
 * and a single token. A token containing ":" is a key:secret pair; anything
 * else is a Bearer token. GTFS_AUTH_SCHEME overrides the guess.
 */
export const authorizationHeader = (config: Config.Success<typeof RealtimeConfig>): Option.Option<Redacted.Redacted> => {
  const raw = Option.orElse(
    Option.map(config.token, (t) => Redacted.value(t).trim()).pipe(Option.filter((t) => t !== "")),
    () => Option.zipWith(config.key, config.secret, (k, s) => `${k}:${Redacted.value(s)}`)
  )
  return Option.map(raw, (value) => {
    const scheme = Option.getOrElse(config.scheme, () => (value.includes(":") ? "basic" : "bearer"))
    return Redacted.make(scheme === "basic" ? `Basic ${Buffer.from(value).toString("base64")}` : `Bearer ${value}`)
  })
}

export class RealtimeFetchError extends Schema.TaggedError<RealtimeFetchError>()("RealtimeFetchError", {
  message: Schema.String,
  status: Schema.optionalKey(Schema.Int)
}) {}

interface State {
  readonly snapshot: Option.Option<Realtime.Snapshot>
  readonly retryAfter: number
}

export class RealtimeFeed extends Context.Service<RealtimeFeed, {
  readonly configured: boolean
  /** A recent snapshot, or none when unconfigured, failing, or stale */
  readonly snapshot: Effect.Effect<Option.Option<Realtime.Snapshot>>
}>()("@chicagorail/api/RealtimeFeed") {
  static readonly layer = Layer.effect(
    RealtimeFeed,
    Effect.gen(function*() {
      const config = yield* RealtimeConfig
      const auth = authorizationHeader(config)
      if (Option.isNone(auth)) {
        yield* Effect.logInfo("Realtime credentials not set (GTFS_TOKEN); serving scheduled times only")
        return RealtimeFeed.of({ configured: false, snapshot: Effect.succeedNone })
      }
      const client = (yield* HttpClient.HttpClient).pipe(
        HttpClient.mapRequest(HttpClientRequest.setHeaders({
          authorization: Redacted.value(auth.value),
          // Metra answers 500 to requests without an Accept header or user agent
          accept: "application/x-protobuf, */*",
          "user-agent": "chicagorail-api/1.0 (+https://chicagorail.app)"
        }))
      )
      const state = yield* Ref.make<State>({ snapshot: Option.none(), retryAfter: 0 })
      const lock = yield* Semaphore.make(1)

      const baseUrl = config.baseUrl.replace(/\/$/, "")
      const fetchFeed = Effect.fnUntraced(
        function*(path: string): Effect.fn.Return<Uint8Array, RealtimeFetchError | HttpClientError.HttpClientError> {
          const response = yield* client.get(`${baseUrl}${path}`)
          if (response.status !== 200) {
            return yield* new RealtimeFetchError({ message: `HTTP ${response.status} from ${path}`, status: response.status })
          }
          return new Uint8Array(yield* response.arrayBuffer)
        },
        Effect.timeout(FETCH_TIMEOUT),
        Effect.mapError((e) => e._tag === "RealtimeFetchError" ? e : new RealtimeFetchError({ message: e.message })),
        // Metra's endpoint fails intermittently with 500s; a quick retry usually succeeds
        Effect.retry({
          schedule: Schedule.exponential(Duration.millis(200)).pipe(Schedule.jittered),
          times: 3,
          while: (e) => e.status === undefined || e.status >= 500
        })
      )

      const refresh = Effect.gen(function*() {
        // Trip updates are required; vehicle positions are extra, so their failure only drops vehicles
        const [trips, positions] = yield* Effect.all([
          fetchFeed("/tripupdates"),
          fetchFeed("/positions").pipe(
            Effect.map(Option.some),
            Effect.catch((e) =>
              Effect.as(Effect.logWarning("Vehicle positions unavailable", { error: e.message }), Option.none())
            )
          )
        ], { concurrency: 2 })
        const fetchedAt = Time.instantFromMillis(yield* Clock.currentTimeMillis)
        const snapshot: Realtime.Snapshot = {
          fetchedAt,
          tripUpdates: yield* GtfsRt.decodeTripUpdates(trips),
          vehicles: Option.isSome(positions)
            ? yield* GtfsRt.decodeVehiclePositions(positions.value, fetchedAt)
            : new Map()
        }
        yield* Ref.set(state, { snapshot: Option.some(snapshot), retryAfter: 0 })
      }).pipe(
        Effect.catch((error) =>
          Effect.gen(function*() {
            const now = yield* Clock.currentTimeMillis
            const isAuth = error._tag === "RealtimeFetchError" && (error.status === 401 || error.status === 403)
            yield* Ref.update(state, (s) => ({
              ...s,
              retryAfter: now + Duration.toMillis(isAuth ? AUTH_FAILURE_BACKOFF : FAILURE_BACKOFF)
            }))
            yield* Effect.logWarning(
              isAuth
                ? "Metra realtime rejected the credentials; check GTFS_TOKEN / GTFS_AUTH_SCHEME"
                : "Realtime refresh failed; serving scheduled times",
              { error: error.message }
            )
          })
        ),
        Effect.withSpan("RealtimeFeed.refresh")
      )

      const isFresh = (s: State, now: number) =>
        Option.exists(s.snapshot, (snap) => now - snap.fetchedAt < Duration.toMillis(CACHE_TTL))

      const snapshot = Effect.gen(function*() {
        const now = yield* Clock.currentTimeMillis
        const before = yield* Ref.get(state)
        if (!isFresh(before, now) && now >= before.retryAfter) {
          yield* lock.withPermit(
            Effect.gen(function*() {
              // Another request may have refreshed while we waited for the lock
              const current = yield* Ref.get(state)
              if (!isFresh(current, now) && now >= current.retryAfter) yield* refresh
            })
          )
        }
        const after = yield* Ref.get(state)
        return Option.filter(after.snapshot, (snap) => now - snap.fetchedAt <= Duration.toMillis(MAX_AGE))
      })

      return RealtimeFeed.of({ configured: true, snapshot })
    })
  )

  /** A fixed snapshot (or none), for tests */
  static readonly layerStatic = (snapshot: Option.Option<Realtime.Snapshot>) =>
    Layer.succeed(RealtimeFeed, RealtimeFeed.of({ configured: Option.isSome(snapshot), snapshot: Effect.succeed(snapshot) }))
}
