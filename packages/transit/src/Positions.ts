/**
 * Where trains are: positions Metra reports, matched to the run each train is
 * making and the stop it is at or heading to.
 *
 * Metra's positions can be stale, undated, or left over from a finished trip.
 * Everything that shows where a train is gets its answer here, so the live
 * list, the train view and the MCP server agree.
 */
import type { Feed, Stop, StopTime, Trip } from "./Feed.ts"
import { runsOn } from "./Feed.ts"
import { distanceMeters } from "./Queries.ts"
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
 * The stretches a train could be on, of those near it. Close to a stop it is
 * within reach of the stretch either side, but not yet on the one after it, or
 * no longer on the one before, when that one's nearest point is the stop itself.
 */
const notJustNextTo = <A extends { readonly index: number; readonly t: number }>(near: ReadonlyArray<A>) => {
  const alongAt = new Map(near.map((s) => [s.index, s.t]))
  return near.filter((s) =>
    !(s.t === 0 && alongAt.has(s.index - 1)) && !(s.t === 1 && (alongAt.get(s.index + 1) ?? 0) > 0)
  )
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
  const best = notJustNextTo(segments.filter((s) => s.meters <= closest + SEGMENT_TIE_METERS))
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

const metersTo = (feed: Feed, vehicle: VehiclePosition, { stopId }: StopTime): number => {
  const { lat, lon } = feed.stopsById.get(stopId) as Stop
  return distanceMeters(vehicle.latitude, vehicle.longitude, lat, lon)
}

/**
 * Whether a train is done with its trip: it's at the last stop and was expected
 * there by now, or was expected there (by Metra's prediction, else the
 * schedule) longer ago than the grace. Metra goes on tagging a parked train
 * with the trip it just made.
 */
const hasFinished = (
  feed: Feed,
  snapshot: Snapshot,
  { serviceDate, trip, vehicle }: Pick<VehicleInService, "serviceDate" | "trip" | "vehicle">,
  heading: number | undefined
): boolean => {
  const lastIndex = trip.stopTimes.length - 1
  const last = trip.stopTimes[lastIndex] as StopTime
  const scheduled = Time.instantOf(serviceDate, last.arrival, feed.timeZone)
  const expected = expectedAt(predict(feed, snapshot, trip, serviceDate, lastIndex, "arrival"), scheduled)
  if (vehicle.timestamp - expected > FINISHED_TRIP_GRACE_MS) return true
  return heading === lastIndex && snapshot.fetchedAt >= expected && metersTo(feed, vehicle, last) <= AT_STOP_METERS
}

/** The first stop from `index` on that the train will actually make: Metra may say it is skipping some */
const nextCall = (feed: Feed, snapshot: Snapshot, trip: Trip, serviceDate: ServiceDate, index: number): number => {
  const calling = trip.stopTimes.findIndex(
    (_, i) => i >= index && predict(feed, snapshot, trip, serviceDate, i, "arrival").state !== "skipped"
  )
  return calling === -1 ? index : calling
}

/** How far, in time, a train is from where its trip should be: the way left to its stop, against when it's expected there */
const offExpected = (feed: Feed, snapshot: Snapshot, { serviceDate, stopIndex = 0, trip, vehicle }: VehicleInService): number => {
  const stop = trip.stopTimes[stopIndex] as StopTime
  const before = trip.stopTimes[stopIndex - 1]
  const scheduled = Time.instantOf(serviceDate, stop.arrival, feed.timeZone)
  const expected = expectedAt(predict(feed, snapshot, trip, serviceDate, stopIndex, "arrival"), scheduled)
  const here = metersTo(feed, vehicle, stop)
  const left = before === undefined
    ? 0
    : (stop.arrival - before.departure) * 1000 * Math.min(1, here / (metersTo(feed, vehicle, before) + here))
  return Math.abs(expected - left - vehicle.timestamp)
}

/** One train for each day the trip is running. Of two with the same trip, it's the one where its times say it should be. */
const inServiceOn = (feed: Feed, snapshot: Snapshot, trip: Trip): ReadonlyArray<VehicleInService> => {
  const byDate = new Map<ServiceDate, VehicleInService>()
  const finished = new Set<ServiceDate>()
  for (const vehicle of snapshot.vehicles.get(trip.id) ?? []) {
    if (snapshot.fetchedAt - vehicle.timestamp > VEHICLE_MAX_AGE_MS) continue
    const serviceDate = vehicle.startDate ?? inferServiceDate(feed, trip, snapshot.fetchedAt)
    if (serviceDate === undefined || !runsOn(feed, trip, serviceDate)) continue
    const heading = stopIndexOf(feed, trip, serviceDate, vehicle)
    // Once one has reached the end of the trip, another tagged with it isn't making it
    if (hasFinished(feed, snapshot, { serviceDate, trip, vehicle }, heading)) finished.add(serviceDate)
    const stopIndex = heading === undefined ? undefined : nextCall(feed, snapshot, trip, serviceDate, heading)
    const found: VehicleInService = { vehicle, trip, serviceDate, stopIndex }
    const other = byDate.get(serviceDate)
    if (other === undefined || offExpected(feed, snapshot, found) < offExpected(feed, snapshot, other)) {
      byDate.set(serviceDate, found)
    }
  }
  return [...byDate.values()].filter(({ serviceDate }) => !finished.has(serviceDate))
}

/**
 * Every train with a fresh position in the snapshot, matched to its trip and
 * service date. Positions for unknown trips, for trips that do not run on the
 * reported date, too old, or still reporting under a trip that has reached its
 * last stop are left out, as is all but one of several for the same trip.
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
