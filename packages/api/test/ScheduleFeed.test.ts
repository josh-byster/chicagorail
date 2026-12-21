import { assert, describe, it } from "@effect/vitest"
import { Effect, FileSystem, Layer, Option, Path, Ref } from "effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import { TestClock } from "effect/testing"
import { strToU8, zipSync } from "fflate"
import { ScheduleFeed } from "../src/ScheduleFeed.ts"
import { at, files } from "../../transit/test/support/fixture.ts"

const zip = (overrides: Record<string, string> = {}) =>
  zipSync(Object.fromEntries(Object.entries({ ...files, ...overrides }).map(([name, text]) => [name, strToU8(text)])))

/** The fixture with a trip calling at a stop that doesn't exist: decodes, but fails the integrity checks */
const broken = zip({ "stop_times.txt": `${files["stop_times.txt"]}\nT7,08:20:00,08:20:00,NOWHERE,3,0,0` })
const good = zip()
/** The same schedule with one more train: a new version */
const newer = zip({
  "trips.txt": `${files["trips.txt"]}\nR1,DLY,T8,Naperville,1`,
  "stop_times.txt": `${files["stop_times.txt"]}\nT8,09:00:00,09:00:00,A,1,0,0\nT8,09:10:00,09:10:00,B,2,0,0`
})
/** Next year's schedule, published before it starts */
const nextYear = zip({
  "calendar.txt": (files["calendar.txt"] ?? "").replaceAll("20260101,20261231", "20270101,20271231"),
  "calendar_dates.txt": "service_id,date,exception_type\nHOL,20271225,1"
})
const notAZip = strToU8("<html>Metra is down for maintenance</html>")

/** The bundled copy on disk is the fixture itself */
const disk = FileSystem.layerNoop({
  readDirectory: () => Effect.succeed(Object.keys(files)),
  readFileString: (path) => Effect.succeed(files[path.split("/").pop() as keyof typeof files] ?? "")
})

/**
 * The schedule layer as it runs in production, with Metra's download answering
 * whatever `served` holds. Its first refresh, at startup, gets an archive that
 * isn't one; `run` waits for that before handing over.
 */
const run = <A, E>(use: (feed: ScheduleFeed["Service"], serve: (bytes: Uint8Array) => Effect.Effect<void>) => Effect.Effect<A, E>) =>
  Effect.gen(function*() {
    // Inside the fixture's year, and set before the hourly refresh starts counting
    yield* TestClock.setTime(at("2026-12-21", "12:00"))
    const served = yield* Ref.make<Uint8Array>(notAZip)
    const metra = HttpClient.make((request) =>
      Effect.map(Ref.get(served), (bytes) => HttpClientResponse.fromWeb(request, new Response(bytes.slice(), { status: 200 })))
    )
    return yield* Effect.gen(function*() {
      const feed = yield* ScheduleFeed
      while (Option.isNone((yield* feed.state).lastRefreshError)) yield* Effect.yieldNow
      return yield* use(feed, (bytes) => Ref.set(served, bytes))
    }).pipe(
      Effect.provide(
        ScheduleFeed.layer.pipe(Layer.provide(Layer.mergeAll(disk, Path.layer, Layer.succeed(HttpClient.HttpClient, metra))))
      )
    )
  })

describe("ScheduleFeed", () => {
  it.effect("starts on the bundled schedule, and keeps it when the download isn't a schedule", () =>
    run((feed) =>
      Effect.gen(function*() {
        const { current, lastRefreshError } = yield* feed.state
        assert.strictEqual(current.source, "bundled")
        assert.match(Option.getOrThrow(lastRefreshError), /zip/)
      })
    ))

  it.effect("rejects a download that fails its checks whole, and keeps serving the last good one", () =>
    run((feed, serve) =>
      Effect.gen(function*() {
        yield* serve(good)
        yield* feed.refresh
        const loaded = (yield* feed.state).current
        assert.strictEqual(loaded.source, "download")
        assert.isTrue(Option.isNone((yield* feed.state).lastRefreshError))

        yield* serve(broken)
        const failed = yield* Effect.flip(feed.refresh)
        assert.match(failed.message, /NOWHERE/)
        const after = yield* feed.state
        assert.strictEqual(after.current, loaded)
        assert.isTrue(Option.isSome(after.lastRefreshError))
      })
    ))

  it.effect("doesn't swap in a schedule that hasn't started while the current one still runs", () =>
    run((feed, serve) =>
      Effect.gen(function*() {
        yield* serve(nextYear)
        assert.match((yield* Effect.flip(feed.refresh)).message, /2027-01-01 to 2027-12-31/)
        assert.strictEqual((yield* feed.state).current.source, "bundled")

        // Once this year's has run out, it's the one to serve
        yield* TestClock.setTime(at("2027-01-01", "12:00"))
        yield* feed.refresh
        assert.strictEqual((yield* feed.state).current.source, "download")
      })
    ))

  it.effect("swaps in a new version, and leaves an unchanged one alone", () =>
    run((feed, serve) =>
      Effect.gen(function*() {
        yield* serve(good)
        yield* feed.refresh
        const first = (yield* feed.state).current
        yield* feed.refresh
        assert.strictEqual((yield* feed.state).current, first)

        yield* serve(newer)
        yield* feed.refresh
        const second = (yield* feed.state).current
        assert.notStrictEqual(second.feed.version, first.feed.version)
        assert.isTrue(second.feed.tripsById.has("T8" as never))
      })
    ))
})
