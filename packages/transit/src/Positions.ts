/**
 * Where trains are: positions Metra reports, matched to the run each train is
 * making and the stop it is at or heading to.
 *
 * Metra's positions can be stale, undated, or left over from a finished trip.
 * Everything that shows where a train is gets its answer here, so the live
 * list, the train view and the MCP server agree.
 */
import type { Feed, StopTime, Trip } from "./Feed.ts"
import { runsOn } from "./Feed.ts"
import type { Snapshot, VehiclePosition } from "./Realtime.ts"
import { couldBeRunning, expectedAt, predict } from "./Realtime.ts"
import * as Time from "./Time.ts"
import type { Instant, ServiceDate } from "./Time.ts"

/** A train reporting its position, matched to the trip instance it is running */
export interface VehicleInService {
  readonly vehicle: VehiclePosition
  readonly trip: Trip
  readonly serviceDate: ServiceDate
  /** Index in `trip.stopTimes` of the stop the train is at or heading to: as Metra reports it, else from its position */
  readonly stopIndex: number | undefined
}

/** Positions older than this, relative to the snapshot, are dropped as stale */
export const VEHICLE_MAX_AGE_MS = 15 * 60 * 1000

/**
 * The service date a vehicle without a start_date is running: today's or
 * yesterday's (a train still out after midnight), whichever runs the trip
 * around the snapshot time.
 */
const inferServiceDate = (feed: Feed, trip: Trip, at: Instant): ServiceDate | undefined => {
  const today = Time.localDateOf(at, feed.timeZone)
  return [today, Time.addDays(today, -1)].find((date) =>
    runsOn(feed, trip, date) && couldBeRunning(feed, trip, date, at)
  )
}

/** Within this of a stop, a train counts as at it rather than past it */
const AT_STOP_METERS = 250
/** Segments this much farther than the closest still count as candidates, for loops and doubling back */
const SEGMENT_TIE_METERS = 400
const EARTH_RADIUS_METERS = 6_371_000

/** Closest point on segment a→b to p, on a local flat projection: fraction along it and distance */
const projectOnSegment = (
  p: { lat: number; lon: number },
  a: { lat: number; lon: number },
  b: { lat: number; lon: number }
) => {
  const k = Math.cos((p.lat * Math.PI) / 180)
  const toXY = (q: { lat: number; lon: number }) => [
    ((q.lon - p.lon) * k * Math.PI * EARTH_RADIUS_METERS) / 180,
    ((q.lat - p.lat) * Math.PI * EARTH_RADIUS_METERS) / 180
  ] as const
  const [ax, ay] = toXY(a)
  const [bx, by] = toXY(b)
  const dx = bx - ax
  const dy = by - ay
  const length2 = dx * dx + dy * dy
  const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length2))
  return { t, meters: Math.hypot(ax + t * dx, ay + t * dy), toStartMeters: Math.hypot(ax, ay) }
}

/**
 * The stop a train is at or heading to, from where it is: the closest stretch of
 * its route, breaking near-ties (loops, doubling back) by which stretch the
 * schedule has it on at that moment.
 */
const stopIndexFromPosition = (
  feed: Feed,
  trip: Trip,
  serviceDate: ServiceDate,
  vehicle: VehiclePosition
): number | undefined => {
  const stops = trip.stopTimes.map((st) => feed.stopsById.get(st.stopId))
  const segments = stops.slice(1).flatMap((b, i) => {
    const a = stops[i]
    if (a === undefined || b === undefined) return []
    const from = trip.stopTimes[i] as StopTime
    const to = trip.stopTimes[i + 1] as StopTime
    const start = Time.instantOf(serviceDate, from.departure, feed.timeZone)
    const end = Time.instantOf(serviceDate, to.arrival, feed.timeZone)
    const offSchedule = vehicle.timestamp < start ? start - vehicle.timestamp : Math.max(0, vehicle.timestamp - end)
    return [{ index: i, offSchedule, ...projectOnSegment({ lat: vehicle.latitude, lon: vehicle.longitude }, a, b) }]
  })
  if (segments.length === 0) return undefined
  const closest = Math.min(...segments.map((s) => s.meters))
  const best = segments
    .filter((s) => s.meters <= closest + SEGMENT_TIE_METERS)
    .reduce((x, y) => (y.offSchedule < x.offSchedule ? y : x))
  return best.toStartMeters <= AT_STOP_METERS ? best.index : best.index + 1
}

const stopIndexOf = (feed: Feed, trip: Trip, serviceDate: ServiceDate, vehicle: VehiclePosition): number | undefined => {
  const bySequence = vehicle.currentStopSequence === undefined
    ? -1
    : trip.stopTimes.findIndex((st) => st.sequence === vehicle.currentStopSequence)
  if (bySequence >= 0) return bySequence
  const matches = vehicle.stopId === undefined
    ? []
    : trip.stopTimes.flatMap((st, index) => (st.stopId === vehicle.stopId ? [index] : []))
  if (matches.length === 1) return matches[0]
  return stopIndexFromPosition(feed, trip, serviceDate, vehicle)
}

/**
 * How long after its last scheduled arrival a train can still report under a
 * trip that has no trip update. Past this, Metra is still tagging equipment
 * with a finished trip, often while it runs back empty.
 */
export const FINISHED_TRIP_GRACE_MS = 30 * 60 * 1000

/** Past its expected arrival at the last stop (Metra's prediction, else the schedule) by more than the grace */
const finishedLongAgo = (feed: Feed, trip: Trip, serviceDate: ServiceDate, snapshot: Snapshot, at: Instant): boolean => {
  const lastIndex = trip.stopTimes.length - 1
  const last = trip.stopTimes[lastIndex]
  if (last === undefined) return false
  const scheduled = Time.instantOf(serviceDate, last.arrival, feed.timeZone)
  const expected = expectedAt(predict(feed, snapshot, trip, serviceDate, lastIndex, "arrival"), scheduled)
  return at - expected > FINISHED_TRIP_GRACE_MS
}

/** The first stop from `index` on that the train will actually make: Metra may say it is skipping some */
const nextCall = (feed: Feed, snapshot: Snapshot, trip: Trip, serviceDate: ServiceDate, index: number): number => {
  const calling = trip.stopTimes.findIndex(
    (_, i) => i >= index && predict(feed, snapshot, trip, serviceDate, i, "arrival").state !== "skipped"
  )
  return calling === -1 ? index : calling
}

const inServiceOn = (feed: Feed, snapshot: Snapshot, trip: Trip): ReadonlyArray<VehicleInService> =>
  (snapshot.vehicles.get(trip.id) ?? []).flatMap((vehicle) => {
    if (snapshot.fetchedAt - vehicle.timestamp > VEHICLE_MAX_AGE_MS) return []
    const serviceDate = vehicle.startDate ?? inferServiceDate(feed, trip, snapshot.fetchedAt)
    if (serviceDate === undefined || !runsOn(feed, trip, serviceDate)) return []
    if (finishedLongAgo(feed, trip, serviceDate, snapshot, vehicle.timestamp)) return []
    const heading = stopIndexOf(feed, trip, serviceDate, vehicle)
    const stopIndex = heading === undefined ? undefined : nextCall(feed, snapshot, trip, serviceDate, heading)
    return [{ vehicle, trip, serviceDate, stopIndex }]
  })

/**
 * Every train with a fresh position in the snapshot, matched to its trip and
 * service date. Positions for unknown trips, for trips that do not run on the
 * reported date, too old, or still reporting under a trip that reached its
 * last stop long ago (by Metra's prediction, else the schedule) are left out.
 */
export const vehiclesInService = (feed: Feed, snapshot: Snapshot): ReadonlyArray<VehicleInService> =>
  [...snapshot.vehicles.keys()].flatMap((tripId) => {
    const trip = feed.tripsById.get(tripId)
    return trip === undefined ? [] : inServiceOn(feed, snapshot, trip)
  })

/** Where one train run is, by the same rules: undefined unless it's in `vehiclesInService` */
export const vehicleFor = (
  feed: Feed,
  snapshot: Snapshot,
  trip: Trip,
  serviceDate: ServiceDate
): VehicleInService | undefined => inServiceOn(feed, snapshot, trip).find((v) => v.serviceDate === serviceDate)
