/**
 * CTA's L, made to fit the same `Feed` as Metra.
 *
 * CTA's trips call at platforms ("Howard, southbound"), but riders pick
 * stations. Every call here is moved to its station, so a board has both
 * directions and a trip can be asked for between two stations. Destinations are
 * given call by call, because one trip is a round trip: a Brown Line train is
 * for the Loop until it gets there, and then for Kimball.
 */
import type * as Gtfs from "./Gtfs.ts"

/** Replace platforms with the stations they belong to. A platform without one stands for itself. */
export const byStation = (tables: Gtfs.GtfsTables): Gtfs.GtfsTables => {
  const stationOf = new Map(tables.stops.map((s) => [s.stop_id, s.parent_station ?? s.stop_id]))
  const stations = new Set(stationOf.values())
  return {
    ...tables,
    stops: tables.stops.filter((s) => stations.has(s.stop_id)).map((s) => ({ ...s, location_type: 0 })),
    stopTimes: tables.stopTimes.map((st) => ({ ...st, stop_id: stationOf.get(st.stop_id) ?? st.stop_id }))
  }
}
