import { assert, describe, it } from "@effect/vitest"
import { Result } from "effect"
import { trainNumber } from "../src/Feed.ts"
import type { Trip } from "../src/Feed.ts"
import type { TripId } from "../src/Ids.ts"
import * as R from "../src/Realtime.ts"
import * as T from "../src/Timetable.ts"
import { at, date, feed, route, stop, trip } from "./support/fixture.ts"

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
    T.stopEvents({ feed, snapshot, now: snapshot.fetchedAt }, stop("B"), "departure", {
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

  it("includes a train running early into the window, though it's scheduled after it", () => {
    const early = withUpdates(at("2026-11-27", "18:39"), late("T1", -120))
    const events = T.stopEvents({ feed, snapshot: early, now: early.fetchedAt }, stop("B"), "departure", {
      window: { from: at("2026-11-27", "18:00"), to: at("2026-11-27", "18:40") },
      limit: 5
    })
    assert.deepStrictEqual(events.map((e) => e.trip.id as string), ["T1"])
  })
})

describe("serviceDay", () => {
  const day = (d: string, now: R.Snapshot["fetchedAt"]) =>
    T.stopEvents({ feed, snapshot: noRealtime, now }, stop("B"), "departure", {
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
    T.directTrips({ feed, snapshot, now: snapshot.fetchedAt }, stop("A"), stop("D"), {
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
    Result.match(T.currentTrainRun({ feed, snapshot, now: at(day, time) }, trip(id)), {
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

describe("trainRun", () => {
  // T1: A 18:30, B 18:40 (leaves 18:41), C 18:50, D 19:00
  const runAt = (time: string, snapshot: R.Snapshot = noRealtime) =>
    Result.getOrThrow(T.trainRun({ feed, snapshot, now: at("2026-11-27", time) }, trip("T1"), friday))
  const progress = (time: string, snapshot?: R.Snapshot) => runAt(time, snapshot).progress

  it("times each stop as riders mean it: leaving the first, reaching the rest", () => {
    const { calls } = runAt("18:00")
    assert.deepStrictEqual(calls.map((c) => c.time.scheduled), [
      at("2026-11-27", "18:30"),
      at("2026-11-27", "18:40"),
      at("2026-11-27", "18:50"),
      at("2026-11-27", "19:00")
    ])
  })

  it("goes by the clock when the train doesn't say where it is", () => {
    assert.deepStrictEqual(progress("18:20"), { state: "not_started" })
    assert.deepStrictEqual(progress("18:35"), { state: "running", stopIndex: 1, source: "schedule" })
    assert.deepStrictEqual(progress("19:10"), { state: "finished" })
  })

  it("is still running past its scheduled arrival while it is late", () => {
    const snapshot = withUpdates(at("2026-11-27", "19:05"), late("T1", 1200))
    assert.deepStrictEqual(progress("19:12", snapshot), { state: "running", stopIndex: 3, source: "schedule" })
  })

  it("is never heading for a stop it skips, nor anywhere when canceled", () => {
    const skipping = withUpdates(at("2026-11-27", "18:35"), {
      ...late("T1", 0),
      stopTimeUpdates: [{ stopSequence: 2, relationship: "skipped" }]
    })
    assert.deepStrictEqual(progress("18:35", skipping), { state: "running", stopIndex: 2, source: "schedule" })
    const canceled = withUpdates(at("2026-11-27", "18:35"), { ...late("T1", 0), canceled: true })
    assert.deepStrictEqual(progress("18:35", canceled), { state: "canceled" })
  })

  it("is where it says it is, over the clock", () => {
    const fetchedAt = at("2026-11-27", "18:52")
    const snapshot: R.Snapshot = {
      ...noRealtime,
      fetchedAt,
      vehicles: new Map([[trip("T1"), [{
        tripId: trip("T1"),
        startDate: friday,
        latitude: 41.78,
        longitude: -88.15,
        currentStopSequence: 2,
        timestamp: fetchedAt
      }]]])
    }
    assert.deepStrictEqual(progress("18:52", snapshot), { state: "running", stopIndex: 1, source: "reported" })
  })
})

describe("the stop a train is at or coming to", () => {
  // T1 is due at Naperville (B) at 18:40, and leaves at 18:41. Metra has stopped predicting it there; it
  // says Western Ave (C) is four minutes late.
  const clock = (time: string) => at("2026-11-27", time)
  const standing = { latitude: 41.78, longitude: -88.15 }
  const approaching = { latitude: 41.7795, longitude: -88.154 }
  const left = { latitude: 41.785, longitude: -88.12 }
  const lateAtC: R.StopTimeUpdate = { stopSequence: 3, arrival: { delay: 240 }, relationship: "scheduled" }
  const plus = (time: R.Snapshot["fetchedAt"], seconds: number) => (time + seconds * 1000) as typeof time

  const timetable = (
    { now, seenAt = now, updates = [lateAtC], where = standing }: {
      readonly now: R.Snapshot["fetchedAt"]
      readonly seenAt?: R.Snapshot["fetchedAt"]
      readonly where?: typeof standing
      readonly updates?: ReadonlyArray<R.StopTimeUpdate>
    }
  ): T.Timetable => ({
    feed,
    now,
    snapshot: {
      ...withUpdates(seenAt, { tripId: trip("T1"), startDate: friday, canceled: false, stopTimeUpdates: updates }),
      vehicles: new Map([[trip("T1"), [{ tripId: trip("T1"), startDate: friday, ...where, timestamp: seenAt }]]])
    }
  })
  const run = (t: T.Timetable) => Result.getOrThrow(T.trainRun(t, trip("T1"), friday))
  const fromNow = (t: T.Timetable) => ({ window: { from: t.now, to: clock("23:00") }, limit: 5 })
  const board = (t: T.Timetable) => T.stopEvents(t, stop("B"), "departure", fromNow(t)).find((e) => e.trip.id === trip("T1"))
  const planned = (t: T.Timetable) => T.directTrips(t, stop("B"), stop("D"), fromNow(t)).find((e) => e.trip.id === trip("T1"))
  const onTheMap = (t: T.Timetable) => T.runningTrains(t)[0]?.next

  it("is as late as the next one Metra gives a time for", () => {
    const [origin, here, next] = run(timetable({ now: clock("18:42") })).calls.map((c) => c.time.prediction)
    assert.deepStrictEqual(here, { state: "late", delaySeconds: 240, predictedAt: clock("18:44") })
    assert.strictEqual(next?.state, "late")
    // Stops it has left are left alone
    assert.deepStrictEqual(origin, { state: "scheduled" })
  })

  it("keeps the train on the board and the trip list as it comes in and while it stands there", () => {
    // By now both 18:41 and four minutes after it have passed
    const now = clock("18:46")
    for (const where of [approaching, standing]) {
      const t = timetable({ now, where, seenAt: plus(now, -60) })
      const due = plus(now, 30)
      assert.strictEqual(T.expected(board(t)!.time), due)
      assert.strictEqual(T.expected(planned(t)!.departure.time), due)
      assert.strictEqual(T.expected(onTheMap(t)!.time), due)
      assert.strictEqual(T.expected(run(t).calls[1]!.time), due)
      assert.strictEqual(T.expected(run(t).calls[1]!.departure), due)
    }
  })

  it("does so when Metra's own time for the stop has passed too", () => {
    const now = clock("18:46")
    const updates: ReadonlyArray<R.StopTimeUpdate> = [
      { stopSequence: 2, arrival: { delay: 180 }, relationship: "scheduled" },
      lateAtC
    ]
    assert.isDefined(board(timetable({ now, updates })))
  })

  it("lets it go once it's seen past the stop, or hasn't been seen for two minutes", () => {
    const now = clock("18:46")
    const gone = timetable({ now, where: left })
    assert.strictEqual(onTheMap(gone)?.index, 2)
    assert.isUndefined(board(gone))
    assert.isUndefined(planned(gone))
    const seen = (secondsAgo: number) => timetable({ now, seenAt: plus(now, -secondsAgo) })
    assert.isDefined(board(seen(120)))
    assert.isUndefined(board(seen(121)))
    assert.isUndefined(planned(seen(121)))
    // On its own page it's no earlier than it was seen there, though Metra has it making up the time
    const onTimeAtC: R.StopTimeUpdate = { stopSequence: 3, arrival: { delay: 0 }, relationship: "scheduled" }
    const lastSeen = plus(now, -180)
    assert.strictEqual(T.expected(run(timetable({ now, seenAt: lastSeen, updates: [onTimeAtC] })).calls[1]!.time), lastSeen)
  })

  it("isn't put on another day's board", () => {
    const t = timetable({ now: clock("18:46") })
    const saturday = { window: { from: at("2026-11-28", "00:10"), to: at("2026-11-28", "12:00") }, limit: 5 }
    assert.isFalse(T.stopEvents(t, stop("B"), "departure", saturday).some((e) => e.trip.id === trip("T1")))
  })

  it("has no live time when Metra says it has none, or gives none further on", () => {
    const here = (updates: ReadonlyArray<R.StopTimeUpdate>) =>
      run(timetable({ now: clock("18:44"), updates })).calls[1]?.time.prediction
    assert.deepStrictEqual(here([{ stopSequence: 2, relationship: "no_data" }, lateAtC]), { state: "scheduled" })
    assert.deepStrictEqual(here([]), { state: "scheduled" })
  })
})

describe("lineAlerts", () => {
  const lineAlert: R.Alert = {
    id: "line", title: "R1 works", text: "", activePeriods: [], routeIds: [route("R1")], stopIds: [], tripIds: []
  }
  const snapshot = { ...noRealtime, fetchedAt: at("2026-11-27", "18:00"), alerts: [lineAlert] }
  const ids = (when: T.When) => T.lineAlerts({ feed, snapshot, now: snapshot.fetchedAt }, [stop("A"), stop("D")], when).map((a) => a.id)

  it("are for today's trains: a window starting today, or today's whole service day", () => {
    assert.deepStrictEqual(ids({ window: { from: at("2026-11-27", "18:00"), to: at("2026-11-28", "18:00") } }), ["line"])
    assert.deepStrictEqual(ids(T.serviceDay(feed, friday, at("2026-11-27", "18:00"))), ["line"])
  })

  it("just after midnight, are for the trains still out, asked for as today's", () => {
    const now = at("2026-11-28", "00:30")
    const overnight = { ...snapshot, fetchedAt: now }
    const on = (day: string) =>
      T.lineAlerts({ feed, snapshot: overnight, now }, [stop("A"), stop("D")], T.serviceDay(feed, date(day), now)).length
    assert.strictEqual(on("2026-11-28"), 1)
    assert.strictEqual(on("2026-11-27"), 1)
    assert.strictEqual(on("2026-11-29"), 0)
  })

  it("aren't for another day's trains", () => {
    assert.deepStrictEqual(ids({ window: { from: at("2026-11-28", "07:00"), to: at("2026-11-28", "12:00") } }), [])
    assert.deepStrictEqual(ids(T.serviceDay(feed, date("2026-11-28"), at("2026-11-27", "18:00"))), [])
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
