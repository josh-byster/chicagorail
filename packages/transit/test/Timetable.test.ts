import { assert, describe, it } from "@effect/vitest"
import { Result } from "effect"
import { trainNumber } from "../src/Feed.ts"
import type { Trip } from "../src/Feed.ts"
import type { TripId } from "../src/Ids.ts"
import * as R from "../src/Realtime.ts"
import * as T from "../src/Timetable.ts"
import { at, date, feed, stop, trip } from "./support/fixture.ts"

const friday = date("2026-11-27")

const withUpdates = (fetchedAt: R.Snapshot["fetchedAt"], ...updates: ReadonlyArray<R.TripUpdate>): R.Snapshot => ({
  fetchedAt,
  vehicles: new Map(),
  alerts: [],
  tripUpdates: new Map<TripId, ReadonlyArray<R.TripUpdate>>(updates.map((u) => [u.tripId, [u]]))
})
const late = (id: string, seconds: number, startDate = friday): R.TripUpdate => ({
  tripId: trip(id),
  startDate,
  canceled: false,
  delay: seconds,
  stopTimeUpdates: []
})
const noRealtime = R.emptySnapshot(at("2026-11-27", "18:44"))

describe("stopEvents", () => {
  const leavingB = (snapshot: R.Snapshot) =>
    T.stopEvents({ feed, snapshot }, stop("B"), "departure", {
      window: { from: at("2026-11-27", "18:45"), to: at("2026-11-27", "23:00") },
      limit: 5
    }).map((e) => `${e.trip.id} ${e.serviceDate} ${e.time.prediction.state}`)

  it("keeps a late train scheduled before the window that hasn't left yet", () => {
    // T1 is scheduled out of B at 18:41; ten minutes late it leaves at 18:51
    assert.deepStrictEqual(leavingB(withUpdates(at("2026-11-27", "18:44"), late("T1", 600))), ["T1 2026-11-27 late"])
  })

  it("leaves out a train that has already gone, on time or by its prediction", () => {
    assert.deepStrictEqual(leavingB(noRealtime), [])
    assert.deepStrictEqual(leavingB(withUpdates(at("2026-11-27", "18:44"), late("T1", 120))), [])
  })
})

describe("serviceDay", () => {
  const day = (d: string, now: R.Snapshot["fetchedAt"]) =>
    T.stopEvents({ feed, snapshot: noRealtime }, stop("B"), "departure", {
      ...T.serviceDay(feed, date(d), now),
      limit: Number.POSITIVE_INFINITY
    }).map((e) => `${e.trip.id} ${e.serviceDate}`)

  it("is what's still to come today, through tonight's last train and no further", () => {
    assert.deepStrictEqual(day("2026-11-27", at("2026-11-27", "18:40")), ["T1 2026-11-27", "T2 2026-11-27"])
  })

  it("is all of another day, from the night before's trains on", () => {
    const now = at("2026-11-26", "12:00")
    assert.deepStrictEqual(day("2026-11-28", now), ["T2 2026-11-27", "T4 2026-11-28"])
    assert.strictEqual(day("2026-11-27", now).at(-1), "T2 2026-11-27")
  })
})

describe("directTrips", () => {
  const trips = (snapshot: R.Snapshot, from: string, limit = 5) =>
    T.directTrips({ feed, snapshot }, stop("A"), stop("D"), {
      window: { from: at("2026-11-27", from), to: at("2026-11-28", "02:00") },
      limit
    })

  it("orders by expected departure, and applies the limit after that", () => {
    const snapshot = withUpdates(at("2026-11-27", "18:00"), late("T1", 6 * 3600))
    // T1, due 18:30, now leaves at 00:30: after T2 at 23:50
    assert.deepStrictEqual(trips(snapshot, "18:00").map((t) => t.trip.id as string), ["T2", "T1"])
    assert.deepStrictEqual(trips(snapshot, "18:00", 1).map((t) => t.trip.id as string), ["T2"])
  })

  it("says when the train is skipping the destination", () => {
    const [first] = trips(
      withUpdates(at("2026-11-27", "18:00"), {
        ...late("T1", 0),
        stopTimeUpdates: [{ stopSequence: 4, relationship: "skipped" }]
      }),
      "18:00"
    )
    assert.strictEqual(first?.departure.time.prediction.state, "on_time")
    assert.strictEqual(first?.arrival.time.prediction.state, "skipped")
  })
})

describe("currentTrainRun", () => {
  // T2 runs 23:50 to 00:40 every weekday, so early Wednesday both Tuesday's and Wednesday's exist
  const tuesday = date("2026-11-24")
  const run = (id: string, day: string, time: string, snapshot: R.Snapshot = noRealtime) =>
    Result.match(T.currentTrainRun({ feed, snapshot }, trip(id), at(day, time)), {
      onFailure: (e) => e._tag as string,
      onSuccess: (r) => r.serviceDate as string
    })

  it("just after midnight, is last night's train while it's still out, though tonight's runs too", () => {
    assert.strictEqual(run("T2", "2026-11-25", "00:30"), "2026-11-24")
    assert.strictEqual(run("T2", "2026-11-25", "00:45"), "2026-11-25")
  })

  it("stays with last night's train while it runs late", () => {
    const snapshot = withUpdates(at("2026-11-25", "00:45"), late("T2", 1200, tuesday))
    assert.strictEqual(run("T2", "2026-11-25", "00:45", snapshot), "2026-11-24")
  })

  it("is today's run during the day, and yesterday's when there's none today", () => {
    assert.strictEqual(run("T1", "2026-11-25", "00:30"), "2026-11-25")
    assert.strictEqual(run("T2", "2026-11-28", "09:00"), "2026-11-27")
  })

  it("fails for a trip that isn't running or doesn't exist", () => {
    assert.strictEqual(run("T6", "2026-11-25", "12:00"), "TripNotRunning")
    assert.strictEqual(run("NOPE", "2026-11-25", "12:00"), "TripNotFound")
  })
})

describe("trainNumber", () => {
  const numbered = (id: string, shortName?: string) => trainNumber({ id, shortName } as unknown as Trip)

  it("comes from Metra's trip id when the feed has no short name", () => {
    assert.strictEqual(numbered("BNSF_BN1285_V3_A"), "1285")
    assert.strictEqual(numbered("MD-N_MN2101_V1_A"), "2101")
    assert.isUndefined(numbered("T1"))
  })

  it("is the feed's short name when there is one", () => {
    assert.strictEqual(numbered("BNSF_BN1285_V3_A", "99"), "99")
  })
})
