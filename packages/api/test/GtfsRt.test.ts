import { assert, describe, it } from "@effect/vitest"
import { Time } from "@chicagorail/transit"
import { Effect } from "effect"
import GtfsRealtimeBindings from "gtfs-realtime-bindings"
import * as GtfsRt from "../src/GtfsRt.ts"

const { transit_realtime: rt } = GtfsRealtimeBindings

const encode = (entity: Array<Record<string, unknown>>) =>
  rt.FeedMessage.encode(
    rt.FeedMessage.fromObject({ header: { gtfsRealtimeVersion: "2.0", timestamp: 1_800_000_000 }, entity })
  ).finish()

describe("GtfsRt", () => {
  it.effect("keeps an explicit zero delay and omits an absent one", () =>
    Effect.gen(function*() {
      const bytes = encode([
        {
          id: "1",
          tripUpdate: {
            trip: { tripId: "T1", startDate: "20261127" },
            stopTimeUpdate: [
              { stopSequence: 2, departure: { delay: 0 } },
              { stopSequence: 3, arrival: { time: 1_800_000_600 } },
              { stopSequence: 4, scheduleRelationship: 1 }
            ]
          }
        },
        { id: "2", tripUpdate: { trip: { tripId: "T2", scheduleRelationship: 3 } } }
      ])
      const updates = yield* GtfsRt.decodeTripUpdates(bytes)
      const t1 = updates.get("T1" as never)?.[0]
      assert.strictEqual(t1?.startDate, "2026-11-27")
      assert.isFalse(t1?.canceled)
      assert.deepStrictEqual(t1?.stopTimeUpdates[0]?.departure, { delay: 0, time: undefined })
      assert.isUndefined(t1?.stopTimeUpdates[0]?.arrival)
      assert.deepStrictEqual(t1?.stopTimeUpdates[1]?.arrival, { delay: undefined, time: 1_800_000_600 })
      assert.strictEqual(t1?.stopTimeUpdates[2]?.relationship, "skipped")
      assert.isTrue(updates.get("T2" as never)?.[0]?.canceled)
    }))

  it.effect("decodes vehicle positions, falling back to the receive time", () =>
    Effect.gen(function*() {
      const bytes = encode([
        { id: "v1", vehicle: { trip: { tripId: "T1" }, position: { latitude: 41.8, longitude: -87.7 }, currentStatus: 1 } },
        { id: "v2", vehicle: { trip: { tripId: "T9" } } }
      ])
      const received = Time.instantFromMillis(1_800_000_000_000)
      const vehicles = yield* GtfsRt.decodeVehiclePositions(bytes, received)
      const v = vehicles.get("T1" as never)?.[0]
      assert.strictEqual(v?.currentStatus, "stopped_at")
      assert.strictEqual(v?.timestamp, received)
      assert.closeTo(v?.latitude ?? 0, 41.8, 1e-5)
      assert.isFalse(vehicles.has("T9" as never), "a vehicle without a position is dropped")
    }))

  it.effect("decodes alerts", () =>
    Effect.gen(function*() {
      const english = (text: string) => ({ translation: [{ text: "hola", language: "es" }, { text, language: "en" }] })
      const alerts = yield* GtfsRt.decodeAlerts(encode([
        {
          id: "a1",
          alert: {
            headerText: english("UPN #365 - Will Not Operate"),
            descriptionText: english("Past Highland Park"),
            informedEntity: [{ agencyId: "METRA", routeId: "UP-N" }],
            activePeriod: [{ start: 1_800_000_000, end: 0 }]
          }
        },
        { id: "a2", alert: { informedEntity: [{ routeId: "UP-N" }] } }
      ]))
      assert.deepStrictEqual<unknown>(alerts, [{
        id: "a1",
        title: "UPN #365 - Will Not Operate",
        text: "Past Highland Park",
        url: undefined,
        activePeriods: [{ from: 1_800_000_000_000, to: undefined }],
        routeIds: ["UP-N"],
        stopIds: [],
        tripIds: []
      }])
    }))

  it.effect("rejects bytes that aren't a GTFS-realtime message", () =>
    Effect.gen(function*() {
      const error = yield* Effect.flip(GtfsRt.decodeTripUpdates(new Uint8Array([0xff, 0xff, 0xff])))
      assert.strictEqual(error._tag, "RealtimeDecodeError")
    }))
})
