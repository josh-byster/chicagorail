/**
 * The real Chicago Rail API for end-to-end tests.
 *
 * Same routes, handlers and middleware as production (AppLayer), with three
 * things swapped for test doubles:
 * - the schedule is the synthetic feed in feed.ts
 * - realtime is a scripted scenario (scenarios.ts)
 * - the Clock is shifted so "now" is whatever the test says, and keeps ticking
 *
 * Tests switch scenario and time with GET /__e2e/scenario/:name?now=<epoch ms>.
 */
import { NodeHttpServer, NodeRuntime, NodeServices } from "@effect/platform-node";
import { RealtimeFeed } from "@chicagorail/api/RealtimeFeed";
import { ScheduleFeed } from "@chicagorail/api/ScheduleFeed";
import { Clock, Config, Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { createServer } from "node:http";
import { AppLayer } from "@chicagorail/api/Server";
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
  Layer.provide([Schedule, Realtime, ShiftedClock, NodeServices.layer]),
  Layer.provide(Server),
  Layer.launch,
  NodeRuntime.runMain,
);
