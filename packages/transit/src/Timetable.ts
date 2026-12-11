/**
 * The live timetable: the schedule and a realtime snapshot as one thing.
 *
 * Every answer already carries how it is running, and is ordered and filtered
 * by when things are expected rather than when they were scheduled. Callers
 * never match updates to trips themselves.
 */
import { Result } from "effect"
import type { Feed, StopTime, Trip } from "./Feed.ts"
import { runsOn } from "./Feed.ts"
import type { RouteId, StopId, TripId } from "./Ids.ts"
import * as Alerts from "./Alerts.ts"
import * as Positions from "./Positions.ts"
import * as Queries from "./Queries.ts"
import * as Realtime from "./Realtime.ts"
import * as Time from "./Time.ts"
import type { Instant, ServiceDate } from "./Time.ts"

export interface Timetable {
  readonly feed: Feed
  /** Empty when realtime is unavailable, so everything comes out "scheduled" */
  readonly snapshot: Realtime.Snapshot
}

type Kind = "arrival" | "departure"

/** A scheduled moment and how it is actually running */
export interface LiveTime {
  readonly scheduled: Instant
  readonly prediction: Realtime.Prediction
}

/** A train's arrival at, or departure from, one of its stops */
export interface LiveCall {
  readonly stopTime: StopTime
  readonly time: LiveTime
}

/** When it is expected: its prediction if there is one, otherwise its schedule */
export const expected = (time: LiveTime): Instant => Realtime.expectedAt(time.prediction, time.scheduled)

const callAt = (
  { feed, snapshot }: Timetable,
  trip: Trip,
  serviceDate: ServiceDate,
  index: number,
  kind: Kind
): LiveCall => {
  const stopTime = trip.stopTimes[index] as StopTime
  return {
    stopTime,
    time: {
      scheduled: Time.instantOf(serviceDate, stopTime[kind], feed.timeZone),
      prediction: Realtime.predict(feed, snapshot, trip, serviceDate, index, kind)
    }
  }
}

/** Which trains are meant: those expected in a window, and perhaps none of a later service day's */
export interface When {
  readonly window: Queries.Window
  readonly through?: ServiceDate | undefined
}

/**
 * A day as riders mean it: what is still to come if that's today, else from
 * midnight, until its last train is in. So it starts with the night before's
 * trains, has its own that run past midnight, and none of the next day's.
 */
export const serviceDay = (feed: Feed, date: ServiceDate, now: Instant): When => ({
  window: {
    from: date === Time.localDateOf(now, feed.timeZone) ? now : Time.midnightOf(date, feed.timeZone),
    to: Time.midnightOf(Time.addDays(date, 2), feed.timeZone)
  },
  through: date
})

/** How long before a window a late train can be scheduled and still come in it: later than any train runs */
const LATE_LOOKBACK_MS = 12 * 60 * 60 * 1000

/** A window reaching back far enough to catch late trains still to come in it */
const widen = (window: Queries.Window): Queries.Window => ({
  from: Time.instantFromMillis(window.from - LATE_LOOKBACK_MS),
  to: window.to
})

/** What is expected inside the window, in the order it will actually happen */
const asExpected = <A extends { readonly serviceDate: ServiceDate }>(
  items: ReadonlyArray<A>,
  timeOf: (a: A) => LiveTime,
  query: When & { readonly limit: number }
): ReadonlyArray<A> =>
  items
    .filter((item) => query.through === undefined || item.serviceDate <= query.through)
    .map((item) => ({ item, at: expected(timeOf(item)), scheduled: timeOf(item).scheduled }))
    .filter(({ at }) => Queries.inWindow(query.window, at))
    .sort((a, b) => a.at - b.at || a.scheduled - b.scheduled)
    .slice(0, query.limit)
    .map(({ item }) => item)

export interface StopEvent extends LiveCall {
  readonly trip: Trip
  readonly serviceDate: ServiceDate
  /** What Metra says about this train */
  readonly alerts: ReadonlyArray<Realtime.Alert>
}

/**
 * Trains a rider can board (departures) or get off (arrivals) at a stop. A
 * train running late into the window is included; one predicted to have gone
 * already is not.
 */
export const stopEvents = (
  timetable: Timetable,
  stopId: StopId,
  kind: Kind,
  query: When & { readonly routeId?: RouteId | undefined; readonly limit: number }
): ReadonlyArray<StopEvent> => {
  const scheduled = (kind === "departure" ? Queries.departures : Queries.arrivals)(timetable.feed, stopId, {
    window: widen(query.window),
    routeId: query.routeId,
    limit: Number.POSITIVE_INFINITY
  })
  return asExpected(
    scheduled.map(({ index, serviceDate, trip }) => ({
      trip,
      serviceDate,
      alerts: Alerts.forTrain(timetable.feed, timetable.snapshot, trip, serviceDate),
      ...callAt(timetable, trip, serviceDate, index, kind)
    })),
    (e) => e.time,
    query
  )
}

export interface DirectTrip {
  readonly trip: Trip
  readonly serviceDate: ServiceDate
  readonly departure: LiveCall
  readonly arrival: LiveCall
  readonly stopsBetween: number
  readonly alerts: ReadonlyArray<Realtime.Alert>
}

/** Direct trains (no transfers) expected to leave the origin in the window */
export const directTrips = (
  timetable: Timetable,
  origin: StopId,
  destination: StopId,
  query: When & { readonly limit: number }
): ReadonlyArray<DirectTrip> =>
  asExpected(
    Queries.directTrips(timetable.feed, origin, destination, {
      window: widen(query.window),
      limit: Number.POSITIVE_INFINITY
    }).map(({ fromIndex, serviceDate, toIndex, trip }) => ({
      trip,
      serviceDate,
      departure: callAt(timetable, trip, serviceDate, fromIndex, "departure"),
      arrival: callAt(timetable, trip, serviceDate, toIndex, "arrival"),
      stopsBetween: toIndex - fromIndex - 1,
      alerts: Alerts.forTrain(timetable.feed, timetable.snapshot, trip, serviceDate)
    })),
    (t) => t.departure.time,
    query
  )

/** One train on one service date, stop by stop */
export interface TrainRun {
  readonly trip: Trip
  readonly serviceDate: ServiceDate
  readonly canceled: boolean
  readonly calls: ReadonlyArray<{
    readonly stopTime: StopTime
    readonly arrival: LiveTime
    readonly departure: LiveTime
  }>
  /** Where it is, if it is out there reporting; `stopIndex` is into `calls` */
  readonly vehicle: Positions.VehicleInService | undefined
  readonly alerts: ReadonlyArray<Realtime.Alert>
}

export const trainRun = (
  timetable: Timetable,
  tripId: TripId,
  serviceDate: ServiceDate
): Result.Result<TrainRun, Queries.TripNotFound | Queries.TripNotRunning> => {
  const { feed, snapshot } = timetable
  return Result.map(Queries.tripInstance(feed, tripId, serviceDate), ({ calls, trip }) => ({
    trip,
    serviceDate,
    canceled: Realtime.updateFor(feed, snapshot, trip, serviceDate)?.canceled === true,
    calls: calls.map(({ index, stopTime }) => ({
      stopTime,
      arrival: callAt(timetable, trip, serviceDate, index, "arrival").time,
      departure: callAt(timetable, trip, serviceDate, index, "departure").time
    })),
    vehicle: Positions.vehicleFor(feed, snapshot, trip, serviceDate),
    alerts: Alerts.forTrain(feed, snapshot, trip, serviceDate)
  }))
}

/**
 * The run meant by a trip id alone. Most trips run every weekday, so just after
 * midnight both last night's and tonight's exist: the one still out wins, until
 * it is expected at its last stop. Otherwise today's, else yesterday's.
 */
export const currentTrainRun = (
  timetable: Timetable,
  tripId: TripId,
  at: Instant
): Result.Result<TrainRun, Queries.TripNotFound | Queries.TripNotRunning> => {
  const { feed } = timetable
  const today = Time.localDateOf(at, feed.timeZone)
  const yesterday = Time.addDays(today, -1)
  const trip = feed.tripsById.get(tripId)
  const ranYesterday = trip !== undefined && runsOn(feed, trip, yesterday)
  const runsToday = trip !== undefined && runsOn(feed, trip, today)
  const stillOut = ranYesterday &&
    expected(callAt(timetable, trip, yesterday, trip.stopTimes.length - 1, "arrival").time) >= at
  return trainRun(timetable, tripId, stillOut || (ranYesterday && !runsToday) ? yesterday : today)
}

/** A train reporting its position right now */
export interface RunningTrain {
  readonly trip: Trip
  readonly serviceDate: ServiceDate
  readonly vehicle: Realtime.VehiclePosition
  /** The stop it is at or heading to */
  readonly next: (LiveCall & { readonly index: number }) | undefined
  readonly origin: LiveCall
  readonly destination: LiveCall
}

export const runningTrains = (timetable: Timetable): ReadonlyArray<RunningTrain> =>
  Positions.vehiclesInService(timetable.feed, timetable.snapshot).map(({ serviceDate, stopIndex, trip, vehicle }) => ({
    trip,
    serviceDate,
    vehicle,
    next: stopIndex === undefined
      ? undefined
      : { index: stopIndex, ...callAt(timetable, trip, serviceDate, stopIndex, "arrival") },
    origin: callAt(timetable, trip, serviceDate, 0, "departure"),
    destination: callAt(timetable, trip, serviceDate, trip.stopTimes.length - 1, "arrival")
  }))
