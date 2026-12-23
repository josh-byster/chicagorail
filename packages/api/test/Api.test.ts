import { assert, describe, it, layer } from "@effect/vitest"
import type { Realtime } from "@chicagorail/transit"
import { Time } from "@chicagorail/transit"
import { Context, Effect, Layer, Option } from "effect"
import { TestClock } from "effect/testing"
import { HttpRouter, HttpServer } from "effect/http"
import { HttpApi, HttpApiMiddleware, HttpApiTest } from "effect/http-api"
import { Api, Caching } from "../src/Api.ts"
import { HandlersLayer } from "../src/Handlers.ts"
import { CtaFeed } from "../src/CtaFeed.ts"
import { RealtimeFeed } from "../src/RealtimeFeed.ts"
import { ScheduleFeed } from "../src/ScheduleFeed.ts"
import { AppLayer, cachePolicy } from "../src/Server.ts"
import { at, date, feed, route, stop, trip } from "../../transit/test/support/fixture.ts"

const Feeds = (snapshot: Option.Option<Realtime.Snapshot> = Option.none()) =>
  Layer.mergeAll(ScheduleFeed.layerStatic(feed), RealtimeFeed.layerStatic(snapshot), CtaFeed.layerStatic())

const ClientServices = (snapshot?: Option.Option<Realtime.Snapshot>) =>
  Layer.mergeAll(HandlersLayer, HttpServer.layerServices).pipe(
    Layer.provideMerge(HttpApiMiddleware.layerProblemDetails({ includeDetails: true })),
    Layer.provide(Feeds(snapshot))
  )

const client = HttpApiTest.groups(Api, ["schedule", "service", "system"])

/** Friday 2026-11-27, 5 PM Chicago */
const FRIDAY_5PM = at("2026-11-27", "17:00")

layer(ClientServices())("schedule-only", (it) => {
  it.effect("departures after 6 PM use that evening's service day", () =>
    Effect.gen(function*() {
      const api = yield* client
      const res = yield* api.service.departures({
        params: { stop_id: stop("A") },
        query: { after: at("2026-11-27", "18:15"), before: at("2026-11-27", "19:00") }
      })
      assert.deepStrictEqual(res.events.map((e) => [e.trip.trip_id, e.service_date, e.scheduled]), [
        ["T1", "2026-11-27", "2026-11-27T18:30:00-06:00"]
      ])
      assert.deepStrictEqual(res.events[0]?.realtime, { state: "scheduled", delay_seconds: null, predicted: null })
      assert.deepStrictEqual(res.realtime, { configured: false, available: false, fetched_at: null })
    }))

  it.effect("after midnight, the previous service day's late train is included", () =>
    Effect.gen(function*() {
      const api = yield* client
      const res = yield* api.service.departures({
        params: { stop_id: stop("B") },
        query: { after: at("2026-11-28", "00:00"), before: at("2026-11-28", "01:00") }
      })
      assert.deepStrictEqual(res.events.map((e) => [e.trip.trip_id, e.service_date, e.scheduled]), [
        ["T2", "2026-11-27", "2026-11-28T00:05:00-06:00"]
      ])
    }))

  it.effect("defaults the window to the next 24 hours from the Clock", () =>
    Effect.gen(function*() {
      yield* TestClock.setTime(FRIDAY_5PM)
      const api = yield* client
      const res = yield* api.service.departures({ params: { stop_id: stop("A") }, query: { limit: 3 } })
      assert.deepStrictEqual(res.window, { after: "2026-11-27T17:00:00-06:00", before: "2026-11-28T17:00:00-06:00" })
      assert.deepStrictEqual(res.events.map((e) => e.trip.trip_id), ["T1", "T2", "T7"])
    }))

  it.effect("a service day runs past midnight, in full unless limited, and can't also be a window", () =>
    Effect.gen(function*() {
      yield* TestClock.setTime(FRIDAY_5PM)
      const api = yield* client
      const service_date = date("2026-11-27")
      const day = (limit?: number) =>
        api.service.directTrips({
          query: { origin: stop("B"), destination: stop("D"), service_date, ...(limit === undefined ? {} : { limit }) }
        })
      const times = (res: { readonly trips: ReadonlyArray<{ readonly departure: { readonly scheduled: string } }> }) =>
        res.trips.map((t) => t.departure.scheduled)
      assert.deepStrictEqual(times(yield* day()), ["2026-11-27T18:41:00-06:00", "2026-11-28T00:05:00-06:00"])
      assert.deepStrictEqual(times(yield* day(1)), ["2026-11-27T18:41:00-06:00"])
      const both = yield* Effect.flip(api.service.departures({
        params: { stop_id: stop("B") },
        query: { service_date, after: FRIDAY_5PM }
      }))
      assert.strictEqual(both._tag, "InvalidRequest")
    }))

  it.effect("arrivals exclude stops where drop off is not allowed", () =>
    Effect.gen(function*() {
      const api = yield* client
      const window = { after: at("2026-11-27", "06:00"), before: at("2026-11-27", "08:00") }
      const atC = yield* api.service.arrivals({ params: { stop_id: stop("C") }, query: window })
      assert.deepStrictEqual(atC.events.map((e) => e.trip.trip_id), [])
      const fromB = yield* api.service.departures({ params: { stop_id: stop("B") }, query: window })
      assert.deepStrictEqual(fromB.events.map((e) => e.trip.trip_id), [])
    }))

  it.effect("direct trips report duration and stops between", () =>
    Effect.gen(function*() {
      const api = yield* client
      const res = yield* api.service.directTrips({
        query: { origin: stop("A"), destination: stop("D"), after: at("2026-11-27", "18:00") }
      })
      const first = res.trips[0]
      assert.strictEqual(first?.trip.trip_id, "T1")
      assert.strictEqual(first?.scheduled_duration_seconds, 30 * 60)
      assert.strictEqual(first?.stops_between, 2)
      assert.strictEqual(first?.arrival.scheduled, "2026-11-27T19:00:00-06:00")
    }))

  it.effect("a trip instance resolves times on its own service date", () =>
    Effect.gen(function*() {
      const api = yield* client
      const res = yield* api.service.getTrip({ params: { trip_id: trip("T2"), service_date: date("2026-11-27") } })
      assert.deepStrictEqual(res.calls.map((c) => c.arrival.scheduled), [
        "2026-11-27T23:50:00-06:00",
        "2026-11-28T00:05:00-06:00",
        "2026-11-28T00:20:00-06:00",
        "2026-11-28T00:40:00-06:00"
      ])
      assert.isFalse(res.canceled)
      assert.isNull(res.vehicle)
    }))

  it.effect("a trip says how to show it: line name, headsign, direction, a time per stop, and where it is", () =>
    Effect.gen(function*() {
      const api = yield* client
      yield* TestClock.setTime(at("2026-11-27", "18:45"))
      const res = yield* api.service.getTrip({ params: { trip_id: trip("T1"), service_date: date("2026-11-27") } })
      assert.deepStrictEqual(
        [res.route.name, res.trip.headsign, res.trip.direction],
        ["Line One", "Chicago Union Station", "inbound"]
      )
      // Leaving the first stop, reaching the rest: B is reached at 18:40 and left at 18:41
      assert.deepStrictEqual(res.calls.map((c) => c.time.scheduled), [
        "2026-11-27T18:30:00-06:00",
        "2026-11-27T18:40:00-06:00",
        "2026-11-27T18:50:00-06:00",
        "2026-11-27T19:00:00-06:00"
      ])
      assert.deepStrictEqual(res.progress, { state: "running", stop_index: 2, source: "schedule" })
      assert.isNull(res.stop_index)
      const route2 = yield* api.service.getTrip({ params: { trip_id: trip("T4"), service_date: date("2026-11-28") } })
      assert.deepStrictEqual([route2.route.name, route2.trip.direction], ["Line Two", "outbound"])
      assert.deepStrictEqual(route2.progress, { state: "not_started", stop_index: null, source: null })
    }))

  it.effect("a trip without a date is the run still out after midnight", () =>
    Effect.gen(function*() {
      const api = yield* client
      // T2 runs every weekday: at 00:30 on Wednesday, Tuesday's is still on its way
      yield* TestClock.setTime(at("2026-11-25", "00:30"))
      const lastNight = yield* api.service.getCurrentTrip({ params: { trip_id: trip("T2") } })
      assert.strictEqual(lastNight.service_date, "2026-11-24")
      yield* TestClock.setTime(at("2026-11-25", "12:00"))
      const tonight = yield* api.service.getCurrentTrip({ params: { trip_id: trip("T2") } })
      assert.strictEqual(tonight.service_date, "2026-11-25")
    }))

  it.effect("typed errors: unknown stop, unknown route, trip not running, bad window", () =>
    Effect.gen(function*() {
      const api = yield* client
      const unknownStop = yield* Effect.flip(api.schedule.getStop({ params: { stop_id: stop("ZZZ") } }))
      assert.strictEqual(unknownStop._tag, "StopNotFound")

      const unknownRoute = yield* Effect.flip(
        api.service.departures({ params: { stop_id: stop("A") }, query: { route_id: route("R9") } })
      )
      assert.strictEqual(unknownRoute._tag, "RouteNotFound")

      // Thanksgiving has no weekday service
      const notRunning = yield* Effect.flip(
        api.service.getTrip({ params: { trip_id: trip("T1"), service_date: date("2026-11-26") } })
      )
      assert.strictEqual(notRunning._tag, "TripNotRunning")

      const backwards = yield* Effect.flip(
        api.service.departures({
          params: { stop_id: stop("A") },
          query: { after: at("2026-11-27", "18:00"), before: at("2026-11-27", "17:00") }
        })
      )
      assert.strictEqual(backwards._tag, "InvalidRequest")
    }))

  it.effect("stops: search, distance ordering, route filter", () =>
    Effect.gen(function*() {
      const api = yield* client
      const search = yield* api.schedule.listStops({ query: { q: "union" } })
      assert.deepStrictEqual(search.stops.map((s) => s.stop_id), ["D"])

      const near = yield* api.schedule.listStops({ query: { near: { lat: 41.88, lon: -87.64 }, limit: 2 } })
      assert.deepStrictEqual<unknown>(near.stops.map((s) => [s.stop_id, s.distance_meters]), [["D", 0], ["C", 5317]])

      const onR2 = yield* api.schedule.listStops({ query: { route_id: route("R2") } })
      assert.deepStrictEqual(onR2.stops.map((s) => s.stop_id), ["A", "B", "C", "D"])

      const a = yield* api.schedule.getStop({ params: { stop_id: stop("A") } })
      assert.deepStrictEqual<unknown>(a.route_ids, ["R1", "R2"])
      assert.strictEqual(a.wheelchair_boarding, "accessible")
    }))

  it.effect("reachable stops respect boarding rules", () =>
    Effect.gen(function*() {
      const api = yield* client
      const fromB = yield* api.schedule.reachableStops({
        params: { stop_id: stop("B") },
        query: { role: "origin", service_date: date("2026-11-27") }
      })
      // T3 can't be boarded at B, but T1/T2/T5 can, reaching C and D (and A on the loop)
      assert.deepStrictEqual(fromB.stops.map((s) => s.stop_id), ["A", "C", "D"])
    }))
})

describe("with realtime", () => {
  const alert = (a: Partial<Realtime.Alert>): Realtime.Alert => ({
    id: "", title: "", text: "", activePeriods: [], routeIds: [], stopIds: [], tripIds: [], ...a
  })
  const fetchedAt = at("2026-11-27", "18:35")
  const snapshot: Realtime.Snapshot = {
    fetchedAt,
    tripUpdates: new Map([
      [trip("T1"), [{
        tripId: trip("T1"),
        startDate: date("2026-11-27"),
        canceled: false,
        stopTimeUpdates: [{ stopSequence: 2, arrival: { delay: 300 }, departure: { delay: 300 }, relationship: "scheduled" }]
      }]],
      [trip("T2"), [{ tripId: trip("T2"), startDate: date("2026-11-27"), canceled: true, stopTimeUpdates: [] }]]
    ]),
    vehicles: new Map([
      [trip("T1"), [{
        tripId: trip("T1"),
        startDate: date("2026-11-27"),
        latitude: 41.77,
        longitude: -88.2,
        currentStopSequence: 2,
        currentStatus: "in_transit_to",
        timestamp: Time.instantFromMillis(fetchedAt - 20_000)
      }]]
    ]),
    alerts: [
      alert({ id: "train", title: "R1 Train T1 - Will Not Operate", tripIds: [trip("T1")] }),
      alert({ id: "line", title: "R1 station construction", text: "Use caution", routeIds: [route("R1")] }),
      alert({ id: "elsewhere", title: "R2 station construction", routeIds: [route("R2")] })
    ]
  }

  layer(ClientServices(Option.some(snapshot)))("live", (it) => {
    it.effect("alerts are on the trains and lines they're about", () =>
      Effect.gen(function*() {
        yield* TestClock.setTime(fetchedAt)
        const api = yield* client
        const board = yield* api.service.departures({
          params: { stop_id: stop("D") },
          query: { service_date: date("2026-11-27") }
        })
        assert.deepStrictEqual(board.alerts.map((a) => a.id), ["line", "elsewhere"])
        const trips = yield* api.service.directTrips({
          query: { origin: stop("B"), destination: stop("D"), service_date: date("2026-11-27") }
        })
        assert.deepStrictEqual(trips.alerts.map((a) => a.id), ["line", "elsewhere"])
        assert.deepStrictEqual(trips.trips.map((t) => [t.trip.trip_id, t.alerts.map((a) => a.id)]), [["T1", ["train"]], ["T2", []]])
        const t1 = yield* api.service.getTrip({ params: { trip_id: trip("T1"), service_date: date("2026-11-27") } })
        assert.deepStrictEqual(t1.alerts.map((a) => a.id), ["train"])
        assert.deepStrictEqual(t1.line_alerts, [{ id: "line", title: "R1 station construction", text: "Use caution", url: null }])
      }))

    it.effect("lists every alert, about trains first, with its lines", () =>
      Effect.gen(function*() {
        const api = yield* client
        const res = yield* api.service.listAlerts({ query: {} })
        assert.deepStrictEqual(res.alerts.map((a) => [a.id, a.about_train, a.routes.map((r) => String(r.route_id))]), [
          ["train", true, []],
          ["line", false, ["R1"]],
          ["elsewhere", false, ["R2"]]
        ])
        assert.isTrue(res.realtime.available)
      }))

    it.effect("delays, cancellations and vehicles show up on events", () =>
      Effect.gen(function*() {
        const api = yield* client
        const res = yield* api.service.departures({
          params: { stop_id: stop("B") },
          query: { after: at("2026-11-27", "18:00"), before: at("2026-11-28", "01:00") }
        })
        assert.deepStrictEqual<unknown>(res.events.map((e) => [e.trip.trip_id, e.realtime]), [
          ["T1", { state: "late", delay_seconds: 300, predicted: "2026-11-27T18:46:00-06:00" }],
          ["T2", { state: "canceled", delay_seconds: null, predicted: null }]
        ])
        assert.deepStrictEqual(res.realtime, {
          configured: true,
          available: true,
          fetched_at: "2026-11-27T18:35:00-06:00"
        })

        const t1 = yield* api.service.getTrip({ params: { trip_id: trip("T1"), service_date: date("2026-11-27") } })
        assert.deepStrictEqual(t1.progress, { state: "running", stop_index: 1, source: "reported" })
        assert.deepStrictEqual(t1.vehicle, {
          lat: 41.77,
          lon: -88.2,
          bearing: null,
          current_stop_sequence: 2,
          current_status: "in_transit_to",
          measured_at: "2026-11-27T18:34:40-06:00"
        })
        const t2 = yield* api.service.getTrip({ params: { trip_id: trip("T2"), service_date: date("2026-11-27") } })
        assert.isTrue(t2.canceled)
      }))

    it.effect("lists trains in service with where they're heading", () =>
      Effect.gen(function*() {
        const api = yield* client
        const res = yield* api.service.listVehicles({ query: {} })
        assert.deepStrictEqual<unknown>(
          res.vehicles.map((v) => [v.trip.trip_id, v.service_date, v.stop?.stop_id, v.realtime.state, v.position.lat]),
          [["T1", "2026-11-27", "B", "late", 41.77]]
        )
        const [t1] = res.vehicles
        assert.deepStrictEqual<unknown>(
          [t1?.stop_index, t1?.stop_count, t1?.stop_arrival?.scheduled, t1?.stop_arrival?.realtime.state],
          [1, 4, "2026-11-27T18:40:00-06:00", "late"]
        )
        assert.strictEqual(t1?.destination_arrival.scheduled, "2026-11-27T19:00:00-06:00")
        const other = yield* api.service.listVehicles({ query: { route_id: route("R2") } })
        assert.deepStrictEqual(other.vehicles, [])
        const missing = yield* Effect.flip(api.service.listVehicles({ query: { route_id: route("NOPE") } }))
        assert.strictEqual(missing._tag, "RouteNotFound")
      }))

    it.effect("realtime for one service day doesn't leak onto another", () =>
      Effect.gen(function*() {
        const api = yield* client
        const res = yield* api.service.getTrip({ params: { trip_id: trip("T1"), service_date: date("2026-11-30") } })
        assert.isTrue(res.calls.every((c) => c.departure.realtime.state === "scheduled"))
        assert.isFalse(res.canceled)
        // Nor do today's alerts, about the train or its line
        assert.deepStrictEqual([res.alerts, res.line_alerts], [[], []])
        const monday = yield* api.service.departures({
          params: { stop_id: stop("D") },
          query: { service_date: date("2026-11-30") }
        })
        assert.deepStrictEqual(monday.alerts, [])
      }))
  })
})

describe("HTTP", () => {
  const request = async (path: string, headers: Record<string, string> = {}) => {
    const { dispose, handler } = HttpRouter.toWebHandler(
      AppLayer.pipe(Layer.provide(Feeds()), Layer.provide(HttpServer.layerServices)),
      { disableLogger: true }
    )
    try {
      return await handler(new Request(`http://localhost${path}`, { headers }))
    } finally {
      await dispose()
    }
  }

  it("bad query parameters are 400 problems naming the parameter", async () => {
    const res = await request("/v1/stops/A/departures?limit=0")
    assert.strictEqual(res.status, 400)
    assert.strictEqual(res.headers.get("content-type"), "application/problem+json")
    assert.strictEqual(res.headers.get("cache-control"), "no-store")
    const body = (await res.json()) as { errors: Array<{ path: Array<string> }> }
    assert.deepStrictEqual(body.errors[0]?.path, ["query", "limit"])
  })

  it("a date-time that isn't on the calendar is a 400, not rolled over", async () => {
    assert.strictEqual((await request("/v1/stops/A/departures?after=2026-02-30T00:00:00Z")).status, 400)
    assert.strictEqual((await request("/v1/stops/A/departures?after=2026-02-28T00:00:00Z")).status, 200)
  })

  it("a year there's no schedule to look in is a 400, not a crash", async () => {
    for (const query of ["service_date=0000-01-01", "service_date=9999-12-31", "after=9999-12-31T23:00:00Z"]) {
      assert.strictEqual((await request(`/v1/stops/A/departures?${query}`)).status, 400, query)
    }
    assert.strictEqual((await request("/v1/stops/A/departures?service_date=9998-12-31")).status, 200)
    assert.strictEqual((await request("/v1/stops/A/departures?after=9998-12-31T23:59:59-06:00")).status, 200)
  })

  it("unknown stops are 404 problems", async () => {
    const res = await request("/v1/stops/NOPE")
    assert.strictEqual(res.status, 404)
    assert.deepStrictEqual(await res.json(), {
      type: "https://api.chicagorail.app/problems/stop-not-found",
      status: 404,
      title: "Stop not found",
      stop_id: "NOPE"
    })
  })

  it("schedule data is cacheable with an ETag and answers 304 when unchanged", async () => {
    const first = await request("/v1/routes")
    assert.strictEqual(first.status, 200)
    assert.strictEqual(first.headers.get("cache-control"), "public, max-age=3600")
    assert.strictEqual(first.headers.get("access-control-allow-origin"), "*")
    const etag = first.headers.get("etag") ?? ""
    // Of the answer, not only the schedule's version: a deploy can change one without the other
    assert.notStrictEqual(etag, "")
    assert.notStrictEqual((await request("/v1/openapi.json")).headers.get("etag"), etag)
    const second = await request("/v1/routes", { "if-none-match": etag })
    assert.strictEqual(second.status, 304)
  })

  it("serves the OpenAPI document and docs", async () => {
    const spec = await request("/v1/openapi.json")
    assert.strictEqual(spec.status, 200)
    const doc = (await spec.json()) as { info: { title: string }; paths: Record<string, unknown> }
    assert.strictEqual(doc.info.title, "Chicago Rail API")
    assert.isDefined(doc.paths["/v1/stops/{stop_id}/departures"])
    assert.strictEqual((await request("/docs")).status, 200)
  })

  it("cache policy by path", () => {
    assert.deepStrictEqual(cachePolicy("/v1/stops/A/departures"), { _tag: "maxAge", seconds: 15 })
    assert.deepStrictEqual(cachePolicy("/v1/trips/T1/2026-11-27"), { _tag: "maxAge", seconds: 15 })
    assert.deepStrictEqual(cachePolicy("/v1/vehicles"), { _tag: "maxAge", seconds: 10 })
    assert.deepStrictEqual(cachePolicy("/v1/stops/A"), { _tag: "schedule" })
    assert.deepStrictEqual(cachePolicy("/v1/feed"), { _tag: "noStore" })
    assert.deepStrictEqual(cachePolicy("/health"), { _tag: "noStore" })
    assert.deepStrictEqual(cachePolicy("/v1/stops/A/reachable"), { _tag: "maxAge", seconds: 300 })
    assert.deepStrictEqual(cachePolicy("/v1/trips"), { _tag: "maxAge", seconds: 15 })
    assert.deepStrictEqual(cachePolicy("/v1/openapi.json"), { _tag: "schedule" })
    assert.deepStrictEqual(cachePolicy("/v1/nope"), { _tag: "noStore" })
  })

  it("every endpoint says how its answers may be cached", () => {
    const undeclared: Array<string> = []
    HttpApi.reflect(Api, {
      onGroup: () => {},
      onEndpoint: ({ endpoint, mergedAnnotations }) => {
        if (Option.isNone(Context.getOption(mergedAnnotations, Caching))) undeclared.push(endpoint.name)
      }
    })
    assert.deepStrictEqual(undeclared, [])
  })
})
