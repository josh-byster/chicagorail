/**
 * Decoding GTFS-realtime protobuf messages into the domain's realtime types.
 *
 * protobufjs puts field defaults on the prototype and sets own properties only
 * for fields present on the wire, so `present` tells "delay: 0" (exactly on
 * time) apart from a delay the producer never sent.
 */
import { Realtime, RouteId, StopId, Time, TripId } from "@chicagorail/transit"
import { Effect, Option, Predicate, Schema } from "effect"
import GtfsRealtimeBindings from "gtfs-realtime-bindings"

const { transit_realtime: rt } = GtfsRealtimeBindings

export class RealtimeDecodeError extends Schema.TaggedError<RealtimeDecodeError>()("RealtimeDecodeError", {
  message: Schema.String
}) {}

const toNumber = (value: unknown): number | undefined => {
  if (value === null || value === undefined) return undefined
  // protobufjs hands back Long for 64-bit fields
  const n = Predicate.isObject(value) && "toNumber" in value && Predicate.isFunction(value.toNumber)
    ? Number(value.toNumber())
    : Number(value)
  return Number.isFinite(n) ? n : undefined
}

const present = (source: object | null | undefined, field: string): number | undefined =>
  source !== null && source !== undefined && Object.prototype.hasOwnProperty.call(source, field)
    ? toNumber((source as Record<string, unknown>)[field])
    : undefined

const decodeTripId = Schema.decodeUnknownOption(TripId)
const decodeRouteId = Schema.decodeUnknownOption(RouteId)
const decodeStopId = Schema.decodeUnknownOption(StopId)
const decodeStartDate = Schema.decodeUnknownOption(Time.ServiceDateFromGtfs)

const event = (source: { delay?: number | null; time?: unknown } | null | undefined): Realtime.StopTimeEvent | undefined => {
  const delay = present(source, "delay")
  const time = present(source, "time")
  return delay === undefined && time === undefined ? undefined : { delay, time }
}

const decodeFeed = (bytes: Uint8Array) =>
  Effect.try({
    try: () => rt.FeedMessage.decode(bytes),
    catch: (cause) => new RealtimeDecodeError({ message: `Not a GTFS-realtime message: ${String(cause)}` })
  })

const CANCELED = new Set<number>([
  rt.TripDescriptor.ScheduleRelationship.CANCELED,
  // DELETED (7) is newer than some bindings; compare by value
  7
])

export const decodeTripUpdates = (bytes: Uint8Array) =>
  Effect.map(decodeFeed(bytes), (feed) => {
    const updates = new Map<TripId, Array<Realtime.TripUpdate>>()
    for (const entity of feed.entity ?? []) {
      const update = entity.tripUpdate
      const tripId = Option.getOrUndefined(decodeTripId(update?.trip?.tripId))
      if (update === null || update === undefined || tripId === undefined) continue
      const relationship = update.trip.scheduleRelationship ?? rt.TripDescriptor.ScheduleRelationship.SCHEDULED
      const stopTimeUpdates: Array<Realtime.StopTimeUpdate> = (update.stopTimeUpdate ?? []).map((stu) => {
        const rel = stu.scheduleRelationship ?? rt.TripUpdate.StopTimeUpdate.ScheduleRelationship.SCHEDULED
        return {
          stopSequence: present(stu, "stopSequence"),
          stopId: Option.getOrUndefined(decodeStopId(stu.stopId || undefined)),
          arrival: event(stu.arrival),
          departure: event(stu.departure),
          relationship: rel === rt.TripUpdate.StopTimeUpdate.ScheduleRelationship.SKIPPED
            ? "skipped"
            : rel === rt.TripUpdate.StopTimeUpdate.ScheduleRelationship.NO_DATA
            ? "no_data"
            : "scheduled"
        }
      })
      stopTimeUpdates.sort((a, b) => (a.stopSequence ?? 0) - (b.stopSequence ?? 0))
      const decoded: Realtime.TripUpdate = {
        tripId,
        startDate: Option.getOrUndefined(decodeStartDate(update.trip.startDate || undefined)),
        canceled: CANCELED.has(relationship),
        delay: present(update, "delay"),
        stopTimeUpdates
      }
      updates.set(tripId, [...(updates.get(tripId) ?? []), decoded])
    }
    return updates as ReadonlyMap<TripId, ReadonlyArray<Realtime.TripUpdate>>
  })

const VEHICLE_STATUS: Record<number, Realtime.VehiclePosition["currentStatus"]> = {
  0: "incoming_at",
  1: "stopped_at",
  2: "in_transit_to"
}

export const decodeVehiclePositions = (bytes: Uint8Array, receivedAt: Time.Instant) =>
  Effect.map(decodeFeed(bytes), (feed) => {
    const vehicles = new Map<TripId, Array<Realtime.VehiclePosition>>()
    for (const entity of feed.entity ?? []) {
      const vehicle = entity.vehicle
      const tripId = Option.getOrUndefined(decodeTripId(vehicle?.trip?.tripId))
      const position = vehicle?.position
      if (vehicle === null || vehicle === undefined || tripId === undefined || !position) continue
      if (!Number.isFinite(position.latitude) || !Number.isFinite(position.longitude)) continue
      const timestamp = present(vehicle, "timestamp")
      const status = present(vehicle, "currentStatus")
      const decoded: Realtime.VehiclePosition = {
        tripId,
        startDate: Option.getOrUndefined(decodeStartDate(vehicle.trip?.startDate || undefined)),
        latitude: position.latitude,
        longitude: position.longitude,
        bearing: present(position, "bearing"),
        currentStopSequence: present(vehicle, "currentStopSequence"),
        stopId: Option.getOrUndefined(decodeStopId(vehicle.stopId || undefined)),
        currentStatus: status === undefined ? undefined : VEHICLE_STATUS[status],
        timestamp: timestamp === undefined ? receivedAt : Time.instantFromMillis(timestamp * 1000)
      }
      vehicles.set(tripId, [...(vehicles.get(tripId) ?? []), decoded])
    }
    return vehicles as ReadonlyMap<TripId, ReadonlyArray<Realtime.VehiclePosition>>
  })

/** English if it's there, else whatever is */
const textOf = (
  source: { readonly translation?: ReadonlyArray<{ readonly text?: string | null; readonly language?: string | null }> | null } | null | undefined
): string => {
  const all = source?.translation ?? []
  return ((all.find((t) => t.language?.startsWith("en")) ?? all[0])?.text ?? "").trim()
}

const instant = (source: object, field: string): Time.Instant | undefined => {
  const seconds = present(source, field)
  // Producers write 0 for "open-ended"
  return seconds === undefined || seconds === 0 ? undefined : Time.instantFromMillis(seconds * 1000)
}

export const decodeAlerts = (bytes: Uint8Array) =>
  Effect.map(decodeFeed(bytes), (feed): ReadonlyArray<Realtime.Alert> =>
    (feed.entity ?? []).flatMap(({ alert, id }) => {
      const title = textOf(alert?.headerText)
      if (alert === null || alert === undefined || title === "") return []
      const informed = alert.informedEntity ?? []
      return [{
        id,
        title,
        text: textOf(alert.descriptionText),
        url: textOf(alert.url) || undefined,
        activePeriods: (alert.activePeriod ?? []).map((p) => ({ from: instant(p, "start"), to: instant(p, "end") })),
        routeIds: informed.flatMap((e) =>
          Option.toArray(decodeRouteId(e.routeId || e.trip?.routeId || undefined))
        ),
        stopIds: informed.flatMap((e) => Option.toArray(decodeStopId(e.stopId || undefined))),
        tripIds: informed.flatMap((e) => Option.toArray(decodeTripId(e.trip?.tripId || undefined)))
      }]
    }))
