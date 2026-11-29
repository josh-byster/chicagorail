/**
 * Live predictions from GTFS-realtime, merged onto scheduled events.
 *
 * The feed types here are already decoded (protobuf decoding happens at the
 * edge, in the API). Everything in this module is pure.
 *
 * Matching follows the GTFS-realtime reference:
 * - A trip update applies to the trip instance with the same trip_id and
 *   start_date. Without a start_date, it applies to the instance running
 *   around the time the feed was produced.
 * - A stop's own update wins; it is matched by stop_sequence, or by stop_id
 *   when the trip visits that stop only once.
 * - A stop without its own update inherits the delay of the closest earlier
 *   stop that has one (unless that stop said NO_DATA), and failing that the
 *   trip-level delay.
 */
import type { Feed, StopTime, Trip } from "./Feed.ts"
import { runsOn } from "./Feed.ts"
import type { StopId, TripId } from "./Ids.ts"
import * as Time from "./Time.ts"
import { inWindow } from "./Queries.ts"
import type { EventQuery, StopEvent, Window } from "./Queries.ts"
import type { Instant, ServiceDate } from "./Time.ts"

export interface StopTimeEvent {
  /** Seconds late; negative is early */
  readonly delay?: number | undefined
  /** Predicted absolute time, epoch seconds */
  readonly time?: number | undefined
}

export interface StopTimeUpdate {
  readonly stopSequence?: number | undefined
  readonly stopId?: StopId | undefined
  readonly arrival?: StopTimeEvent | undefined
  readonly departure?: StopTimeEvent | undefined
  readonly relationship: "scheduled" | "skipped" | "no_data"
}

export interface TripUpdate {
  readonly tripId: TripId
  readonly startDate?: ServiceDate | undefined
  readonly canceled: boolean
  /** Trip-level delay in seconds */
  readonly delay?: number | undefined
  /** Ordered by stop_sequence where known */
  readonly stopTimeUpdates: ReadonlyArray<StopTimeUpdate>
}

export interface VehiclePosition {
  readonly tripId: TripId
  readonly startDate?: ServiceDate | undefined
  readonly latitude: number
  readonly longitude: number
  readonly bearing?: number | undefined
  readonly currentStopSequence?: number | undefined
  readonly stopId?: StopId | undefined
  readonly currentStatus?: "incoming_at" | "stopped_at" | "in_transit_to" | undefined
  /** When the position was measured */
  readonly timestamp: Instant
}

export interface Snapshot {
  readonly fetchedAt: Instant
  readonly tripUpdates: ReadonlyMap<TripId, ReadonlyArray<TripUpdate>>
  readonly vehicles: ReadonlyMap<TripId, ReadonlyArray<VehiclePosition>>
}

export const emptySnapshot = (fetchedAt: Instant): Snapshot => ({
  fetchedAt,
  tripUpdates: new Map(),
  vehicles: new Map()
})

/** How a scheduled event is actually running */
export type Prediction =
  | { readonly state: "scheduled" }
  | { readonly state: "canceled" }
  | { readonly state: "skipped" }
  | {
    readonly state: "on_time" | "late" | "early"
    readonly delaySeconds: number
    readonly predictedAt: Instant
  }

/** Under a minute either way still counts as on time */
export const ON_TIME_THRESHOLD_SECONDS = 60

const statusOf = (delaySeconds: number): "on_time" | "late" | "early" =>
  Math.abs(delaySeconds) < ON_TIME_THRESHOLD_SECONDS ? "on_time" : delaySeconds > 0 ? "late" : "early"

const SCHEDULED: Prediction = { state: "scheduled" }

/** Updates without a start_date apply to the instance scheduled within this long of the feed time */
const UNDATED_MATCH_HOURS = 6

const tripSpan = (feed: Feed, trip: Trip, serviceDate: ServiceDate) => {
  const first = trip.stopTimes[0] as StopTime
  const last = trip.stopTimes[trip.stopTimes.length - 1] as StopTime
  return {
    start: Time.instantOf(serviceDate, first.departure, feed.timeZone),
    end: Time.instantOf(serviceDate, last.arrival, feed.timeZone)
  }
}

/** The trip update that applies to one trip instance, if any */
export const updateFor = (
  feed: Feed,
  snapshot: Snapshot,
  trip: Trip,
  serviceDate: ServiceDate
): TripUpdate | undefined => {
  const updates = snapshot.tripUpdates.get(trip.id) ?? []
  const dated = updates.find((u) => u.startDate === serviceDate)
  if (dated !== undefined) return dated
  const undated = updates.find((u) => u.startDate === undefined)
  if (undated === undefined) return undefined
  const { end, start } = tripSpan(feed, trip, serviceDate)
  const slack = UNDATED_MATCH_HOURS * 3600 * 1000
  return snapshot.fetchedAt >= start - slack && snapshot.fetchedAt <= end + slack ? undated : undefined
}

/** The vehicle position for one trip instance, matched like trip updates */
export const vehicleFor = (
  feed: Feed,
  snapshot: Snapshot,
  trip: Trip,
  serviceDate: ServiceDate
): VehiclePosition | undefined => {
  const vehicles = snapshot.vehicles.get(trip.id) ?? []
  const dated = vehicles.find((v) => v.startDate === serviceDate)
  if (dated !== undefined) return dated
  const undated = vehicles.find((v) => v.startDate === undefined)
  if (undated === undefined) return undefined
  const { end, start } = tripSpan(feed, trip, serviceDate)
  const slack = UNDATED_MATCH_HOURS * 3600 * 1000
  return snapshot.fetchedAt >= start - slack && snapshot.fetchedAt <= end + slack ? undated : undefined
}

const ownUpdate = (trip: Trip, index: number, update: TripUpdate): StopTimeUpdate | undefined => {
  const st = trip.stopTimes[index] as StopTime
  const bySequence = update.stopTimeUpdates.find((u) => u.stopSequence === st.sequence)
  if (bySequence !== undefined) return bySequence
  const visitsHere = trip.stopTimes.filter((s) => s.stopId === st.stopId).length
  return visitsHere === 1
    ? update.stopTimeUpdates.find((u) => u.stopSequence === undefined && u.stopId === st.stopId)
    : undefined
}

/** Position of an update within the trip, or -1 when it can't be placed */
const indexOfUpdate = (trip: Trip, u: StopTimeUpdate): number =>
  u.stopSequence !== undefined
    ? trip.stopTimes.findIndex((st) => st.sequence === u.stopSequence)
    : trip.stopTimes.filter((st) => st.stopId === u.stopId).length === 1
    ? trip.stopTimes.findIndex((st) => st.stopId === u.stopId)
    : -1

/** Delay an update states for its own stop, deriving it from an absolute time if needed */
const delayOf = (
  event: StopTimeEvent | undefined,
  scheduledAt: Instant
): number | undefined =>
  event?.delay ?? (event?.time !== undefined ? Math.round((event.time * 1000 - scheduledAt) / 1000) : undefined)

/**
 * The prediction for one event of one trip instance.
 *
 * `kind` picks the arrival or the departure at that call; a stop update with
 * only the other event falls back to it, as the reference allows.
 */
export const predict = (
  feed: Feed,
  snapshot: Snapshot,
  trip: Trip,
  serviceDate: ServiceDate,
  index: number,
  kind: "arrival" | "departure"
): Prediction => {
  const update = updateFor(feed, snapshot, trip, serviceDate)
  if (update === undefined) return SCHEDULED
  if (update.canceled) return { state: "canceled" }

  const scheduledAt = (i: number, k: "arrival" | "departure"): Instant => {
    const st = trip.stopTimes[i] as StopTime
    return Time.instantOf(serviceDate, k === "arrival" ? st.arrival : st.departure, feed.timeZone)
  }
  const scheduled = scheduledAt(index, kind)
  const resolved = (delaySeconds: number, predictedAt: Instant): Prediction => ({
    state: statusOf(delaySeconds),
    delaySeconds,
    predictedAt
  })

  const own = ownUpdate(trip, index, update)
  if (own !== undefined) {
    if (own.relationship === "skipped") return { state: "skipped" }
    if (own.relationship === "no_data") return SCHEDULED
    const event = kind === "arrival" ? own.arrival ?? own.departure : own.departure ?? own.arrival
    if (event?.time !== undefined) {
      const predictedAt = Time.instantFromMillis(event.time * 1000)
      return resolved(event.delay ?? Math.round((predictedAt - scheduled) / 1000), predictedAt)
    }
    if (event?.delay !== undefined) {
      return resolved(event.delay, Time.instantFromMillis(scheduled + event.delay * 1000))
    }
  }

  // Inherit from the closest earlier stop with an update
  const earlier = update.stopTimeUpdates
    .map((u) => ({ u, i: indexOfUpdate(trip, u) }))
    .filter(({ i }) => i !== -1 && i < index)
    .sort((a, b) => b.i - a.i)[0]
  if (earlier !== undefined) {
    if (earlier.u.relationship === "no_data") return SCHEDULED
    // A skipped stop carries no timing; keep looking past it would guess, so fall through to trip delay
    if (earlier.u.relationship === "scheduled") {
      const event = earlier.u.departure ?? earlier.u.arrival
      const kindThere = earlier.u.departure !== undefined ? "departure" : "arrival"
      const delay = delayOf(event, scheduledAt(earlier.i, kindThere))
      if (delay !== undefined) return resolved(delay, Time.instantFromMillis(scheduled + delay * 1000))
    }
  }

  if (update.delay !== undefined) {
    return resolved(update.delay, Time.instantFromMillis(scheduled + update.delay * 1000))
  }
  return SCHEDULED
}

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
  const slack = UNDATED_MATCH_HOURS * 3600 * 1000
  return [today, Time.addDays(today, -1)].find((date) => {
    if (!runsOn(feed, trip, date)) return false
    const { end, start } = tripSpan(feed, trip, date)
    return at >= start - slack && at <= end + slack
  })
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

/**
 * Every train with a fresh position in the snapshot, matched to its trip and
 * service date. Positions for unknown trips, for trips that do not run on the
 * reported date, older than `maxAgeMs`, or still reporting under a trip that
 * reached its last stop long ago (by Metra's prediction, else the schedule) are left out.
 */
/** The first stop from `index` on that the train will actually make: Metra may say it is skipping some */
const nextCall = (feed: Feed, snapshot: Snapshot, trip: Trip, serviceDate: ServiceDate, index: number): number => {
  const calling = trip.stopTimes.findIndex(
    (_, i) => i >= index && predict(feed, snapshot, trip, serviceDate, i, "arrival").state !== "skipped"
  )
  return calling === -1 ? index : calling
}

export const vehiclesInService = (
  feed: Feed,
  snapshot: Snapshot,
  maxAgeMs: number = VEHICLE_MAX_AGE_MS
): ReadonlyArray<VehicleInService> =>
  [...snapshot.vehicles].flatMap(([tripId, positions]) => {
    const trip = feed.tripsById.get(tripId)
    if (trip === undefined) return []
    return positions.flatMap((vehicle) => {
      if (snapshot.fetchedAt - vehicle.timestamp > maxAgeMs) return []
      const serviceDate = vehicle.startDate ?? inferServiceDate(feed, trip, snapshot.fetchedAt)
      if (serviceDate === undefined || !runsOn(feed, trip, serviceDate)) return []
      if (finishedLongAgo(feed, trip, serviceDate, snapshot, vehicle.timestamp)) return []
      const heading = stopIndexOf(feed, trip, serviceDate, vehicle)
      return [{ vehicle, trip, serviceDate, stopIndex: heading === undefined ? undefined : nextCall(feed, snapshot, trip, serviceDate, heading) }]
    })
  })

/** How long before a window a late train can be scheduled and still come in it */
export const LATE_LOOKBACK_MS = 2 * 60 * 60 * 1000

/** A window reaching back far enough to catch late trains still to come in it */
export const widenForLateTrains = (window: Window): Window => ({
  from: Time.instantFromMillis(window.from - LATE_LOOKBACK_MS),
  to: window.to
})

/** When an event is expected: its prediction if there is one, otherwise its schedule */
export const expectedAt = (prediction: Prediction, scheduled: Instant): Instant =>
  "predictedAt" in prediction ? prediction.predictedAt : scheduled

/**
 * Stop events by when they'll actually happen. A train scheduled before the
 * window but running late into it is included; one predicted to have gone
 * already is not. Ordered by expected time.
 */
export const liveStopEvents = (
  feed: Feed,
  snapshot: Snapshot,
  scheduled: (query: EventQuery) => ReadonlyArray<StopEvent>,
  query: EventQuery,
  kind: "arrival" | "departure"
): ReadonlyArray<StopEvent> =>
  scheduled({ ...query, window: widenForLateTrains(query.window), limit: Number.POSITIVE_INFINITY })
    .map((event) => ({
      event,
      at: expectedAt(predict(feed, snapshot, event.trip, event.serviceDate, event.index, kind), event.at)
    }))
    .filter(({ at }) => inWindow(query.window, at))
    .sort((a, b) => a.at - b.at || a.event.at - b.event.at)
    .slice(0, query.limit)
    .map(({ event }) => event)
