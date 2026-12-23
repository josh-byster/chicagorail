/**
 * CTA's L, made to fit the same `Feed` as Metra.
 *
 * CTA's trips call at platforms ("Howard, southbound"), but riders pick
 * stations. Every call here is moved to its station, so a board has both
 * directions and a trip can be asked for between two stations. Destinations are
 * given call by call, because one trip is a round trip: a Brown Line train is
 * for the Loop until it gets there, and then for Kimball.
 *
 * Train Tracker says where trains are by run number, which the schedule doesn't
 * have. `matchTrains` works out which trip each one is making from the platform
 * it is heading to and when it gets there.
 */
import type { Feed, StopTime, Trip } from "./Feed.ts"
import { runsOn } from "./Feed.ts"
import type * as Gtfs from "./Gtfs.ts"
import type { RouteId, StopId, TripId } from "./Ids.ts"
import type { Snapshot } from "./Realtime.ts"
import { emptySnapshot } from "./Realtime.ts"
import * as Time from "./Time.ts"
import type { Instant, ServiceDate } from "./Time.ts"

/** Replace platforms with the stations they belong to. A platform without one stands for itself. */
export const byStation = (tables: Gtfs.GtfsTables): Gtfs.GtfsTables => {
  const stationOf = new Map(tables.stops.map((s) => [s.stop_id, s.parent_station ?? s.stop_id]))
  const stations = new Set(stationOf.values())
  return {
    ...tables,
    stops: tables.stops.filter((s) => stations.has(s.stop_id)).map((s) => ({ ...s, location_type: 0 })),
    stopTimes: tables.stopTimes.map((st) => ({
      ...st,
      stop_id: stationOf.get(st.stop_id) ?? st.stop_id,
      platform_id: st.stop_id
    }))
  }
}

/** A train as Train Tracker reports it: its run, where it is, and the one stop it is heading to */
export interface LiveTrain {
  readonly run: string
  readonly routeId: RouteId
  readonly stationId: StopId
  readonly platformId: StopId
  /** Where its sign says it's going, in the words the schedule uses */
  readonly destination: string
  /** When it is expected at that platform */
  readonly arrivesAt: Instant
  readonly approaching: boolean
  readonly latitude: number
  readonly longitude: number
  readonly bearing: number | undefined
  readonly measuredAt: Instant
}

/** The trip a train is making, and which of its calls the train is heading to */
export interface Match {
  readonly train: LiveTrain
  readonly trip: Trip
  readonly serviceDate: ServiceDate
  readonly index: number
}

/** A train further off a trip's schedule than this isn't making that trip */
const MOST_LATE_MS = 20 * 60 * 1000
const MOST_EARLY_MS = 6 * 60 * 1000
/** Trains seldom run early, so of two trips as far off, it's the one it would be late for */
const EARLY_COST = 2
/** What it costs, in ms off schedule, for the sign to say somewhere else than the schedule does */
const OTHER_DESTINATION_COST_MS = 5 * 60 * 1000

const runKey = (train: LiveTrain) => `${train.routeId}|${train.run}`
const tripKey = (match: Match) => `${match.trip.id}|${match.serviceDate}`

/** Every trip this could be, with how unlikely it is */
const candidates = (
  feed: Feed,
  train: LiveTrain,
  days: ReadonlyArray<{ readonly serviceDate: ServiceDate; readonly start: Instant }>
) =>
  (feed.visitsByStop.get(train.stationId) ?? []).flatMap(({ index, trip }) => {
    const call = trip.stopTimes[index] as StopTime
    // A train on its way to the first stop of a trip hasn't started it
    if (index === 0 || trip.routeId !== train.routeId || call.platformId !== train.platformId) return []
    // The last call has no sign of its own: it's still showing the one from the call before
    const sign = call.headsign ?? trip.stopTimes[index - 1]?.headsign
    return days.flatMap(({ serviceDate, start }) => {
      const off = train.arrivesAt - (start + call.arrival * 1000)
      if (off > MOST_LATE_MS || off < -MOST_EARLY_MS || !runsOn(feed, trip, serviceDate)) return []
      const cost = (off < 0 ? -off * EARLY_COST : off) + (sign === train.destination ? 0 : OTHER_DESTINATION_COST_MS)
      return [{ cost, match: { train, trip, serviceDate, index } }]
    })
  })

/**
 * Which trip each train is making. No two trains make the same one, and a train
 * keeps the trip it had in `before` while that's still possible, so an open train
 * doesn't turn into the next one as it falls behind. A train that fits no trip
 * (an extra, or a reroute) is left out.
 */
export const matchTrains = (
  feed: Feed,
  trains: ReadonlyArray<LiveTrain>,
  at: Instant,
  before: ReadonlyArray<Match> = []
): ReadonlyArray<Match> => {
  const today = Time.localDateOf(at, feed.timeZone)
  // Worked out once: there are thousands of calls to compare
  const days = [today, Time.addDays(today, -1)].map((serviceDate) => ({
    serviceDate,
    start: Time.serviceDayStart(serviceDate, feed.timeZone)
  }))
  const had = new Map(before.map((m) => [runKey(m.train), tripKey(m)]))
  const possible = trains
    .flatMap((train) => candidates(feed, train, days))
    .map(({ cost, match }) => ({ cost, match, kept: had.get(runKey(match.train)) === tripKey(match) }))
    .sort((a, b) => Number(b.kept) - Number(a.kept) || a.cost - b.cost)
  const matched = new Map<string, Match>()
  const taken = new Set<string>()
  for (const { match } of possible) {
    if (matched.has(runKey(match.train)) || taken.has(tripKey(match))) continue
    matched.set(runKey(match.train), match)
    taken.add(tripKey(match))
  }
  return [...matched.values()]
}

/** A train that's still coming is due no sooner than this */
const DUE_MS = 30 * 1000

/**
 * The matched trains, as they stand `at` a moment, as a snapshot like Metra's.
 * A train carries how late it is at its next stop on to the rest of its trip.
 */
export const snapshotOf = (matches: ReadonlyArray<Match>, fetchedAt: Instant, at: Instant): Snapshot => {
  const mapped = <A>(of: ReadonlyArray<Match>, f: (m: Match, sequence: number) => A) => {
    const byTrip = new Map<TripId, ReadonlyArray<A>>()
    for (const m of of) {
      const { sequence } = m.trip.stopTimes[m.index] as StopTime
      byTrip.set(m.trip.id, [...(byTrip.get(m.trip.id) ?? []), f(m, sequence)])
    }
    return byTrip
  }
  return {
    ...emptySnapshot(fetchedAt),
    tripUpdates: mapped(matches, ({ serviceDate, train, trip }, stopSequence) => ({
      tripId: trip.id,
      startDate: serviceDate,
      canceled: false,
      stopTimeUpdates: [{
        stopSequence,
        // A train held up keeps its last prediction, which passes while it still isn't there
        arrival: { time: Math.max(train.arrivesAt, at + DUE_MS) / 1000 },
        relationship: "scheduled" as const
      }]
    })),
    // CTA now and then puts a train it has lost at 0, 0: when it's coming still holds, where it is doesn't
    vehicles: mapped(matches.filter(({ train }) => train.latitude !== 0 || train.longitude !== 0), ({ serviceDate, train, trip }, currentStopSequence) => ({
      tripId: trip.id,
      startDate: serviceDate,
      latitude: train.latitude,
      longitude: train.longitude,
      bearing: train.bearing,
      currentStopSequence,
      currentStatus: train.approaching ? "incoming_at" as const : "in_transit_to" as const,
      timestamp: train.measuredAt
    }))
  }
}

/** A train can be this late leaving, or being seen to have left, before its trip is taken not to be running */
const UNSEEN_AFTER_MS = 10 * 60 * 1000

/**
 * Trips that should be well under way with no train making them, as CTA's own
 * boards leave out too. Only on lines with trains reporting: where none are,
 * it's the tracking that's missing.
 */
export const unseen = (feed: Feed, snapshot: Snapshot, at: Instant) => {
  const lines = new Set([...snapshot.tripUpdates.keys()].map((id) => feed.tripsById.get(id)?.routeId))
  return (trip: Trip, serviceDate: ServiceDate): boolean => {
    if (!lines.has(trip.routeId)) return false
    if (snapshot.tripUpdates.get(trip.id)?.some((u) => u.startDate === serviceDate) === true) return false
    const leaves = Time.instantOf(serviceDate, (trip.stopTimes[0] as StopTime).departure, feed.timeZone)
    return at - leaves > UNSEEN_AFTER_MS
  }
}
