import { assert, describe, it } from "@effect/vitest"
import { Clock, ConfigProvider, Duration, Effect, Fiber, Layer, Option, Redacted, Ref } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import { TestClock } from "effect/testing"
import GtfsRealtimeBindings from "gtfs-realtime-bindings"
import { authorizationHeader, RealtimeFeed } from "../src/RealtimeFeed.ts"

const { transit_realtime: rt } = GtfsRealtimeBindings

const feedBytes = (entity: Array<Record<string, unknown>>) =>
  rt.FeedMessage.encode(rt.FeedMessage.fromObject({ header: { gtfsRealtimeVersion: "2.0" }, entity })).finish()

const tripUpdates = feedBytes([{ id: "1", tripUpdate: { trip: { tripId: "T1" }, delay: 120 } }])
const positions = feedBytes([{ id: "v", vehicle: { trip: { tripId: "T1" }, position: { latitude: 41.8, longitude: -87.6 } } }])

/**
 * A fake Metra: `script` lists the status to answer for each request to a
 * path, in order; once it runs out, the path answers 200. `delays` makes a
 * path take that long to answer.
 */
const fakeMetra = (script: Record<string, Array<number>>, delays: Record<string, Duration.Duration> = {}) =>
  Effect.gen(function*() {
    const requests = yield* Ref.make<Array<{ path: string; authorization: string | undefined }>>([])
    const client = HttpClient.make((request, url) =>
      Effect.gen(function*() {
        const path = url.pathname.split("/").pop() ?? ""
        yield* Ref.update(requests, (rs) => [...rs, { path, authorization: request.headers["authorization"] }])
        const delay = delays[path]
        if (delay !== undefined) yield* Effect.sleep(delay)
        const status = script[path]?.shift() ?? 200
        const body = path === "tripupdates" ? tripUpdates : positions
        return HttpClientResponse.fromWeb(request, new Response(status === 200 ? body : "error", { status }))
      })
    )
    return { client, requests }
  })

const run = <A, E>(
  script: Record<string, Array<number>>,
  use: (feed: RealtimeFeed["Service"]) => Effect.Effect<A, E>,
  delays: Record<string, Duration.Duration> = {}
) =>
  Effect.gen(function*() {
    const metra = yield* fakeMetra(script, delays)
    const result = yield* Effect.flatMap(RealtimeFeed, use).pipe(
      Effect.provide(
        RealtimeFeed.layer.pipe(
          Layer.provide(Layer.succeed(HttpClient.HttpClient, metra.client)),
          Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({ GTFS_TOKEN: "secret-token" })))
        )
      )
    )
    return { result, requests: yield* Ref.get(metra.requests) }
  })

describe("RealtimeFeed", () => {
  it.live("retries Metra's intermittent 500s", () =>
    Effect.gen(function*() {
      const { requests, result } = yield* run({ tripupdates: [500, 500] }, (feed) => feed.snapshot)
      assert.isTrue(Option.isSome(result))
      const snapshot = Option.getOrThrow(result)
      assert.strictEqual(snapshot.tripUpdates.get("T1" as never)?.[0]?.delay, 120)
      assert.strictEqual(snapshot.vehicles.size, 1)
      assert.strictEqual(requests.filter((r) => r.path === "tripupdates").length, 3)
      assert.strictEqual(requests[0]?.authorization, "Bearer secret-token")
    }))

  it.live("keeps trip updates when vehicle positions fail", () =>
    Effect.gen(function*() {
      const { result } = yield* run({ positions: [500, 500, 500, 500] }, (feed) => feed.snapshot)
      const snapshot = Option.getOrThrow(result)
      assert.strictEqual(snapshot.tripUpdates.size, 1)
      assert.strictEqual(snapshot.vehicles.size, 0)
    }))

  it.live("gives up quietly, and doesn't retry, on bad credentials", () =>
    Effect.gen(function*() {
      const { requests, result } = yield* run({ tripupdates: [401] }, (feed) =>
        // The second call is within the auth backoff, so it must not hit Metra again
        Effect.andThen(feed.snapshot, feed.snapshot))
      assert.isTrue(Option.isNone(result))
      assert.strictEqual(requests.filter((r) => r.path === "tripupdates").length, 1)
    }))

  it.live("serves the cached snapshot instead of refetching", () =>
    Effect.gen(function*() {
      const { requests } = yield* run({}, (feed) => Effect.andThen(feed.snapshot, feed.snapshot))
      assert.strictEqual(requests.filter((r) => r.path === "tripupdates").length, 1)
    }))

  it.effect("stays fresh however slow Metra is, without a request ever waiting for it", () =>
    Effect.gen(function*() {
      const { requests, result } = yield* run({}, (feed) =>
        Effect.gen(function*() {
          yield* TestClock.adjust(Duration.seconds(5))
          const ages: Array<number> = []
          for (let i = 0; i < 20; i++) {
            yield* TestClock.adjust(Duration.seconds(13))
            const before = yield* Clock.currentTimeMillis
            // Nothing moves the clock here, so a request that waited would hang the test
            const { fetchedAt } = Option.getOrThrow(yield* feed.snapshot)
            ages.push((before - fetchedAt) / 1000)
          }
          return ages
        }), { tripupdates: Duration.seconds(5) })
      assert.isAtMost(Math.max(...result), 35)
      // Every 30 seconds after the last one is done
      assert.strictEqual(requests.filter((r) => r.path === "tripupdates").length, 8)
    }))

  it.effect("drops a snapshot once it's five minutes old, and picks up again when Metra is back", () =>
    Effect.gen(function*() {
      // One fetch works, then Metra is down for the next five (four tries each), a minute apart
      const down = [200, ...Array.from({ length: 24 }, () => 500)]
      const { result } = yield* run({ tripupdates: down }, (feed) =>
        Effect.gen(function*() {
          const availableAfter = (duration: Duration.Input) =>
            Effect.andThen(TestClock.adjust(duration), Effect.map(feed.snapshot, Option.isSome))
          return [
            yield* availableAfter("1 second"),
            yield* availableAfter("4 minutes"),
            yield* availableAfter("90 seconds"),
            yield* availableAfter("4 minutes")
          ]
        }))
      assert.deepStrictEqual(result, [true, true, false, true])
    }))

  it.effect("answers without realtime instead of waiting on a slow Metra", () =>
    Effect.gen(function*() {
      const { result: [first, later] } = yield* run({}, (feed) =>
        Effect.gen(function*() {
          // Without the bound this request would wait the full five seconds, and the test would hang
          const request = yield* Effect.forkChild(feed.snapshot)
          yield* TestClock.adjust(Duration.seconds(2))
          const first = yield* Fiber.join(request)
          // The fetch kept going in the background; once it lands, requests use it
          yield* TestClock.adjust(Duration.seconds(3))
          return [first, yield* feed.snapshot] as const
        }), { tripupdates: Duration.seconds(5) })
      assert.isTrue(Option.isNone(first))
      assert.strictEqual(Option.getOrThrow(later).tripUpdates.size, 1)
    }))

  it("chooses Basic for key:secret tokens and Bearer otherwise", () => {
    const header = (token: string, scheme: Option.Option<"basic" | "bearer"> = Option.none()) =>
      Option.map(
        authorizationHeader({
          baseUrl: "",
          token: Option.some(Redacted.make(token)),
          key: Option.none(),
          secret: Option.none(),
          scheme
        }),
        Redacted.value
      )
    assert.deepStrictEqual(header("abc"), Option.some("Bearer abc"))
    assert.deepStrictEqual(header("key:secret"), Option.some(`Basic ${btoa("key:secret")}`))
    assert.deepStrictEqual(header("abc", Option.some("basic")), Option.some(`Basic ${btoa("abc")}`))
    assert.deepStrictEqual(header("  "), Option.none())
  })
})
