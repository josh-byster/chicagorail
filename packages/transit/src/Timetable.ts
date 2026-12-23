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
  /** The moment it's asked about */
  readonly now: Instant
  /** Empty when realtime is unavailable, so everything comes out "scheduled" */
  readonly snapshot: Realtime.Snapshot
  /** Trips to leave out of lists of trains to catch, because no train is making them */
  readonly notRunning?: ((trip: Trip, serviceDate: ServiceDate) => boolean) | undefined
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

/**
 * The calls of one train on one day, each with how it is running. The stop it
 * says it's at or heading to goes by that too, so every list and the train
 * itself give the same time there.
 */
const callsOf = (
  { feed, now, snapshot }: Timetable,
  trip: Trip,
  serviceDate: ServiceDate,
  vehicle = Positions.vehicleFor(feed, snapshot, trip, serviceDate)
) =>
(index: number, kind: Kind): LiveCall => {
  const stopTime = trip.stopTimes[index] as StopTime
  return {
    stopTime,
    time: {
      scheduled: Time.instantOf(serviceDate, stopTime[kind], feed.timeZone),
      prediction: vehicle !== undefined && index === vehicle.stopIndex
        ? Realtime.predictWhereItIs(feed, snapshot, trip, serviceDate, index, kind, { now, seenAt: vehicle.vehicle.timestamp })
        : Realtime.predict(feed, snapshot, trip, serviceDate, index, kind)
    }
  }
}

/** Which trains are meant: those expected in a window, and perhaps none of a later service day's */
export interface When {
  readonly window: Queries.Window
  readonly through?: ServiceDate | undefined
  /** The service day alerts must be about; by default the one the window starts in */
  readonly alertsFor?: ServiceDate | undefined
}

/**
 * A day as riders mean it: what is still to come if that's today, else from
 * midnight, until its last train is in. So it starts with the night before's
 * trains, has its own that run past midnight, and none of the next day's.
 */
export const serviceDay = (feed: Feed, date: ServiceDate, now: Instant): When => {
  const isToday = date === Time.localDateOf(now, feed.timeZone)
  return {
    window: {
      from: isToday ? now : Time.midnightOf(date, feed.timeZone),
      to: Time.midnightOf(Time.addDays(date, 2), feed.timeZone)
    },
    through: date,
    // Just after midnight, what's out there today is still the night before's
    alertsFor: isToday ? Alerts.serviceDayAt(feed, now) : date
  }
}

/** How long before a window a late train can be scheduled and still come in it: later than any train runs */
const LATE_LOOKBACK_MS = 12 * 60 * 60 * 1000

/** How long after a window an early train can be scheduled and still come in it */
const EARLY_LOOKAHEAD_MS = 60 * 60 * 1000

/** A window reaching far enough either way to catch late and early trains expected in it */
const widen = (window: Queries.Window): Queries.Window => ({
  from: Time.instantFromMillis(window.from - LATE_LOOKBACK_MS),
  to: Time.instantFromMillis(window.to + EARLY_LOOKAHEAD_MS)
})

/** What is expected inside the window, in the order it will actually happen */
const asExpected = <A extends { readonly trip: Trip; readonly serviceDate: ServiceDate }>(
  { notRunning }: Timetable,
  items: ReadonlyArray<A>,
  timeOf: (a: A) => LiveTime,
  query: When & { readonly limit: number }
): ReadonlyArray<A> =>
  items
    .filter((item) => query.through === undefined || item.serviceDate <= query.through)
    .map((item) => ({ item, at: expected(timeOf(item)), scheduled: timeOf(item).scheduled }))
    .filter(({ at, item }) => Queries.inWindow(query.window, at) && notRunning?.(item.trip, item.serviceDate) !== true)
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
  const alertsOf = Alerts.forTrains(timetable.feed, timetable.snapshot)
  return asExpected(
    timetable,
    scheduled.map(({ index, serviceDate, trip }) => ({
      trip,
      serviceDate,
      alerts: alertsOf(trip, serviceDate),
      ...callsOf(timetable, trip, serviceDate)(index, kind)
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
): ReadonlyArray<DirectTrip> => {
  const alertsOf = Alerts.forTrains(timetable.feed, timetable.snapshot)
  return asExpected(
    timetable,
    Queries.directTrips(timetable.feed, origin, destination, {
      window: widen(query.window),
      limit: Number.POSITIVE_INFINITY
    }).map(({ fromIndex, serviceDate, toIndex, trip }) => {
      const callAt = callsOf(timetable, trip, serviceDate)
      return {
        trip,
        serviceDate,
        departure: callAt(fromIndex, "departure"),
        arrival: callAt(toIndex, "arrival"),
        stopsBetween: toIndex - fromIndex - 1,
        alerts: alertsOf(trip, serviceDate)
      }
    }),
    (t) => t.departure.time,
    query
  )
}

/** One stop of a train run */
export interface RunCall {
  readonly stopTime: StopTime
  readonly arrival: LiveTime
  readonly departure: LiveTime
  /** The moment riders mean by "at this stop": leaving it if it's the first, else reaching it */
  readonly time: LiveTime
}

/**
 * Where a train is along its run. Where it says it is wins; otherwise the
 * clock, by when things are expected, not when they were scheduled. Either way
 * it is never heading for a stop Metra says it skips.
 */
export type Progress =
  | { readonly state: "canceled" }
  | { readonly state: "not_started" }
  | {
    readonly state: "running"
    /** Into `calls`: the stop it's at or heading to */
    readonly stopIndex: number
    /** "reported": from where Metra says it is; "schedule": from the clock */
    readonly source: "reported" | "schedule"
  }
  | { readonly state: "finished" }

const isOff = (time: LiveTime): boolean => time.prediction.state === "canceled" || time.prediction.state === "skipped"

const progressOf = (
  canceled: boolean,
  calls: ReadonlyArray<RunCall>,
  vehicle: Positions.VehicleInService | undefined,
  at: Instant
): Progress => {
  const origin = calls[0]
  if (canceled || origin === undefined) return { state: "canceled" }
  if (vehicle?.stopIndex !== undefined) return { state: "running", stopIndex: vehicle.stopIndex, source: "reported" }
  const stopIndex = calls.findIndex((c) => !isOff(c.time) && expected(c.time) >= at)
  if (stopIndex === -1) return { state: "finished" }
  if (at < expected(origin.time)) return { state: "not_started" }
  return { state: "running", stopIndex, source: "schedule" }
}

/** One train on one service date, stop by stop, as it stands at a moment */
export interface TrainRun {
  readonly trip: Trip
  readonly serviceDate: ServiceDate
  readonly canceled: boolean
  readonly calls: ReadonlyArray<RunCall>
  /** Where it is, if it is out there reporting; `stopIndex` is into `calls` */
  readonly vehicle: Positions.VehicleInService | undefined
  readonly progress: Progress
  /** What Metra says about this train */
  readonly alerts: ReadonlyArray<Realtime.Alert>
  /** What Metra says about its line or its stations */
  readonly lineAlerts: ReadonlyArray<Realtime.Alert>
}

export const trainRun = (
  timetable: Timetable,
  tripId: TripId,
  serviceDate: ServiceDate
): Result.Result<TrainRun, Queries.TripNotFound | Queries.TripNotRunning> => {
  const { feed, now, snapshot } = timetable
  return Result.map(Queries.tripInstance(feed, tripId, serviceDate), ({ calls: stops, trip }) => {
    const canceled = Realtime.updateFor(feed, snapshot, trip, serviceDate)?.canceled === true
    const vehicle = Positions.vehicleFor(feed, snapshot, trip, serviceDate)
    const callAt = callsOf(timetable, trip, serviceDate, vehicle)
    const calls = stops.map(({ index, stopTime }): RunCall => {
      const arrival = callAt(index, "arrival").time
      const departure = callAt(index, "departure").time
      return { stopTime, arrival, departure, time: index === 0 ? departure : arrival }
    })
    return {
      trip,
      serviceDate,
      canceled,
      calls,
      vehicle,
      progress: progressOf(canceled, calls, vehicle, now),
      alerts: Alerts.forTrains(feed, snapshot)(trip, serviceDate),
      lineAlerts: Alerts.forLines(
        feed,
        snapshot,
        { routeIds: new Set([trip.routeId]), stopIds: calls.map((c) => c.stopTime.stopId) },
        serviceDate
      )
    }
  })
}

/**
 * What Metra says about the lines and stations of an answer about these
 * stations: none unless the trains asked about are today's.
 */
export const lineAlerts = (
  { feed, snapshot }: Timetable,
  stopIds: ReadonlyArray<StopId>,
  when: When
): ReadonlyArray<Realtime.Alert> =>
  Alerts.forStations(feed, snapshot, stopIds, when.alertsFor ?? Alerts.serviceDayAt(feed, when.window.from))

/**
 * The run meant by a trip id alone. Most trips run every weekday, so just after
 * midnight both last night's and tonight's exist: the one still out wins, until
 * it is expected at its last stop. Otherwise today's, else yesterday's.
 */
export const currentTrainRun = (
  timetable: Timetable,
  tripId: TripId
): Result.Result<TrainRun, Queries.TripNotFound | Queries.TripNotRunning> => {
  const { feed, now } = timetable
  const today = Time.localDateOf(now, feed.timeZone)
  const yesterday = Time.addDays(today, -1)
  const trip = feed.tripsById.get(tripId)
  const ranYesterday = trip !== undefined && runsOn(feed, trip, yesterday)
  const runsToday = trip !== undefined && runsOn(feed, trip, today)
  const stillOut = ranYesterday &&
    expected(callsOf(timetable, trip, yesterday)(trip.stopTimes.length - 1, "arrival").time) >= now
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
  Positions.vehiclesInService(timetable.feed, timetable.snapshot).map((running) => {
    const { serviceDate, stopIndex, trip, vehicle } = running
    const callAt = callsOf(timetable, trip, serviceDate, running)
    return {
      trip,
      serviceDate,
      vehicle,
      next: stopIndex === undefined ? undefined : { index: stopIndex, ...callAt(stopIndex, "arrival") },
      origin: callAt(0, "departure"),
      destination: callAt(trip.stopTimes.length - 1, "arrival")
    }
  })
