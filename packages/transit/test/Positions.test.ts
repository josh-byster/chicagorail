import { assert, describe, it } from "@effect/vitest"
import type { TripId } from "../src/Ids.ts"
import * as P from "../src/Positions.ts"
import * as R from "../src/Realtime.ts"
import { at, date, feed, stop, trip } from "./support/fixture.ts"

const friday = date("2026-11-27")

const update = (u: Partial<R.TripUpdate>): R.TripUpdate => ({
  tripId: trip("T1"),
  startDate: friday,
  canceled: false,
  stopTimeUpdates: [],
  ...u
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
    return { fetchedAt, tripUpdates: new Map(), alerts: [], vehicles: map }
  }
  const summary = (s: R.Snapshot) =>
    P.vehiclesInService(feed, s).map((v) => `${v.trip.id} ${v.serviceDate} ${v.stopIndex ?? "-"}`)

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

  it("says where one run is by the same rules as the list", () => {
    const T1 = feed.tripsById.get(trip("T1"))!
    const where = (s: R.Snapshot) => P.vehicleFor(feed, s, T1, friday)?.stopIndex
    const heading = position({ startDate: friday, currentStopSequence: 2 })
    assert.strictEqual(where(withVehicles([heading])), 1)
    // Fifteen minutes is too old to say where it is now
    assert.isUndefined(where(withVehicles([{ ...heading, timestamp: at("2026-11-27", "18:00") }])))
    assert.isUndefined(where(withVehicles([{ ...heading, startDate: date("2026-11-30") }])))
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
