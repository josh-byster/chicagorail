/**
 * Which station someone means by what they typed.
 *
 * The one matching rule for the API, the MCP server and the website. It
 * imports nothing, so the website can use it without pulling in Effect.
 */

export interface StationName {
  readonly id: string
  readonly name: string
  /** Other names riders use, e.g. "Ogilvie" for "Chicago OTC" */
  readonly aliases: ReadonlyArray<string>
}

/** Lowercase, strip accents and punctuation, collapse spaces */
export const normalize = (s: string): string =>
  s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

/** 0 is an exact match; larger is worse; undefined is no match */
const scoreOf = (name: string, q: string): number | undefined => {
  const n = normalize(name)
  if (n === q) return 0
  if (n.startsWith(q)) return 1
  if (n.split(" ").some((word) => word.startsWith(q))) return 2
  return n.includes(q) ? 3 : undefined
}

const labelsOf = (station: StationName) => [station.name, ...station.aliases]
const best = (scores: ReadonlyArray<number>): number | undefined => scores.length === 0 ? undefined : Math.min(...scores)

const stationScore = (station: StationName, q: string): number | undefined =>
  normalize(station.id) === q ? 0 : best(labelsOf(station).flatMap((name) => scoreOf(name, q) ?? []))

/** What railroads shorten on signs and riders write out: "Mt. Prospect", "Franklin Pk", "95th St." */
const WRITTEN_OUT: ReadonlyMap<string, string> = new Map([
  ["st", "street"],
  ["ave", "avenue"],
  ["rd", "road"],
  ["mt", "mount"],
  ["pk", "park"],
  ["hts", "heights"]
])
const writeOut = (word: string) => WRITTEN_OUT.get(word) ?? word

/** Words people add that aren't in a station's name */
const EXTRA_WORDS: ReadonlySet<string> = new Set(["station", "metra", "il", "illinois"])

/**
 * For a query nothing matches as typed: every word of it starts a word of the
 * name, in any order, with abbreviations written out and extra words ignored
 */
const looseScore = (station: StationName, q: string): number | undefined => {
  const words = q.split(" ").filter((word) => !EXTRA_WORDS.has(word))
  if (words.length === 0) return undefined
  return best(labelsOf(station).flatMap((name) => {
    const named = normalize(name).split(" ").map(writeOut)
    if (named.join(" ") === words.map(writeOut).join(" ")) return [0]
    return words.every((word) => named.some((n) => n.startsWith(word) || n === writeOut(word))) ? [4] : []
  }))
}

/** Every station that matches, with how well */
const scored = <S>(stations: ReadonlyArray<S>, q: string, named: (station: S) => StationName) => {
  const by = (scoreOf: (station: StationName, q: string) => number | undefined) =>
    stations.flatMap((station) => {
      const score = scoreOf(named(station), q)
      return score === undefined ? [] : [{ station, score, name: named(station).name }]
    }).sort((a, b) => a.score - b.score || a.name.localeCompare(b.name))
  if (q === "") return []
  const asTyped = by(stationScore)
  return asTyped.length > 0 ? asTyped : by(looseScore)
}

/** Stations whose name, alias or id matches the query, best first */
export const search = <S>(
  stations: ReadonlyArray<S>,
  query: string,
  named: (station: S) => StationName
): ReadonlyArray<S> => scored(stations, normalize(query), named).map(({ station }) => station)

export type Resolved<S> =
  | { readonly _tag: "One"; readonly station: S }
  | { readonly _tag: "None" }
  | { readonly _tag: "Several"; readonly stations: ReadonlyArray<S> }

/** The one station meant: its id, else the only exact name, else the only match */
export const resolve = <S>(
  stations: ReadonlyArray<S>,
  query: string,
  named: (station: S) => StationName
): Resolved<S> => {
  const q = normalize(query)
  const found = scored(stations, q, named)
  const matches = found.map(({ station }) => station)
  const byId = matches.filter((s) => normalize(named(s).id) === q)
  const exact = found.filter(({ score }) => score === 0).map(({ station }) => station)
  const only = [byId, exact, matches].find((found) => found.length === 1)?.[0]
  if (only !== undefined) return { _tag: "One", station: only }
  return matches.length === 0 ? { _tag: "None" } : { _tag: "Several", stations: matches }
}

/** The alias that made a station match, when its own name doesn't */
export const matchedAlias = (station: StationName, query: string): string | undefined => {
  const q = normalize(query)
  if (q === "" || scoreOf(station.name, q) !== undefined) return undefined
  return station.aliases.find((alias) => scoreOf(alias, q) !== undefined)
}
