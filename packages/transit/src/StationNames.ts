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

const stationScore = (station: StationName, q: string): number | undefined => {
  if (normalize(station.id) === q) return 0
  const scores = [station.name, ...station.aliases].flatMap((name) => scoreOf(name, q) ?? [])
  return scores.length === 0 ? undefined : Math.min(...scores)
}

/** Stations whose name, alias or id matches the query, best first */
export const search = <S>(
  stations: ReadonlyArray<S>,
  query: string,
  named: (station: S) => StationName
): ReadonlyArray<S> => {
  const q = normalize(query)
  if (q === "") return []
  return stations
    .flatMap((station) => {
      const score = stationScore(named(station), q)
      return score === undefined ? [] : [{ station, score, name: named(station).name }]
    })
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name))
    .map(({ station }) => station)
}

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
  const matches = search(stations, query, named)
  const byId = matches.filter((s) => normalize(named(s).id) === q)
  const exact = matches.filter((s) => stationScore(named(s), q) === 0)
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
