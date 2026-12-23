import { assert, describe, it } from "@effect/vitest"
import { Api } from "@chicagorail/api/Api"
import { HandlersLayer } from "@chicagorail/api/Handlers"
import { CtaFeed } from "@chicagorail/api/CtaFeed"
import { RealtimeFeed } from "@chicagorail/api/RealtimeFeed"
import { ScheduleFeed } from "@chicagorail/api/ScheduleFeed"
import { Effect, Fiber, Layer, Option, Result } from "effect"
import { McpProtocol, McpServer, McpTest } from "effect/ai"
import { TestClock } from "effect/testing"
import { HttpClient, HttpServer } from "effect/http"
import { HttpApiClient, HttpApiMiddleware, HttpApiTest } from "effect/http-api"
import { at, build, files } from "../../transit/test/support/fixture.ts"
import { Rail } from "../src/Rail.ts"
import { INSTRUCTIONS } from "../src/Server.ts"
import { RailToolkit, RailToolkitLayer } from "../src/Tools.ts"

/** The fixture with one trip id written the way Metra writes them */
const metraIds = (text: string | undefined) => (text ?? "").replaceAll("T1,", "BNSF_BN1200_V1_A,")
const railFeed = Result.getOrThrow(
  build({ "trips.txt": metraIds(files["trips.txt"]), "stop_times.txt": metraIds(files["stop_times.txt"]) })
)

/** The real API handlers over the synthetic fixture feed, called in memory */
const RailTest = Layer.effect(Rail, HttpApiTest.groups(Api, ["schedule", "service", "system"])).pipe(
  Layer.provide(Layer.mergeAll(HandlersLayer, HttpServer.layerServices)),
  Layer.provide(HttpApiMiddleware.layerProblemDetails({ includeDetails: true })),
  Layer.provide(Layer.mergeAll(ScheduleFeed.layerStatic(railFeed), RealtimeFeed.layerStatic(Option.none()), CtaFeed.layerStatic()))
)

const clientFor = (rail: Layer.Layer<Rail>) =>
  McpTest.makeClient(McpServer.toolkit(RailToolkit).pipe(Layer.provide(RailToolkitLayer), Layer.provide(rail)), {
    protocols: [McpProtocol.v2025_06_18],
    instructions: INSTRUCTIONS
  })
const client = clientFor(RailTest)

type Structured = Record<string, unknown> & {
  readonly trips?: ReadonlyArray<Record<string, unknown>>
  readonly stops?: ReadonlyArray<Record<string, unknown>>
  readonly candidates?: ReadonlyArray<{ readonly station_id: string; readonly lines: ReadonlyArray<string> }>
}

const call = (name: string, args: Record<string, unknown>) =>
  Effect.gen(function*() {
    const mcp = yield* client
    const result = yield* mcp.callTool({ name, arguments: args })
    const text = result.content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("")
    const body = (result.isError === true ? JSON.parse(text) : result.structuredContent) as Structured
    return { isError: result.isError === true, body }
  })

describe("MCP tools", () => {
  it.effect("lists six read-only tools", () =>
    Effect.gen(function*() {
      const mcp = yield* client
      const { tools } = yield* mcp.listTools()
      assert.deepStrictEqual(tools.map((t) => t.name).sort(), [
        "find_stations",
        "list_lines",
        "next_departures",
        "plan_direct_trip",
        "service_status",
        "trip_status"
      ])
      assert.isTrue(tools.every((t) => t.annotations?.readOnlyHint === true && t.annotations.destructiveHint === false))
    }).pipe(Effect.scoped))

  it.effect("plans a direct trip from station names", () =>
    Effect.gen(function*() {
      const { body, isError } = yield* call("plan_direct_trip", {
        from: "aurora",
        to: "Chicago Union Station",
        after: "2026-11-27T18:00:00-06:00",
        limit: 1
      })
      assert.isFalse(isError)
      assert.deepStrictEqual(body["from"], { station_id: "A", name: "Aurora" })
      const [trip] = body.trips ?? []
      assert.strictEqual(trip?.["trip_id"], "BNSF_BN1200_V1_A")
      assert.strictEqual(trip?.["departs"], "2026-11-27T18:30:00-06:00")
      assert.strictEqual(trip?.["duration_minutes"], 30)
      // Metra's feed has no trip_short_name; the number is in the id
      assert.strictEqual(trip?.["train_number"], "1200")
      assert.strictEqual((trip?.["departure_status"] as { status: string }).status, "scheduled")
    }).pipe(Effect.scoped))

  it.effect("returns candidates for an ambiguous station name", () =>
    Effect.gen(function*() {
      const { body, isError } = yield* call("next_departures", { station: "r" })
      assert.isTrue(isError)
      assert.strictEqual(body["error"], "ambiguous_station")
      assert.isAbove(body.candidates?.length ?? 0, 1)
      // Names alone don't always tell stations apart
      assert.deepStrictEqual(body.candidates?.find((c) => c.station_id === "A")?.lines, ["R1", "R2"])
    }).pipe(Effect.scoped))

  it.effect("reports an unknown station as an error the model can act on", () =>
    Effect.gen(function*() {
      const { body, isError } = yield* call("next_departures", { station: "Hogwarts" })
      assert.isTrue(isError)
      assert.strictEqual(body["error"], "station_not_found")
    }).pipe(Effect.scoped))

  it.effect("says the API is unavailable when it doesn't answer, instead of leaving the assistant waiting", () =>
    Effect.gen(function*() {
      const hanging = HttpApiClient.make(Api, { baseUrl: "http://api.test" }).pipe(
        Effect.provideService(HttpClient.HttpClient, HttpClient.make(() => Effect.never))
      )
      const mcp = yield* clientFor(Layer.effect(Rail, hanging))
      const asking = yield* Effect.forkChild(mcp.callTool({ name: "list_lines", arguments: {} }))
      yield* TestClock.adjust("10 seconds")
      const { content, isError } = yield* Fiber.join(asking)
      assert.isTrue(isError)
      assert.include(content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join(""), "unavailable")
    }).pipe(Effect.scoped))

  it.effect("rejects an unknown line", () =>
    Effect.gen(function*() {
      const { body } = yield* call("next_departures", { station: "Aurora", line: "R9" })
      assert.strictEqual(body["error"], "line_not_found")
    }).pipe(Effect.scoped))

  it.effect("trip status covers every stop, past midnight included", () =>
    Effect.gen(function*() {
      const { body, isError } = yield* call("trip_status", { trip_id: "T2", service_date: "2026-11-27" })
      assert.isFalse(isError)
      assert.deepStrictEqual(
        (body.stops ?? []).map((s) => s["departs"]),
        ["2026-11-27T23:50:00-06:00", "2026-11-28T00:05:00-06:00", "2026-11-28T00:20:00-06:00", "2026-11-28T00:40:00-06:00"]
      )
      assert.isFalse(body["live_data"])
    }).pipe(Effect.scoped))

  it.effect("without a date, trip status is the train still out after midnight", () =>
    Effect.gen(function*() {
      yield* TestClock.setTime(at("2026-11-25", "00:30"))
      const { body } = yield* call("trip_status", { trip_id: "T2" })
      assert.strictEqual(body["service_date"], "2026-11-24")
      // It isn't reporting a position, so where it is comes from the clock, and says so
      assert.deepStrictEqual(body["progress"], { state: "running", at_or_next_stop: "Chicago Union Station", source: "schedule" })
    }).pipe(Effect.scoped))

  it.effect("a train that doesn't run that day is trip_not_found", () =>
    Effect.gen(function*() {
      const { body } = yield* call("trip_status", { trip_id: "BNSF_BN1200_V1_A", service_date: "2026-11-26" })
      assert.strictEqual(body["error"], "trip_not_found")
    }).pipe(Effect.scoped))
})
