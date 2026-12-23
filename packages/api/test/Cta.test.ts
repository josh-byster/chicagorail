import { NodeServices } from "@effect/platform-node"
import { assert, describe, it, layer } from "@effect/vitest"
import { Realtime, RouteId } from "@chicagorail/transit"
import { ConfigProvider, Effect, Layer, Option, Result, Schema } from "effect"
import { HttpClient, HttpClientResponse, HttpServer } from "effect/http"
import { HttpApiMiddleware, HttpApiTest } from "effect/http-api"
import { TestClock } from "effect/testing"
import { Api } from "../src/Api.ts"
import { AlertsBody, buildFeed, CtaFeed, railAlerts } from "../src/CtaFeed.ts"
import { HandlersLayer } from "../src/Handlers.ts"
import { RealtimeFeed } from "../src/RealtimeFeed.ts"
import { ScheduleFeed } from "../src/ScheduleFeed.ts"
import { ctaFiles } from "../../transit/test/support/ctaFixture.ts"
import { at, date, feed, stop, trip } from "../../transit/test/support/fixture.ts"

const cta = Result.getOrThrow(buildFeed(ctaFiles))
const FRIDAY_5PM = at("2026-11-27", "17:00")
const BELMONT = stop("41320")
const cdata = (text: string) => ({ "#cdata-section": text })

const alertsBody = (alert: unknown) =>
  Schema.decodeUnknownSync(AlertsBody)({ CTAAlerts: { ErrorCode: "0", ErrorMessage: null, Alert: alert } })

const ctaAlert = (id: string, services: unknown, more: object = {}) => ({
  AlertId: id,
  Headline: `Alert ${id}`,
  ShortDescription: cdata("What happened."),
  EventStart: "2026-11-27T09:00:00",
  EventEnd: null,
  AlertURL: cdata(`http://www.transitchicago.com/alert?AlertId=${id}`),
  ImpactedService: { Service: services },
  ...more
})
const RED = { ServiceType: "R", ServiceId: "Red" }

const snapshot: Realtime.Snapshot = {
  ...Realtime.emptySnapshot(FRIDAY_5PM),
  alerts: railAlerts(cta, alertsBody([
    ctaAlert("1", RED),
    ctaAlert("2", [{ ServiceType: "T", ServiceId: "40900" }, RED])
  ]))
}

const services = (l: Layer.Layer<CtaFeed>) =>
  Layer.mergeAll(HandlersLayer, HttpServer.layerServices).pipe(
    Layer.provideMerge(HttpApiMiddleware.layerProblemDetails({ includeDetails: true })),
    Layer.provide(Layer.mergeAll(ScheduleFeed.layerStatic(feed), RealtimeFeed.layerStatic(Option.none()), l))
  )
const client = HttpApiTest.groups(Api, ["schedule", "service", "system"])

layer(services(CtaFeed.layerStatic(Option.some(cta), Option.some(snapshot))))("the L", (it) => {
  it.effect("a station's board has both platforms' trains, each with where it goes from there", () =>
    Effect.gen(function*() {
      yield* TestClock.setTime(FRIDAY_5PM)
      const api = yield* client
      const res = yield* api.service.departures({ params: { stop_id: BELMONT }, query: { service_date: date("2026-11-27") } })
      assert.deepStrictEqual(res.events.map((e) => [e.route.name, e.trip.headsign, e.scheduled.slice(11, 16)]), [
        ["Brown Line", "Loop", "17:10"],
        ["Red Line", "95th/Dan Ryan", "17:15"],
        ["Red Line", "Howard", "17:30"],
        ["Brown Line", "Kimball", "17:40"]
      ])
      assert.deepStrictEqual(res.events[0]?.trip.direction, null)
      assert.deepStrictEqual(res.events[0]?.trip.short_name, null)
      // Its alerts are in, but nothing says how trains are running
      assert.deepStrictEqual(res.realtime, { configured: false, available: false, fetched_at: null })
      assert.deepStrictEqual(res.alerts.map((a) => a.id), ["cta-1"])
    }))

  it.effect("rides both ways on a trip that goes out and back", () =>
    Effect.gen(function*() {
      yield* TestClock.setTime(FRIDAY_5PM)
      const api = yield* client
      const ride = (origin: string, destination: string) =>
        Effect.map(
          api.service.directTrips({ query: { origin: stop(origin), destination: stop(destination) } }),
          (r) => r.trips.map((t) => [t.departure.scheduled.slice(11, 16), t.arrival.scheduled.slice(11, 16), t.trip.headsign])
        )
      assert.deepStrictEqual(yield* ride("41320", "40730"), [["17:10", "17:25", "Loop"]])
      assert.deepStrictEqual(yield* ride("40730", "41320"), [["17:25", "17:40", "Kimball"]])
    }))

  it.effect("lists are Metra's unless asked for CTA's", () =>
    Effect.gen(function*() {
      const api = yield* client
      const names = (r: { readonly stops: ReadonlyArray<{ readonly name: string }> }) => r.stops.map((s) => s.name)
      assert.deepStrictEqual(names(yield* api.schedule.listStops({ query: {} })), feed.stops.map((s) => s.name))
      assert.include(names(yield* api.schedule.listStops({ query: { agency: "cta" } })), "Howard")
      assert.deepStrictEqual((yield* api.schedule.listRoutes({ query: {} })).routes.map((r) => r.route_id), ["R1", "R2"].map((id) => RouteId.make(id)))
      assert.deepStrictEqual((yield* api.schedule.listRoutes({ query: { agency: "cta" } })).routes.length, 2)
      assert.deepStrictEqual((yield* api.service.listAlerts({ query: {} })).alerts, [])
      const alerts = yield* api.service.listAlerts({ query: { agency: "cta" } })
      assert.deepStrictEqual(alerts.alerts.map((a) => a.routes.map((r) => r.name)), [["Red Line"], ["Red Line"]])
      assert.isTrue(alerts.realtime.available)
    }))

  it.effect("says no train runs between the two railroads", () =>
    Effect.gen(function*() {
      const api = yield* client
      const across = yield* Effect.flip(api.service.directTrips({ query: { origin: stop("A"), destination: BELMONT } }))
      assert.strictEqual(across._tag, "InvalidRequest")
      const nowhere = yield* Effect.flip(api.service.directTrips({ query: { origin: BELMONT, destination: stop("NOPE") } }))
      assert.strictEqual(nowhere._tag, "StopNotFound")
    }))

  it.effect("follows one train there and back", () =>
    Effect.gen(function*() {
      yield* TestClock.setTime(FRIDAY_5PM)
      const api = yield* client
      const run = yield* api.service.getTrip({ params: { trip_id: trip("9001"), service_date: date("2026-11-27") } })
      assert.deepStrictEqual(run.calls.map((c) => c.stop.name), [
        "Kimball",
        "Belmont (Red/Brown/Purple)",
        "Washington/Wells",
        "Belmont (Red/Brown/Purple)",
        "Kimball"
      ])
    }))
})

layer(services(CtaFeed.layerStatic()))("without the L", (it) => {
  it.effect("Metra carries on, and the L's lists are empty", () =>
    Effect.gen(function*() {
      const api = yield* client
      assert.strictEqual((yield* api.schedule.listStops({ query: {} })).stops.length, feed.stops.length)
      assert.deepStrictEqual((yield* api.schedule.listStops({ query: { agency: "cta" } })).stops, [])
      assert.deepStrictEqual((yield* api.service.listAlerts({ query: { agency: "cta" } })).alerts, [])
      assert.strictEqual((yield* Effect.flip(api.schedule.getStop({ params: { stop_id: BELMONT } })))._tag, "StopNotFound")
    }))
})

describe("CTA's alerts", () => {
  const BUS = { ServiceType: "B", ServiceId: "22" }
  const ids = (alert: unknown) => railAlerts(cta, alertsBody(alert)).map((a) => a.id)

  it("keeps what's about the L or the whole system, however CTA wraps a list of one", () => {
    assert.deepStrictEqual(ids([ctaAlert("1", BUS), ctaAlert("2", [BUS, RED]), ctaAlert("3", { ServiceType: "X", ServiceId: null })]), [
      "cta-2",
      "cta-3"
    ])
    assert.deepStrictEqual(ids(ctaAlert("4", RED)), ["cta-4"])
    assert.deepStrictEqual(ids(null), [])
  })

  it("reads times off Chicago's clocks, and lasts through an end given as a date", () => {
    const [alert] = railAlerts(cta, alertsBody(ctaAlert("1", RED, { EventEnd: "2026-11-28" })))
    assert.deepStrictEqual(alert?.activePeriods, [{ from: at("2026-11-27", "09:00"), to: at("2026-11-29", "00:00") }])
    assert.strictEqual(alert?.url, "https://www.transitchicago.com/alert?AlertId=1")
  })
})

describe("loading", () => {
  const load = (dir: string) =>
    Effect.gen(function*() {
      const l = yield* CtaFeed
      return l.feed
    }).pipe(
      Effect.provide(CtaFeed.layer.pipe(
        Layer.provide([
          NodeServices.layer,
          Layer.succeed(HttpClient.HttpClient, HttpClient.make((request) =>
            Effect.succeed(HttpClientResponse.fromWeb(request, new Response("down", { status: 503 }))))),
          ConfigProvider.layer(ConfigProvider.fromUnknown({ CTA_SCHEDULE_DIR: dir }))
        ])
      ))
    )

  it.effect("reads the bundled schedule, every station of it", () =>
    Effect.gen(function*() {
      const l = Option.getOrThrow(yield* load("../../schedule-cta"))
      assert.strictEqual(l.routes.length, 8)
      assert.isAbove(l.stops.length, 140)
      assert.isTrue(l.stops.every((s) => l.visitsByStop.has(s.id)))
    }), 20_000)

  it.effect("starts without the L when there's no schedule", () =>
    Effect.gen(function*() {
      assert.isTrue(Option.isNone(yield* load("no-such-place")))
    }))
})
