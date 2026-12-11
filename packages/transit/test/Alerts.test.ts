import { assert, describe, it } from "@effect/vitest"
import * as A from "../src/Alerts.ts"
import type { Trip } from "../src/Feed.ts"
import * as R from "../src/Realtime.ts"
import { at, date, feed, route, trip } from "./support/fixture.ts"

const alert = (a: Partial<R.Alert>): R.Alert => ({
  id: "1", title: "", text: "", activePeriods: [], routeIds: [route("R1")], stopIds: [], tripIds: [], ...a
})
const now = at("2026-11-27", "18:35")
const snapshot = (alerts: ReadonlyArray<R.Alert>, fetchedAt = now): R.Snapshot => ({ ...R.emptySnapshot(fetchedAt), alerts })

describe("trainNumbersIn", () => {
  it("reads the headlines Metra writes", () => {
    const numbers = (title: string) => [...A.trainNumbersIn(title)]
    assert.deepStrictEqual(numbers("UPN #365 - Will Not Operate"), ["365"])
    assert.deepStrictEqual(numbers("UPN Train 367 Annulled"), ["367"])
    assert.deepStrictEqual(numbers("UPN train #372 - Annulled"), ["372"])
    assert.deepStrictEqual(numbers("Trains #365, 367 and #369 Delayed"), ["365", "367", "369"])
    assert.deepStrictEqual(numbers("RID - 115th St./Morgan Park Station Construction"), [])
    assert.deepStrictEqual(numbers("Metra 2026 Holiday Trains"), [])
  })
})

describe("alerts", () => {
  const t1: Trip = { ...feed.tripsById.get(trip("T1"))!, shortName: "365" }
  const named = alert({ title: "R1 #365 - Will Not Operate", text: "Train #369 will accommodate customers." })
  const ids = (s: R.Snapshot, day = "2026-11-27", t = t1) => A.forTrain(feed, s, t, date(day)).map((a) => a.id)

  it("are about the train in the headline, not the one to take instead", () => {
    assert.deepStrictEqual(ids(snapshot([named])), ["1"])
    assert.deepStrictEqual(ids(snapshot([named]), "2026-11-27", { ...t1, shortName: "369" }), [])
    assert.deepStrictEqual(ids(snapshot([{ ...named, routeIds: [route("R2")] }])), [])
  })

  it("are about today's run, which lasts past midnight", () => {
    assert.deepStrictEqual(ids(snapshot([named]), "2026-11-30"), [])
    assert.deepStrictEqual(ids(snapshot([named], at("2026-11-28", "00:30"))), ["1"])
  })

  it("stop when Metra says they do", () => {
    const over = { ...named, activePeriods: [{ from: at("2026-11-27", "06:00"), to: at("2026-11-27", "18:00") }] }
    assert.deepStrictEqual(ids(snapshot([over])), [])
    assert.deepStrictEqual(ids(snapshot([{ ...over, activePeriods: [{ from: at("2026-11-27", "06:00") }] }])), ["1"])
  })

  it("about one train aren't about its whole line", () => {
    const line = alert({ id: "2", title: "Trains on the move" })
    const about = { routeIds: new Set([route("R1")]), stopIds: [] }
    assert.deepStrictEqual(A.forLines(snapshot([named, line]), about).map((a) => a.id), ["2"])
  })
})
