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

  it("is still coming to a stop it's close to, however late, and past it only once past", () => {
    // T1 is due at Naperville (B, 41.78, -88.15) at 18:40 and Western Ave at 18:50; at 18:46 the schedule has it past B
    const ten = at("2026-11-27", "18:46")
    const near = (latitude: number, longitude: number) =>
      summary(withVehicles([position({ startDate: friday, latitude, longitude, timestamp: ten })], ten))
    // 330 m before, on the line from Aurora
    assert.deepStrictEqual(near(41.7795, -88.154), ["T1 2026-11-27 1"])
    // 340 m past, on the line to Western Ave, though a train this early should be before it
    assert.deepStrictEqual(near(41.7806, -88.146), ["T1 2026-11-27 2"])
    const early = position({ startDate: friday, latitude: 41.7806, longitude: -88.146, timestamp: at("2026-11-27", "18:36") })
    assert.deepStrictEqual(summary(withVehicles([early], early.timestamp)), ["T1 2026-11-27 2"])
  })

  it("is done once it's at the last stop and was due there, though Metra goes on tagging it with the trip", () => {
    // Chicago Union Station, due 19:00
    const atD = { startDate: friday, latitude: 41.8805, longitude: -87.6405 }
    const s = (time: string, tripUpdates: R.Snapshot["tripUpdates"] = new Map()): R.Snapshot => ({
      ...withVehicles([position({ ...atD, timestamp: at("2026-11-27", time) })], at("2026-11-27", time)),
      tripUpdates
    })
    assert.deepStrictEqual(summary(s("19:01")), [])
    // Not before it's due
    assert.deepStrictEqual(summary(s("18:58")), ["T1 2026-11-27 3"])
    assert.deepStrictEqual(summary(s("19:01", new Map([[trip("T1"), [update({ delay: 300 })]]]))), ["T1 2026-11-27 3"])
    // Short of it, it's only late
    const short = withVehicles([position({ startDate: friday, latitude: 41.87, longitude: -87.66, timestamp: at("2026-11-27", "19:01") })], at("2026-11-27", "19:01"))
    assert.deepStrictEqual(summary(short), ["T1 2026-11-27 3"])
  })

  it("is one train when two are tagged with the same trip, and none once either has finished it", () => {
    const inYard = { startDate: friday, latitude: 41.86, longitude: -87.68 }
    const where = (vehicles: ReadonlyArray<R.VehiclePosition>, time: string) =>
      P.vehiclesInService(feed, withVehicles(vehicles, at("2026-11-27", time))).map((v) => v.vehicle.longitude)
    const at1835 = { timestamp: at("2026-11-27", "18:35") }
    const running = position({ startDate: friday, latitude: 41.77, longitude: -88.23, ...at1835 })
    assert.deepStrictEqual(where([position({ ...inYard, ...at1835 }), running], "18:35"), [-88.23])
    assert.deepStrictEqual(where([running, position({ ...inYard, ...at1835 })], "18:35"), [-88.23])
    const at1902 = { timestamp: at("2026-11-27", "19:02") }
    assert.deepStrictEqual(where([
      position({ ...inYard, ...at1902 }),
      position({ startDate: friday, latitude: 41.88, longitude: -87.64, ...at1902 })
    ], "19:02"), [])
  })
})
