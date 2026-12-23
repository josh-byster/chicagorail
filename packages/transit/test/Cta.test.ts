import { assert, describe, it } from "@effect/vitest"
import { Result } from "effect"
import { Cta, Feed, Gtfs, RouteId, Timetable } from "../src/index.ts"
import { ctaFiles } from "./support/ctaFixture.ts"
import { at, date, stop, trip } from "./support/fixture.ts"

const DAY = "2026-11-27"
/** Another Red Line train to 95th, ten minutes behind 9002, and one after midnight */
const files: Gtfs.GtfsFiles = {
  ...ctaFiles,
  "trips.txt": `${ctaFiles["trips.txt"]}\nRed,1,9004,0\nRed,1,9005,0`,
  "stop_times.txt": [
    ctaFiles["stop_times.txt"],
    "9004,17:10:00,17:10:00,30173,1,95th/Dan Ryan,0",
    "9004,17:25:00,17:25:00,30256,2,95th/Dan Ryan,0",
    "9004,18:05:00,18:05:00,30088,3,95th/Dan Ryan,0",
    "9005,24:20:00,24:20:00,30173,1,95th/Dan Ryan,0",
    "9005,24:35:00,24:35:00,30256,2,95th/Dan Ryan,0",
    "9005,25:15:00,25:15:00,30088,3,95th/Dan Ryan,0"
  ].join("\n")
}
const feed = Result.getOrThrow(Feed.build("cta", Cta.byStation(Result.getOrThrow(Gtfs.decodeTables(files)))))

const red = (run: string, clock: string, more: Partial<Cta.LiveTrain> = {}): Cta.LiveTrain => ({
  run,
  routeId: RouteId.make("Red"),
  stationId: stop("41320"),
  platformId: stop("30256"),
  destination: "95th/Dan Ryan",
  arrivesAt: at(DAY, clock),
  approaching: false,
  latitude: 41.95,
  longitude: -87.65,
  bearing: 178,
  measuredAt: at(DAY, "17:10"),
  ...more
})
const brown = (platform: string, clock: string, destination: string) =>
  red("401", clock, { routeId: RouteId.make("Brn"), platformId: stop(platform), destination })

const NOW = at(DAY, "17:12")
const read = (matches: ReadonlyArray<Cta.Match>) =>
  matches.map((m) => [m.train.run, m.trip.id, m.serviceDate, m.index]).sort()

describe("matching trains to trips", () => {
  it("takes the trip due at that platform about then", () => {
    assert.deepStrictEqual(read(Cta.matchTrains(feed, [red("801", "17:17"), red("802", "17:26")], NOW)), [
      ["801", trip("9002"), date(DAY), 1],
      ["802", trip("9004"), date(DAY), 1]
    ])
  })

  it("never puts two trains on one trip", () => {
    assert.deepStrictEqual(read(Cta.matchTrains(feed, [red("801", "17:24"), red("802", "17:25")], NOW)), [
      ["801", trip("9002"), date(DAY), 1],
      ["802", trip("9004"), date(DAY), 1]
    ])
  })

  it("knows which way a train is going round a trip that calls twice at a station", () => {
    assert.deepStrictEqual(read(Cta.matchTrains(feed, [brown("30255", "17:11", "Loop")], NOW)), [["401", trip("9001"), date(DAY), 1]])
    assert.deepStrictEqual(read(Cta.matchTrains(feed, [brown("30256", "17:41", "Kimball")], NOW)), [["401", trip("9001"), date(DAY), 3]])
  })

  it("matches the last call, and not the first", () => {
    const howard = { stationId: stop("40900"), destination: "Howard" }
    assert.deepStrictEqual(read(Cta.matchTrains(feed, [red("801", "17:46", { ...howard, platformId: stop("30174") })], NOW)), [
      ["801", trip("9003"), date(DAY), 2]
    ])
    assert.deepStrictEqual(Cta.matchTrains(feed, [red("801", "17:01", { ...howard, platformId: stop("30173") })], NOW), [])
  })

  it("keeps a train on its trip as it falls behind", () => {
    const before = Cta.matchTrains(feed, [red("801", "17:16")], NOW)
    assert.deepStrictEqual(read(Cta.matchTrains(feed, [red("801", "17:24")], NOW)), [["801", trip("9004"), date(DAY), 1]])
    assert.deepStrictEqual(read(Cta.matchTrains(feed, [red("801", "17:24")], NOW, before)), [["801", trip("9002"), date(DAY), 1]])
  })

  it("leaves out a train no trip fits", () => {
    assert.deepStrictEqual(Cta.matchTrains(feed, [red("801", "19:00")], NOW), [])
    assert.deepStrictEqual(Cta.matchTrains(feed, [red("801", "17:15", { platformId: stop("30255") })], NOW), [])
  })

  it("finds last night's trip after midnight", () => {
    const at1236 = at("2026-11-28", "00:36")
    assert.deepStrictEqual(read(Cta.matchTrains(feed, [red("801", "00:36", { arrivesAt: at1236 })], at("2026-11-28", "00:30"))), [
      ["801", trip("9005"), date(DAY), 1]
    ])
  })
})

describe("the L's snapshot", () => {
  const board = (snapshot: ReturnType<typeof Cta.snapshotOf>, station: string, clock: string) =>
    Timetable.stopEvents({ feed, snapshot, now: at(DAY, clock) }, stop(station), "arrival", {
      window: { from: at(DAY, clock), to: at(DAY, "18:10") },
      routeId: RouteId.make("Red"),
      limit: 20
    }).map((e) => [e.trip.id, e.time.prediction.state, Timetable.expected(e.time)])

  it("carries a train's delay on to the rest of its trip", () => {
    const snapshot = Cta.snapshotOf(Cta.matchTrains(feed, [red("801", "17:18")], NOW), NOW, NOW)
    assert.deepStrictEqual(board(snapshot, "40450", "17:12"), [
      [trip("9002"), "late", at(DAY, "17:58")],
      [trip("9004"), "scheduled", at(DAY, "18:05")]
    ])
    const [running] = Timetable.runningTrains({ feed, snapshot, now: NOW })
    assert.strictEqual(running?.next?.index, 1)
    assert.strictEqual(running?.next?.time.prediction.state, "late")
  })

  it("leaves out a trip that should be well under way with no train making it, where trains are tracked", () => {
    const list = (snapshot: ReturnType<typeof Cta.snapshotOf>, clock: string) => {
      const now = at(DAY, clock)
      return Timetable.stopEvents({ feed, now, snapshot, notRunning: Cta.unseen(feed, snapshot, now) }, stop("41320"), "departure", {
        window: { from: now, to: at("2026-11-28", "02:00") },
        limit: 20
      }).map((e) => e.trip.id)
    }
    // 9004's train is out there; 9002 left at 5:00 and 9003 at 4:50, or should have
    const snapshot = Cta.snapshotOf(Cta.matchTrains(feed, [red("802", "17:26")], NOW), NOW, NOW)
    assert.deepStrictEqual(list(snapshot, "17:09"), ["9001", "9002", "9004", "9001", "9005"].map(trip))
    // The Brown Line has no trains reporting, so its trip stays
    assert.deepStrictEqual(list(snapshot, "17:12"), ["9004", "9001", "9005"].map(trip))
    assert.deepStrictEqual(list(Cta.snapshotOf([], NOW, NOW), "17:12"), ["9002", "9004", "9003", "9001", "9005"].map(trip))
  })

  it("keeps the times of a train CTA has lost, and doesn't put it on the map", () => {
    const lost = red("801", "17:18", { latitude: 0, longitude: 0 })
    const snapshot = Cta.snapshotOf(Cta.matchTrains(feed, [lost], NOW), NOW, NOW)
    assert.strictEqual(snapshot.vehicles.size, 0)
    assert.deepStrictEqual(board(snapshot, "40450", "17:12")[0], [trip("9002"), "late", at(DAY, "17:58")])
    const [lostMatch] = Cta.matchTrains(feed, [lost], NOW)
    // Well under way, and still a train that's running
    assert.isFalse(Cta.unseen(feed, snapshot, at(DAY, "17:30"))(lostMatch!.trip, lostMatch!.serviceDate))
  })

  it("keeps a held train on the board after its predicted time has passed", () => {
    const later = at(DAY, "17:19")
    const snapshot = Cta.snapshotOf(Cta.matchTrains(feed, [red("801", "17:16")], NOW), later, later)
    assert.deepStrictEqual(board(snapshot, "41320", "17:19")[0], [trip("9002"), "late", at(DAY, "17:19") + 30_000])
  })
})
