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
 *   stop that has one, across skipped stops, but not past one that said
 *   NO_DATA. Failing that it gets the trip-level delay.
 */
import type { Feed, StopTime, Trip } from "./Feed.ts"
import type { RouteId, StopId, TripId } from "./Ids.ts"
import * as Time from "./Time.ts"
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

/** Something Metra says about a line, station or train, in words */
export interface Alert {
  readonly id: string
  readonly title: string
  readonly text: string
  readonly url?: string | undefined
  /** When it applies; always, when empty */
  readonly activePeriods: ReadonlyArray<{ readonly from?: Instant | undefined; readonly to?: Instant | undefined }>
  readonly routeIds: ReadonlyArray<RouteId>
  readonly stopIds: ReadonlyArray<StopId>
  readonly tripIds: ReadonlyArray<TripId>
}

export interface Snapshot {
  readonly fetchedAt: Instant
  readonly tripUpdates: ReadonlyMap<TripId, ReadonlyArray<TripUpdate>>
  readonly vehicles: ReadonlyMap<TripId, ReadonlyArray<VehiclePosition>>
  readonly alerts: ReadonlyArray<Alert>
}

export const emptySnapshot = (fetchedAt: Instant): Snapshot => ({
  fetchedAt,
  tripUpdates: new Map(),
  vehicles: new Map(),
  alerts: []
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

/** Whether something undated in a feed produced at `at` can be about this run */
export const couldBeRunning = (feed: Feed, trip: Trip, serviceDate: ServiceDate, at: Instant): boolean => {
  const { end, start } = tripSpan(feed, trip, serviceDate)
  const slack = UNDATED_MATCH_HOURS * 3600 * 1000
  return at >= start - slack && at <= end + slack
}

/** The trip update that applies to one trip instance, if any */
export const updateFor = (
  feed: Feed,
  snapshot: Snapshot,
  trip: Trip,
  serviceDate: ServiceDate
): TripUpdate | undefined => {
  const updates = snapshot.tripUpdates.get(trip.id) ?? []
  return updates.find((u) => u.startDate === serviceDate) ??
    (couldBeRunning(feed, trip, serviceDate, snapshot.fetchedAt)
      ? updates.find((u) => u.startDate === undefined)
      : undefined)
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

/** Delay an event states, deriving it from an absolute time if needed. `scheduledAt` is that same event's schedule. */
const delayOf = (event: StopTimeEvent, scheduledAt: Instant): number | undefined =>
  event.delay ?? (event.time !== undefined ? Math.round((event.time * 1000 - scheduledAt) / 1000) : undefined)

/**
 * The prediction for one event of one trip instance.
 *
 * `kind` picks the arrival or the departure at that call; a stop update with
 * only the other event falls back to that event's delay, as the reference allows.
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
  const delayed = (seconds: number) => resolved(seconds, Time.instantFromMillis(scheduled + seconds * 1000))
  /** How late an update says its own stop is, by the event asked for or else the other one */
  const delayAt = (u: StopTimeUpdate, i: number, prefer: "arrival" | "departure"): number | undefined => {
    const used = u[prefer] !== undefined ? prefer : prefer === "arrival" ? "departure" : "arrival"
    const event = u[used]
    return event === undefined ? undefined : delayOf(event, scheduledAt(i, used))
  }

  const own = ownUpdate(trip, index, update)
  if (own !== undefined) {
    if (own.relationship === "skipped") return { state: "skipped" }
    if (own.relationship === "no_data") return SCHEDULED
    const event = own[kind]
    if (event?.time !== undefined) {
      const predictedAt = Time.instantFromMillis(event.time * 1000)
      return resolved(delayOf(event, scheduled) ?? 0, predictedAt)
    }
    const delay = delayAt(own, index, kind)
    if (delay !== undefined) return delayed(delay)
  }

  // Inherit from the closest earlier stop that says how late it is. The
  // reference carries a delay over skipped stops, and ends it at NO_DATA.
  const earlier = update.stopTimeUpdates
    .map((u) => ({ u, i: indexOfUpdate(trip, u) }))
    .filter(({ i }) => i !== -1 && i < index)
    .sort((a, b) => b.i - a.i)
  for (const { i, u } of earlier) {
    if (u.relationship === "no_data") return SCHEDULED
    const delay = u.relationship === "skipped" ? undefined : delayAt(u, i, "departure")
    if (delay !== undefined) return delayed(delay)
  }

  return update.delay === undefined ? SCHEDULED : delayed(update.delay)
}

/** A train that's still coming is due no sooner than this, so it isn't taken for gone before the next answer */
export const DUE_MS = 30 * 1000

/** How long after a train says where it is it's taken to be there still. Metra's positions are up to about 90 seconds old. */
export const STILL_THERE_MS = 2 * 60 * 1000

/**
 * The prediction for the stop a train was at or heading to when it said where
 * it is, at `seenAt`. It hadn't gone from here then, so it's no earlier than
 * that; and until that's old news it's still due, whatever time has passed.
 *
 * Metra stops predicting a stop when its train is all but there, just when
 * riders at it look: then it's as late there as at the next stop.
 */
export const predictWhereItIs = (
  feed: Feed,
  snapshot: Snapshot,
  trip: Trip,
  serviceDate: ServiceDate,
  index: number,
  kind: "arrival" | "departure",
  { now, seenAt }: { readonly now: Instant; readonly seenAt: Instant }
): Prediction => {
  const own = predict(feed, snapshot, trip, serviceDate, index, kind)
  const update = updateFor(feed, snapshot, trip, serviceDate)
  const untold = own.state === "scheduled" && update !== undefined && ownUpdate(trip, index, update) === undefined
  const next = untold
    ? trip.stopTimes
      .map((_, i) => i > index ? predict(feed, snapshot, trip, serviceDate, i, "arrival") : SCHEDULED)
      .find((p, i) => i > index && p.state !== "skipped")
    : undefined
  const live = next !== undefined && "delaySeconds" in next ? next : own
  if (!("delaySeconds" in live)) return own
  const scheduled = Time.instantOf(serviceDate, (trip.stopTimes[index] as StopTime)[kind], feed.timeZone)
  const soonest = now - seenAt <= STILL_THERE_MS ? now + DUE_MS : seenAt
  const delaySeconds = Math.max(live.delaySeconds, Math.round((soonest - scheduled) / 1000))
  return {
    state: statusOf(delaySeconds),
    delaySeconds,
    predictedAt: Time.instantFromMillis(scheduled + delaySeconds * 1000)
  }
}

/** When an event is expected: its prediction if there is one, otherwise its schedule */
export const expectedAt = (prediction: Prediction, scheduled: Instant): Instant =>
  "predictedAt" in prediction ? prediction.predictedAt : scheduled
