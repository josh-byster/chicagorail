/**
 * Pure conversions from domain values to the wire format in Model.ts.
 */
import type { Queries, Realtime, StopId, Timetable } from "@chicagorail/transit"
import { metraAliases } from "./Aliases.ts"
import { Alerts, Feed as F, Time } from "@chicagorail/transit"
import { Option } from "effect"
import type * as Model from "./Model.ts"

type Wire<S extends { readonly Type: unknown }> = S["Type"]

const nullable = <A>(a: A | undefined): A | null => (a === undefined ? null : a)

const BOARDING = ["regular", "none", "phone_agency", "coordinate_with_driver"] as const
export const boarding = (type: number): Wire<typeof Model.BoardingRule> => BOARDING[type] ?? "regular"

const WHEELCHAIR = ["unknown", "accessible", "not_accessible"] as const

const direction = (d: number | undefined): 0 | 1 | null => (d === 0 || d === 1 ? d : null)

export const routeRef = (r: F.Route): Wire<typeof Model.RouteRef> => ({
  route_id: r.id,
  name: r.longName ?? r.shortName ?? r.id,
  short_name: nullable(r.shortName),
  long_name: nullable(r.longName),
  color: nullable(r.color),
  text_color: nullable(r.textColor)
})

export const route = (r: F.Route): Wire<typeof Model.Route> => ({
  ...routeRef(r),
  description: nullable(r.description),
  type: r.type,
  url: nullable(r.url)
})

export const stopRef = (s: F.Stop): Wire<typeof Model.StopRef> => ({ stop_id: s.id, name: s.name })

/** A stop the feed guarantees exists (referential integrity is checked at build) */
const stopById = (feed: F.Feed, id: StopId): F.Stop => feed.stopsById.get(id) as F.Stop
const routeOf = (feed: F.Feed, trip: F.Trip): F.Route => feed.routesById.get(trip.routeId) as F.Route

export const stopRefById = (feed: F.Feed, id: StopId) => stopRef(stopById(feed, id))

export const stop = (feed: F.Feed, s: F.Stop): Wire<typeof Model.Stop> => ({
  stop_id: s.id,
  name: s.name,
  also_known_as: metraAliases.get(s.id) ?? [],
  description: nullable(s.description),
  lat: s.lat,
  lon: s.lon,
  zone_id: nullable(s.zoneId),
  url: nullable(s.url),
  wheelchair_boarding: WHEELCHAIR[s.wheelchairBoarding] ?? "unknown",
  route_ids: feed.routes.filter((r) => feed.routesByStop.get(s.id)?.has(r.id) === true).map((r) => r.id)
})

const COMMUTER_RAIL = 2

/** Metra's direction_id 1 runs toward downtown Chicago. The L's lines run through it, so theirs says nothing. */
const towardDowntown = (feed: F.Feed, trip: F.Trip) => {
  if (routeOf(feed, trip).type !== COMMUTER_RAIL) return null
  return trip.directionId === 1 ? "inbound" : trip.directionId === 0 ? "outbound" : null
}

/** `from`: the stop it's asked about, which can have a destination of its own */
export const tripRef = (feed: F.Feed, trip: F.Trip, from?: F.StopTime): Wire<typeof Model.TripRef> => {
  const destination = stopRefById(feed, (trip.stopTimes[trip.stopTimes.length - 1] as F.StopTime).stopId)
  return {
    trip_id: trip.id,
    route_id: trip.routeId,
    headsign: (from ?? trip.stopTimes[0])?.headsign ?? trip.headsign ?? destination.name,
    short_name: nullable(F.trainNumber(trip)),
    direction_id: direction(trip.directionId),
    direction: towardDowntown(feed, trip),
    origin: stopRefById(feed, (trip.stopTimes[0] as F.StopTime).stopId),
    destination
  }
}

export const realtime = (prediction: Realtime.Prediction, feed: F.Feed): Wire<typeof Model.Realtime> =>
  prediction.state === "scheduled" || prediction.state === "canceled" || prediction.state === "skipped"
    ? { state: prediction.state, delay_seconds: null, predicted: null }
    : {
      state: prediction.state,
      delay_seconds: Math.round(prediction.delaySeconds),
      predicted: Time.formatInstant(prediction.predictedAt, feed.timeZone)
    }

/** `fetchedAt` is none when realtime is unavailable */
export const realtimeStatus = (
  feed: F.Feed,
  configured: boolean,
  fetchedAt: Option.Option<Time.Instant>
): Wire<typeof Model.RealtimeStatus> => ({
  configured,
  available: Option.isSome(fetchedAt),
  fetched_at: Option.getOrNull(Option.map(fetchedAt, (at) => Time.formatInstant(at, feed.timeZone)))
})

export const scheduleEnd = (feed: F.Feed, now: Time.Instant): Wire<typeof Model.ScheduleEnd> => ({
  last_day: feed.validity.end,
  days_left: Time.daysBetween(Time.localDateOf(now, feed.timeZone), feed.validity.end)
})

const liveTime = (feed: F.Feed, time: Timetable.LiveTime) => ({
  scheduled: Time.formatInstant(time.scheduled, feed.timeZone),
  realtime: realtime(time.prediction, feed)
})

const call = (feed: F.Feed, c: Timetable.LiveCall): Wire<typeof Model.TimedCall> => ({
  stop_sequence: c.stopTime.sequence,
  ...liveTime(feed, c.time)
})

const boardingRules = (st: F.StopTime) => ({ pickup: boarding(st.pickupType), drop_off: boarding(st.dropOffType) })

const train = (
  feed: F.Feed,
  t: { readonly trip: F.Trip; readonly serviceDate: Time.ServiceDate },
  from?: F.StopTime
) => ({
  trip: tripRef(feed, t.trip, from),
  route: routeRef(routeOf(feed, t.trip)),
  service_date: t.serviceDate
})

const position = (feed: F.Feed, v: Realtime.VehiclePosition): Wire<typeof Model.VehiclePosition> => ({
  lat: v.latitude,
  lon: v.longitude,
  bearing: nullable(v.bearing),
  current_stop_sequence: nullable(v.currentStopSequence),
  current_status: nullable(v.currentStatus),
  measured_at: Time.formatInstant(v.timestamp, feed.timeZone)
})

export const alert = (a: Realtime.Alert): Wire<typeof Model.Alert> => ({
  id: a.id,
  title: a.title,
  text: a.text,
  url: nullable(a.url)
})

export const serviceAlert = (feed: F.Feed, a: Realtime.Alert): Wire<typeof Model.ServiceAlert> => ({
  ...alert(a),
  about_train: Alerts.namesTrain(a),
  routes: feed.routes.filter((r) => a.routeIds.includes(r.id)).map(routeRef)
})

export const stopEvent = (feed: F.Feed, e: Timetable.StopEvent): Wire<typeof Model.StopEvent> => ({
  ...train(feed, e, e.stopTime),
  alerts: e.alerts.map(alert),
  ...call(feed, e),
  ...boardingRules(e.stopTime)
})

export const directTrip = (feed: F.Feed, t: Timetable.DirectTrip): Wire<typeof Model.DirectTrip> => ({
  ...train(feed, t, t.departure.stopTime),
  alerts: t.alerts.map(alert),
  departure: call(feed, t.departure),
  arrival: call(feed, t.arrival),
  scheduled_duration_seconds: Math.round((t.arrival.time.scheduled - t.departure.time.scheduled) / 1000),
  stops_between: t.stopsBetween
})

const progress = (p: Timetable.Progress): Wire<typeof Model.Progress> =>
  p.state === "running"
    ? { state: p.state, stop_index: p.stopIndex, source: p.source }
    : { state: p.state, stop_index: null, source: null }

export const trainRun = (
  feed: F.Feed,
  run: Timetable.TrainRun
): Omit<Wire<typeof Model.TripInstanceResponse>, "realtime" | "generated_at"> => ({
  ...train(feed, run),
  canceled: run.canceled,
  alerts: run.alerts.map(alert),
  line_alerts: run.lineAlerts.map(alert),
  calls: run.calls.map((c) => ({
    stop: stopRefById(feed, c.stopTime.stopId),
    stop_sequence: c.stopTime.sequence,
    arrival: liveTime(feed, c.arrival),
    departure: liveTime(feed, c.departure),
    time: liveTime(feed, c.time),
    ...boardingRules(c.stopTime)
  })),
  vehicle: run.vehicle === undefined ? null : position(feed, run.vehicle.vehicle),
  stop_index: nullable(run.vehicle?.stopIndex),
  progress: progress(run.progress)
})

export const runningTrain = (feed: F.Feed, t: Timetable.RunningTrain): Wire<typeof Model.VehicleInService> => ({
  // A train that goes out and back says where it's going from here
  ...train(feed, t, t.next?.stopTime),
  position: position(feed, t.vehicle),
  stop: t.next === undefined ? null : stopRefById(feed, t.next.stopTime.stopId),
  realtime: realtime(t.next?.time.prediction ?? { state: "scheduled" }, feed),
  stop_arrival: t.next === undefined ? null : call(feed, t.next),
  stop_index: nullable(t.next?.index),
  stop_count: t.trip.stopTimes.length,
  origin_departure: call(feed, t.origin),
  destination_arrival: call(feed, t.destination)
})

export const pattern = (feed: F.Feed, p: Queries.Pattern): Wire<typeof Model.Pattern> => ({
  direction_id: direction(p.directionId),
  headsign: nullable(p.headsign),
  trip_count: p.tripCount,
  stops: p.stopIds.map((id) => stopRefById(feed, id))
})
