/**
 * Metra's GTFS-realtime feeds (trip updates, vehicle positions and alerts).
 *
 * Fetched in the background every 30 seconds, one fetch at a time, so no
 * request waits for Metra, which often takes seconds to answer. Only just
 * after startup, before the first fetch is done, does a request wait for it,
 * and then at most two seconds. Failures back off (15 minutes after an auth
 * rejection, since retrying won't fix credentials). A snapshot older than five
 * minutes is not used: stale predictions are worse than none. Requests never
 * fail because of realtime; they fall back to the schedule and say so in
 * `realtime.available`.
 */
import { Realtime, Time } from "@chicagorail/transit"
import {
  Cause,
  Clock,
  Config,
  Context,
  Deferred,
  Duration,
  Effect,
  Layer,
  Option,
  Predicate,
  Redacted,
  Ref,
  Schedule,
  Schema
} from "effect"
import { HttpClient, HttpClientError, HttpClientRequest } from "effect/http"
import * as GtfsRt from "./GtfsRt.ts"

const FETCH_EVERY = Duration.seconds(30)
const MAX_AGE = Duration.minutes(5)
const FAILURE_BACKOFF = Duration.minutes(1)
const AUTH_FAILURE_BACKOFF = Duration.minutes(15)
const FETCH_TIMEOUT = Duration.seconds(10)
/** How long a request waits for the first fetch before answering without it */
const FIRST_FETCH_WAIT = Duration.seconds(2)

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
      const latest = yield* Ref.make(Option.none<Realtime.Snapshot>())
      const fetchedOnce = yield* Deferred.make<void>()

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

      /** Fetch once, and say how long to wait before the next */
      const refresh: Effect.Effect<Duration.Duration> = Effect.gen(function*() {
        // Trip updates are required; the others are extra, so their failure drops only them
        const extra = <A, E extends { readonly message: string }>(what: string, effect: Effect.Effect<A, E>, without: A) =>
          Effect.catch(effect, (e) =>
            Effect.as(Effect.logWarning(`${what} unavailable`, { error: e.message }), without))
        const receivedAt = Time.instantFromMillis(yield* Clock.currentTimeMillis)
        const [trips, vehicles, alerts] = yield* Effect.all([
          fetchFeed("/tripupdates"),
          extra(
            "Vehicle positions",
            Effect.flatMap(fetchFeed("/positions"), (bytes) => GtfsRt.decodeVehiclePositions(bytes, receivedAt)),
            new Map()
          ),
          extra("Alerts", Effect.flatMap(fetchFeed("/alerts"), GtfsRt.decodeAlerts), [])
        ], { concurrency: 3 })
        const fetchedAt = Time.instantFromMillis(yield* Clock.currentTimeMillis)
        const snapshot: Realtime.Snapshot = {
          fetchedAt,
          tripUpdates: yield* GtfsRt.decodeTripUpdates(trips),
          vehicles,
          alerts
        }
        yield* Ref.set(latest, Option.some(snapshot))
        return FETCH_EVERY
      }).pipe(
        // Whatever goes wrong, even in decoding, the next fetch still comes
        Effect.catchCause((cause) => {
          const error = Cause.squash(cause)
          const isAuth = Schema.is(RealtimeFetchError)(error) && (error.status === 401 || error.status === 403)
          return Effect.as(
            Effect.logWarning(
              isAuth
                ? "Metra realtime rejected the credentials; check GTFS_TOKEN / GTFS_AUTH_SCHEME"
                : "Realtime refresh failed; serving scheduled times",
              { error: Predicate.isError(error) ? error.message : String(error) }
            ),
            isAuth ? AUTH_FAILURE_BACKOFF : FAILURE_BACKOFF
          )
        }),
        Effect.withSpan("RealtimeFeed.refresh")
      )

      yield* refresh.pipe(
        Effect.tap(Deferred.succeed(fetchedOnce, undefined)),
        Effect.flatMap(Effect.sleep),
        Effect.forever,
        Effect.forkScoped
      )

      const snapshot = Effect.gen(function*() {
        yield* Effect.timeoutOption(Deferred.await(fetchedOnce), FIRST_FETCH_WAIT)
        const now = yield* Clock.currentTimeMillis
        return Option.filter(yield* Ref.get(latest), (snap) => now - snap.fetchedAt <= Duration.toMillis(MAX_AGE))
      })

      return RealtimeFeed.of({ configured: true, snapshot })
    })
  )

  /** A fixed snapshot (or none), for tests */
  static readonly layerStatic = (snapshot: Option.Option<Realtime.Snapshot>) =>
    Layer.succeed(RealtimeFeed, RealtimeFeed.of({ configured: Option.isSome(snapshot), snapshot: Effect.succeed(snapshot) }))
}
