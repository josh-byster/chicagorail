import { assert, describe, it } from "@effect/vitest"
import * as S from "../src/StationNames.ts"

const stations: ReadonlyArray<S.StationName> = [
  { id: "OTC", name: "Chicago OTC", aliases: ["Ogilvie", "Ogilvie Transportation Center"] },
  { id: "CUS", name: "Chicago Union Station", aliases: ["Union Station"] },
  { id: "OHARE", name: "O'Hare Transfer", aliases: ["O'Hare Airport"] },
  { id: "WESTERNAVE", name: "Western Ave", aliases: [] },
  { id: "BNWESTERN", name: "Western Avenue", aliases: [] }
]
const self = (s: S.StationName) => s
const found = (q: string) => S.search(stations, q, self).map((s) => s.id)
const resolved = (q: string) => {
  const r = S.resolve(stations, q, self)
  return r._tag === "One" ? r.station.id : r._tag
}

describe("station names", () => {
  it("finds stations by the names riders use", () => {
    assert.deepStrictEqual(found("ogil"), ["OTC"])
    assert.deepStrictEqual(found("ohare"), ["OHARE"])
    assert.deepStrictEqual(found("o hare"), ["OHARE"])
    assert.deepStrictEqual(found("  "), [])
  })

  it("puts the best match first", () => {
    assert.deepStrictEqual(found("western avenue"), ["BNWESTERN"])
    assert.deepStrictEqual(found("western ave"), ["WESTERNAVE", "BNWESTERN"])
  })

  it("settles on one station only when it's clear which", () => {
    assert.strictEqual(resolved("western ave"), "WESTERNAVE")
    assert.strictEqual(resolved("Ogilvie"), "OTC")
    assert.strictEqual(resolved("cus"), "CUS")
    assert.strictEqual(resolved("western"), "Several")
    assert.strictEqual(resolved("hogwarts"), "None")
  })

  it("says which alias matched, when the name itself didn't", () => {
    const otc = stations[0] as S.StationName
    assert.strictEqual(S.matchedAlias(otc, "ogil"), "Ogilvie")
    assert.isUndefined(S.matchedAlias(otc, "otc"))
  })
})
