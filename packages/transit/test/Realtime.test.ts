import { assert, describe, it } from "@effect/vitest"
import type { TripId } from "../src/Ids.ts"
import * as Q from "../src/Queries.ts"
import * as R from "../src/Realtime.ts"
import * as Time from "../src/Time.ts"
import { at, date, feed, iso, stop, trip } from "./support/fixture.ts"

const T1 = feed.tripsById.get(trip("T1"))!
const T5 = feed.tripsById.get(trip("T5"))!
const friday = date("2026-11-27")

const snapshot = (updates: ReadonlyArray<R.TripUpdate>, fetchedAt = at("2026-11-27", "18:35")): R.Snapshot => {
  const tripUpdates = new Map<TripId, Array<R.TripUpdate>>()
  for (const u of updates) tripUpdates.set(u.tripId, [...(tripUpdates.get(u.tripId) ?? []), u])
  return { fetchedAt, tripUpdates, vehicles: new Map() }
}

const update = (u: Partial<R.TripUpdate>): R.TripUpdate => ({
  tripId: trip("T1"),
  startDate: friday,
  canceled: false,
  stopTimeUpdates: [],
  ...u
})

const describePrediction = (p: R.Prediction) =>
  "predictedAt" in p ? `${p.state} ${p.delaySeconds}s ${iso(p.predictedAt)}` : p.state

describe("predict", () => {
  it("applies a stop's delay to its scheduled time", () => {
    const s = snapshot([update({ stopTimeUpdates: [{ stopSequence: 2, departure: { delay: 240 }, relationship: "scheduled" }] })])
    assert.strictEqual(describePrediction(R.predict(feed, s, T1, friday, 1, "departure")), "late 240s 2026-11-27T18:45:00-06:00")
  })

  it("prefers an absolute predicted time", () => {
    const predicted = at("2026-11-27", "18:44") / 1000
    const s = snapshot([update({ stopTimeUpdates: [{ stopSequence: 2, departure: { time: predicted }, relationship: "scheduled" }] })])
    assert.strictEqual(describePrediction(R.predict(feed, s, T1, friday, 1, "departure")), "late 180s 2026-11-27T18:44:00-06:00")
  })

  it("uses the arrival for arrivals and falls back to the other event", () => {
    const s = snapshot([update({
      stopTimeUpdates: [{ stopSequence: 2, arrival: { delay: 60 }, departure: { delay: 120 }, relationship: "scheduled" }]
    })])
    assert.strictEqual(describePrediction(R.predict(feed, s, T1, friday, 1, "arrival")), "late 60s 2026-11-27T18:41:00-06:00")
    const onlyArrival = snapshot([update({ stopTimeUpdates: [{ stopSequence: 2, arrival: { delay: 60 }, relationship: "scheduled" }] })])
    assert.strictEqual(describePrediction(R.predict(feed, onlyArrival, T1, friday, 1, "departure")), "late 60s 2026-11-27T18:42:00-06:00")
  })

  it("counts under a minute as on time and negative delays as early", () => {
    const of = (delay: number) =>
      R.predict(feed, snapshot([update({ delay })]), T1, friday, 0, "departure").state
    assert.strictEqual(of(59), "on_time")
    assert.strictEqual(of(-59), "on_time")
    assert.strictEqual(of(60), "late")
    assert.strictEqual(of(-60), "early")
  })

  it("carries the closest earlier stop's delay forward to stops without an update", () => {
    const s = snapshot([update({
      stopTimeUpdates: [
        { stopSequence: 1, departure: { delay: 60 }, relationship: "scheduled" },
        { stopSequence: 2, departure: { delay: 300 }, relationship: "scheduled" }
      ]
    })])
    assert.strictEqual(describePrediction(R.predict(feed, s, T1, friday, 3, "arrival")), "late 300s 2026-11-27T19:05:00-06:00")
  })

  it("falls back to the trip-level delay, and stays scheduled with no data", () => {
    assert.strictEqual(R.predict(feed, snapshot([update({ delay: 120 })]), T1, friday, 2, "arrival").state, "late")
    assert.strictEqual(R.predict(feed, snapshot([update({})]), T1, friday, 2, "arrival").state, "scheduled")
    const noData = snapshot([update({
      delay: 120,
      stopTimeUpdates: [{ stopSequence: 2, relationship: "no_data" }]
    })])
    assert.strictEqual(R.predict(feed, noData, T1, friday, 3, "arrival").state, "scheduled")
  })

  it("reports canceled trips and skipped stops instead of dropping them", () => {
    assert.strictEqual(R.predict(feed, snapshot([update({ canceled: true })]), T1, friday, 1, "departure").state, "canceled")
    const skipped = snapshot([update({ stopTimeUpdates: [{ stopSequence: 3, relationship: "skipped" }] })])
    assert.strictEqual(R.predict(feed, skipped, T1, friday, 2, "arrival").state, "skipped")
  })

  it("applies an update only to the trip instance on its start date", () => {
    const s = snapshot([update({ startDate: date("2026-11-30"), delay: 300 })])
    assert.strictEqual(R.predict(feed, s, T1, friday, 1, "departure").state, "scheduled")
  })

  it("applies undated updates only to the instance running around the feed time", () => {
    const s = snapshot([update({ startDate: undefined, delay: 300 })], at("2026-11-27", "18:35"))
    assert.strictEqual(R.predict(feed, s, T1, friday, 1, "departure").state, "late")
    assert.strictEqual(R.predict(feed, s, T1, date("2026-11-30"), 1, "departure").state, "scheduled")
  })

  it("matches loop trips by stop_sequence, never by a repeated stop_id", () => {
    const s = snapshot([update({
      tripId: trip("T5"),
      stopTimeUpdates: [{ stopId: stop("A"), departure: { delay: 600 }, relationship: "scheduled" }]
    })], at("2026-11-27", "10:05"))
    // A appears twice in T5, so a stop_id-only update can't be placed
    assert.strictEqual(R.predict(feed, s, T5, friday, 0, "departure").state, "scheduled")
    const bySequence = snapshot([update({
      tripId: trip("T5"),
      stopTimeUpdates: [{ stopSequence: 3, departure: { delay: 600 }, relationship: "scheduled" }]
    })], at("2026-11-27", "10:05"))
    assert.strictEqual(R.predict(feed, bySequence, T5, friday, 0, "departure").state, "scheduled")
    assert.strictEqual(describePrediction(R.predict(feed, bySequence, T5, friday, 2, "departure")), "late 600s 2026-11-27T10:30:00-06:00")
  })

  it("returns scheduled when the snapshot has nothing for the trip", () => {
    assert.strictEqual(R.predict(feed, R.emptySnapshot(Time.instantFromMillis(0)), T1, friday, 1, "departure").state, "scheduled")
  })
})

describe("vehiclesInService", () => {
  const position = (p: Partial<R.VehiclePosition>): R.VehiclePosition => ({
    tripId: trip("T1"),
    latitude: 41.8,
    longitude: -88,
    timestamp: at("2026-11-27", "18:34"),
    ...p
  })
  const withVehicles = (vehicles: ReadonlyArray<R.VehiclePosition>, fetchedAt = at("2026-11-27", "18:35")): R.Snapshot => {
    const map = new Map<TripId, Array<R.VehiclePosition>>()
    for (const v of vehicles) map.set(v.tripId, [...(map.get(v.tripId) ?? []), v])
    return { fetchedAt, tripUpdates: new Map(), vehicles: map }
  }
  const summary = (s: R.Snapshot) =>
    R.vehiclesInService(feed, s).map((v) => `${v.trip.id} ${v.serviceDate} ${v.stopIndex ?? "-"}`)

  it("matches a position to its trip, date and stop", () => {
    assert.deepStrictEqual(summary(withVehicles([position({ startDate: friday, currentStopSequence: 3 })])), [
      "T1 2026-11-27 2"
    ])
  })

  it("puts an undated train still out after midnight on the previous service day", () => {
    const s = withVehicles(
      [position({ tripId: trip("T2"), stopId: stop("C"), timestamp: at("2026-11-28", "00:18") })],
      at("2026-11-28", "00:19")
    )
    assert.deepStrictEqual(summary(s), ["T2 2026-11-27 2"])
  })

  it("drops stale positions, unknown trips and trips not running that day", () => {
    const s = withVehicles([
      position({ timestamp: at("2026-11-27", "18:00") }),
      position({ tripId: trip("NOPE") }),
      position({ tripId: trip("T4"), startDate: friday })
    ])
    assert.deepStrictEqual(summary(s), [])
  })

  it("drops a train still tagged with a trip that finished long ago, unless a trip update explains it", () => {
    const late = position({ startDate: friday, timestamp: at("2026-11-27", "19:45") })
    const s = withVehicles([late], at("2026-11-27", "19:46"))
    assert.deepStrictEqual(summary(s), [])
    const explained: R.Snapshot = {
      ...s,
      tripUpdates: new Map([[trip("T1"), [{ tripId: trip("T1"), startDate: friday, canceled: false, delay: 2700, stopTimeUpdates: [] }]]])
    }
    assert.deepStrictEqual(summary(explained).length, 1)
    // Metra keeps sending an update for a train parked at its last stop; with no delay in it, it's done
    const parked: R.Snapshot = {
      ...s,
      tripUpdates: new Map([[trip("T1"), [{ tripId: trip("T1"), startDate: friday, canceled: false, stopTimeUpdates: [] }]]])
    }
    assert.deepStrictEqual(summary(parked), [])
  })

  it("heads for the next stop the train will make, past stops Metra says it will skip", () => {
    const heading = position({ startDate: friday, currentStopSequence: 2 })
    const skipping: R.Snapshot = {
      ...withVehicles([heading]),
      tripUpdates: new Map([
        [trip("T1"), [update({ stopTimeUpdates: [{ stopSequence: 2, relationship: "skipped" }] })]]
      ])
    }
    assert.deepStrictEqual(summary(withVehicles([heading])), ["T1 2026-11-27 1"])
    assert.deepStrictEqual(summary(skipping), ["T1 2026-11-27 2"])
  })

  it("works out the next stop from the position when Metra doesn't say", () => {
    // Between Naperville (B) and Western Ave (C), nearer Naperville
    const s = withVehicles([position({ startDate: friday, latitude: 41.79, longitude: -88.05 })])
    assert.deepStrictEqual(summary(s), ["T1 2026-11-27 2"])
    // Within 250 m of Naperville: at Naperville
    const at_ = withVehicles([position({ startDate: friday, latitude: 41.7805, longitude: -88.151 })])
    assert.deepStrictEqual(summary(at_), ["T1 2026-11-27 1"])
  })

  it("uses the schedule to pick the leg of a loop trip, where position alone is ambiguous", () => {
    // T5 runs A → B → A → C; between A and B the train could be on its first or second leg
    const where = { tripId: trip("T5"), stopId: stop("A"), latitude: 41.77, longitude: -88.23 }
    const outbound = withVehicles([position({ ...where, timestamp: at("2026-11-27", "10:05") })], at("2026-11-27", "10:06"))
    assert.deepStrictEqual(summary(outbound), ["T5 2026-11-27 1"])
    const back = withVehicles([position({ ...where, timestamp: at("2026-11-27", "10:15") })], at("2026-11-27", "10:16"))
    assert.deepStrictEqual(summary(back), ["T5 2026-11-27 2"])
  })
})

describe("liveStopEvents", () => {
  const friday = date("2026-11-27")
  const lateBy = (seconds: number): R.Snapshot => ({
    fetchedAt: at("2026-11-27", "18:44"),
    vehicles: new Map(),
    tripUpdates: new Map([
      [trip("T1"), [{ tripId: trip("T1"), startDate: friday, canceled: false, delay: seconds, stopTimeUpdates: [] }]]
    ])
  })
  const leavingB = (snapshot: R.Snapshot) =>
    R.liveStopEvents(
      feed,
      snapshot,
      (q) => Q.departures(feed, stop("B"), q),
      { window: { from: at("2026-11-27", "18:45"), to: at("2026-11-27", "23:00") }, limit: 5 },
      "departure"
    ).map((e) => `${e.trip.id} ${e.serviceDate}`)

  it("keeps a late train scheduled before the window that hasn't left yet", () => {
    // T1 is scheduled out of B at 18:41; ten minutes late it leaves at 18:51
    assert.include(leavingB(lateBy(600)), "T1 2026-11-27")
  })

  it("leaves out a train that has already gone, on time or by its prediction", () => {
    assert.notInclude(leavingB(R.emptySnapshot(at("2026-11-27", "18:44"))), "T1 2026-11-27")
    assert.notInclude(leavingB(lateBy(120)), "T1 2026-11-27")
  })
})
