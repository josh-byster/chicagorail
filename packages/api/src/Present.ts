/**
 * Pure conversions from domain values to the wire format in Model.ts.
 */
import type { Feed as F, Queries, StopId } from "@chicagorail/transit"
import { metraAliases } from "./Aliases.ts"
import { Realtime, Time } from "@chicagorail/transit"
import type * as Model from "./Model.ts"

type Wire<S extends { readonly Type: unknown }> = S["Type"]

const nullable = <A>(a: A | undefined): A | null => (a === undefined ? null : a)

const BOARDING = ["regular", "none", "phone_agency", "coordinate_with_driver"] as const
export const boarding = (type: number): Wire<typeof Model.BoardingRule> => BOARDING[type] ?? "regular"

const WHEELCHAIR = ["unknown", "accessible", "not_accessible"] as const

const direction = (d: number | undefined): 0 | 1 | null => (d === 0 || d === 1 ? d : null)

export const routeRef = (r: F.Route): Wire<typeof Model.RouteRef> => ({
  route_id: r.id,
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

export const tripRef = (feed: F.Feed, trip: F.Trip): Wire<typeof Model.TripRef> => ({
  trip_id: trip.id,
  route_id: trip.routeId,
  headsign: nullable(trip.headsign),
  short_name: nullable(trip.shortName),
  direction_id: direction(trip.directionId),
  origin: stopRefById(feed, (trip.stopTimes[0] as F.StopTime).stopId),
  destination: stopRefById(feed, (trip.stopTimes[trip.stopTimes.length - 1] as F.StopTime).stopId)
})

export const realtime = (prediction: Realtime.Prediction, feed: F.Feed): Wire<typeof Model.Realtime> =>
  prediction.state === "scheduled" || prediction.state === "canceled" || prediction.state === "skipped"
    ? { state: prediction.state, delay_seconds: null, predicted: null }
    : {
      state: prediction.state,
      delay_seconds: Math.round(prediction.delaySeconds),
      predicted: Time.formatInstant(prediction.predictedAt, feed.timeZone)
    }

export interface Live {
  readonly configured: boolean
  /** An empty snapshot when realtime is unavailable, so predictions come out "scheduled" */
  readonly snapshot: Realtime.Snapshot
  readonly available: boolean
}

export const realtimeStatus = (live: Live, feed: F.Feed): Wire<typeof Model.RealtimeStatus> => ({
  configured: live.configured,
  available: live.available,
  fetched_at: live.available ? Time.formatInstant(live.snapshot.fetchedAt, feed.timeZone) : null
})

export const stopEvent = (
  feed: F.Feed,
  live: Live,
  event: Queries.StopEvent,
  kind: "arrival" | "departure"
): Wire<typeof Model.StopEvent> => {
  const st = event.trip.stopTimes[event.index] as F.StopTime
  return {
    trip: tripRef(feed, event.trip),
    route: routeRef(routeOf(feed, event.trip)),
    service_date: event.serviceDate,
    stop_sequence: st.sequence,
    scheduled: Time.formatInstant(event.at, feed.timeZone),
    realtime: realtime(Realtime.predict(feed, live.snapshot, event.trip, event.serviceDate, event.index, kind), feed),
    pickup: boarding(st.pickupType),
    drop_off: boarding(st.dropOffType)
  }
}

export const directTrip = (feed: F.Feed, live: Live, t: Queries.DirectTrip): Wire<typeof Model.DirectTrip> => {
  const call = (index: number, at: Time.Instant, kind: "arrival" | "departure") => ({
    stop_sequence: (t.trip.stopTimes[index] as F.StopTime).sequence,
    scheduled: Time.formatInstant(at, feed.timeZone),
    realtime: realtime(Realtime.predict(feed, live.snapshot, t.trip, t.serviceDate, index, kind), feed)
  })
  return {
    trip: tripRef(feed, t.trip),
    route: routeRef(routeOf(feed, t.trip)),
    service_date: t.serviceDate,
    departure: call(t.fromIndex, t.departAt, "departure"),
    arrival: call(t.toIndex, t.arriveAt, "arrival"),
    scheduled_duration_seconds: Math.round((t.arriveAt - t.departAt) / 1000),
    stops_between: t.toIndex - t.fromIndex - 1
  }
}

export const tripInstance = (
  feed: F.Feed,
  live: Live,
  instance: Queries.TripInstance
): Omit<Wire<typeof Model.TripInstanceResponse>, "realtime" | "generated_at"> => {
  const { serviceDate, trip } = instance
  const update = Realtime.updateFor(feed, live.snapshot, trip, serviceDate)
  const vehicle = Realtime.vehicleFor(feed, live.snapshot, trip, serviceDate)
  const predicted = (index: number, kind: "arrival" | "departure") =>
    realtime(Realtime.predict(feed, live.snapshot, trip, serviceDate, index, kind), feed)
  return {
    trip: tripRef(feed, trip),
    route: routeRef(routeOf(feed, trip)),
    service_date: serviceDate,
    canceled: update?.canceled === true,
    calls: instance.calls.map((call) => ({
      stop: stopRefById(feed, call.stopTime.stopId),
      stop_sequence: call.stopTime.sequence,
      arrival: { scheduled: Time.formatInstant(call.arriveAt, feed.timeZone), realtime: predicted(call.index, "arrival") },
      departure: {
        scheduled: Time.formatInstant(call.departAt, feed.timeZone),
        realtime: predicted(call.index, "departure")
      },
      pickup: boarding(call.stopTime.pickupType),
      drop_off: boarding(call.stopTime.dropOffType)
    })),
    vehicle: vehicle === undefined ? null : {
      lat: vehicle.latitude,
      lon: vehicle.longitude,
      bearing: nullable(vehicle.bearing),
      current_stop_sequence: nullable(vehicle.currentStopSequence),
      current_status: nullable(vehicle.currentStatus),
      measured_at: Time.formatInstant(vehicle.timestamp, feed.timeZone)
    }
  }
}

export const vehicleInService = (
  feed: F.Feed,
  live: Live,
  v: Realtime.VehicleInService
): Wire<typeof Model.VehicleInService> => {
  const st = v.stopIndex === undefined ? undefined : v.trip.stopTimes[v.stopIndex]
  const lastIndex = v.trip.stopTimes.length - 1
  const callAt = (index: number, kind: "arrival" | "departure") => {
    const call = v.trip.stopTimes[index] as F.StopTime
    return {
      stop_sequence: call.sequence,
      scheduled: Time.formatInstant(Time.instantOf(v.serviceDate, call[kind], feed.timeZone), feed.timeZone),
      realtime: realtime(Realtime.predict(feed, live.snapshot, v.trip, v.serviceDate, index, kind), feed)
    }
  }
  const arrivalAt = (index: number) => callAt(index, "arrival")
  return {
    trip: tripRef(feed, v.trip),
    route: routeRef(routeOf(feed, v.trip)),
    service_date: v.serviceDate,
    position: {
      lat: v.vehicle.latitude,
      lon: v.vehicle.longitude,
      bearing: nullable(v.vehicle.bearing),
      current_stop_sequence: nullable(v.vehicle.currentStopSequence),
      current_status: nullable(v.vehicle.currentStatus),
      measured_at: Time.formatInstant(v.vehicle.timestamp, feed.timeZone)
    },
    stop: st === undefined ? null : stopRefById(feed, st.stopId),
    realtime: realtime(
      v.stopIndex === undefined
        ? { state: "scheduled" }
        : Realtime.predict(feed, live.snapshot, v.trip, v.serviceDate, v.stopIndex, "arrival"),
      feed
    ),
    stop_arrival: v.stopIndex === undefined ? null : arrivalAt(v.stopIndex),
    stop_index: nullable(v.stopIndex),
    stop_count: v.trip.stopTimes.length,
    origin_departure: callAt(0, "departure"),
    destination_arrival: arrivalAt(lastIndex)
  }
}

export const pattern = (feed: F.Feed, p: Queries.Pattern): Wire<typeof Model.Pattern> => ({
  direction_id: direction(p.directionId),
  headsign: nullable(p.headsign),
  trip_count: p.tripCount,
  stops: p.stopIds.map((id) => stopRefById(feed, id))
})
