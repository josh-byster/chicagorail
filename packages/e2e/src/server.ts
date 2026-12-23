/**
 * The real Chicago Rail API for end-to-end tests.
 *
 * Same routes, handlers and middleware as production (AppLayer), with three
 * things swapped for test doubles:
 * - the schedule is the synthetic feed in feed.ts
 * - realtime is a scripted scenario (scenarios.ts); the L's trains report only in the "l" one
 * - the Clock is shifted so "now" is whatever the test says, and keeps ticking
 *
 * Tests switch scenario and time with GET /__e2e/scenario/:name?now=<epoch ms>.
 */
import { NodeHttpServer, NodeRuntime, NodeServices } from "@effect/platform-node";
import { buildFeed, CtaFeed } from "@chicagorail/api/CtaFeed";
import { RealtimeFeed } from "@chicagorail/api/RealtimeFeed";
import { ScheduleFeed } from "@chicagorail/api/ScheduleFeed";
import { Cta as L, Realtime as Rt, RouteId, StopId, Time } from "@chicagorail/transit";
import { Clock, Config, Effect, Layer, Option } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { createServer } from "node:http";
import { AppLayer } from "@chicagorail/api/Server";
import { ctaFiles } from "../../transit/test/support/ctaFixture.ts";
import { loadFeed } from "./feed.ts";
import { FRIDAY_5PM, isScenario, type Scenario, snapshotFor } from "./scenarios.ts";

/** What the tests control: the scenario and the moment "now" started from */
const state: { scenario: Scenario; base: number; setAt: number } = {
  scenario: "live",
  base: FRIDAY_5PM,
  setAt: Date.now(),
};
const now = () => state.base + (Date.now() - state.setAt);

/** Real time, shifted to start from the test's chosen moment */
const ShiftedClock = Layer.succeed(Clock.Clock, {
  currentTimeMillisUnsafe: now,
  currentTimeMillis: Effect.sync(now),
  currentTimeNanosUnsafe: () => BigInt(now()) * 1_000_000n,
  currentTimeNanos: Effect.sync(() => BigInt(now()) * 1_000_000n),
  monotonicTimeNanosUnsafe: () => process.hrtime.bigint(),
  monotonicTimeNanos: Effect.sync(() => process.hrtime.bigint()),
  sleep: (duration) => Effect.sleep(duration),
});

const Schedule = Layer.unwrap(Effect.map(loadFeed, (feed) => ScheduleFeed.layerStatic(feed, now())));

const Realtime = Layer.succeed(
  RealtimeFeed,
  RealtimeFeed.of({ configured: true, snapshot: Effect.sync(() => snapshotFor(state.scenario, now())) }),
);

/** In the "l" scenario, the Brown Line's 5:00 from Kimball, due at Belmont on its way to the Loop 12 minutes after 5:00 PM */
const brownLineTrain = (now: number): L.LiveTrain => ({
  run: "401",
  routeId: RouteId.make("Brn"),
  stationId: StopId.make("41320"),
  platformId: StopId.make("30255"),
  destination: "Loop",
  arrivesAt: Time.instantFromMillis(FRIDAY_5PM + 12 * 60_000),
  approaching: false,
  latitude: 41.9475,
  longitude: -87.6636,
  bearing: 90,
  measuredAt: Time.instantFromMillis(now),
});

/** A few of the L's trains, and one thing CTA says about the Red Line */
const Cta = Layer.effect(
  CtaFeed,
  Effect.map(Effect.fromResult(buildFeed(ctaFiles)), (feed) =>
    CtaFeed.of({
      feed: Option.some(feed),
      trains: {
        configured: true,
        snapshot: Effect.sync(() => {
          if (state.scenario !== "l") return Option.none();
          const at = Time.instantFromMillis(now());
          return Option.some(L.snapshotOf(L.matchTrains(feed, [brownLineTrain(at)], at), at, at));
        }),
      },
      alerts: Effect.sync(() =>
        Option.some({
          ...Rt.emptySnapshot(Time.instantFromMillis(now())),
          alerts: [
            {
              id: "cta-1",
              title: "Elevator at Argyle Temporarily Out-of-Service",
              text: "The elevator at Argyle is out of service.",
              activePeriods: [],
              routeIds: [RouteId.make("Red")],
              stopIds: [],
              tripIds: [],
            },
          ],
        }),
      ),
    }),
  ),
);

const Control = HttpRouter.add("GET", "/__e2e/scenario/:name", (request) =>
  Effect.gen(function* () {
    const { name } = yield* HttpRouter.params;
    if (!isScenario(name)) return HttpServerResponse.text(`Unknown scenario ${name}`, { status: 400 });
    const at = Number(new URL(request.url, "http://e2e").searchParams.get("now") ?? FRIDAY_5PM);
    state.scenario = name;
    state.base = Number.isFinite(at) ? at : FRIDAY_5PM;
    state.setAt = Date.now();
    return yield* HttpServerResponse.json({ scenario: state.scenario, now: new Date(now()).toISOString() });
  }),
);

const Server = Layer.unwrap(
  Effect.map(Config.Port("PORT").pipe(Config.withDefault(3190)), (port) =>
    NodeHttpServer.layer(createServer, { port, host: "127.0.0.1" }),
  ),
);

HttpRouter.serve(Layer.mergeAll(AppLayer, Control)).pipe(
  Layer.provide([Schedule, Realtime, Cta, ShiftedClock, NodeServices.layer]),
  Layer.provide(Server),
  Layer.launch,
  NodeRuntime.runMain,
);
