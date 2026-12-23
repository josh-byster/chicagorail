/**
 * Service alerts: what Metra says in words, matched to the trains and lines
 * it is about.
 *
 * Metra tags an alert with its line and puts the train in the headline
 * ("UPN #370 - Originating at Highland Park"). Often that is the only notice
 * that a train isn't running its whole route, so a train named there counts as
 * tagged. Trains named only in the body are usually the ones to take instead.
 */
import type { Feed, Trip } from "./Feed.ts"
import { trainNumber } from "./Feed.ts"
import type { RouteId, StopId } from "./Ids.ts"
import type { Alert, Snapshot } from "./Realtime.ts"
import * as Time from "./Time.ts"
import type { Instant, ServiceDate } from "./Time.ts"

/** Trains still out this long after midnight are the night before's */
const NIGHT_MS = 3 * 60 * 60 * 1000

/** The service day a moment belongs to, as riders mean it: until 3 AM it is still the night before's */
export const serviceDayAt = (feed: Feed, at: Instant): ServiceDate =>
  Time.localDateOf(Time.instantFromMillis(at - NIGHT_MS), feed.timeZone)

/**
 * The one service day alerts are about: the one under way when the snapshot was
 * taken. An alert gives no date, so it is about today's trains and no one else's.
 */
export const today = (feed: Feed, snapshot: Snapshot): ServiceDate => serviceDayAt(feed, snapshot.fetchedAt)

const isActive = (alert: Alert, at: Time.Instant): boolean =>
  alert.activePeriods.length === 0 ||
  alert.activePeriods.some(({ from, to }) => (from === undefined || at >= from) && (to === undefined || at < to))

/** Everything in force when the snapshot was taken */
export const current = (snapshot: Snapshot): ReadonlyArray<Alert> =>
  snapshot.alerts.filter((alert) => isActive(alert, snapshot.fetchedAt))

/** Everything in force, those about particular trains first */
export const trainsFirst = (snapshot: Snapshot): ReadonlyArray<Alert> => {
  const alerts = current(snapshot)
  return [...alerts.filter(namesTrain), ...alerts.filter((alert) => !namesTrain(alert))]
}

/** The train numbers in a headline: "#365", "Train 367", "Trains #365 and #367", but not "trains 20 minutes late" */
export const trainNumbersIn = (headline: string): ReadonlySet<string> =>
  new Set(
    [...headline.matchAll(/(?:#\s*|\btrains?\s+(?:no\.?\s*)?)(\d{1,4})\b(?!\s*min)((?:\s*(?:,|&|and|\/)\s*#?\d{1,4}\b)*)/gi)]
      .flatMap(([, first, rest]) => [first as string, ...((rest ?? "").match(/\d+/g) ?? [])])
  )

/** Whether an alert is about a train rather than its whole line */
export const namesTrain = (alert: Alert): boolean => alert.tripIds.length > 0 || trainNumbersIn(alert.title).size > 0

/**
 * Alerts about one train on one day, for any number of trains: what's in force
 * and the trains it names are worked out once. An alert that gives no date is
 * about today's.
 */
export const forTrains = (feed: Feed, snapshot: Snapshot) => {
  const day = today(feed, snapshot)
  const alerts = current(snapshot).map((alert) => ({ alert, named: trainNumbersIn(alert.title) }))
  return (trip: Trip, serviceDate: ServiceDate): ReadonlyArray<Alert> => {
    if (alerts.length === 0 || serviceDate !== day) return []
    const number = trainNumber(trip)
    return alerts.filter(({ alert, named }) =>
      alert.tripIds.includes(trip.id) ||
      (number !== undefined && alert.routeIds.includes(trip.routeId) && named.has(number))
    ).map(({ alert }) => alert)
  }
}

/** Whether an alert names no line, station or train: it's about the whole railroad */
const isSystemwide = (alert: Alert): boolean =>
  alert.routeIds.length === 0 && alert.stopIds.length === 0 && alert.tripIds.length === 0

/**
 * Alerts about these lines, or these stations, as a whole, on one service day:
 * none unless it's today. Alerts about the whole railroad are about every line.
 */
export const forLines = (
  feed: Feed,
  snapshot: Snapshot,
  about: { readonly routeIds: ReadonlySet<RouteId>; readonly stopIds: ReadonlyArray<StopId> },
  serviceDate: ServiceDate
): ReadonlyArray<Alert> =>
  serviceDate !== today(feed, snapshot) ? [] : current(snapshot).filter((alert) =>
    !namesTrain(alert) &&
    (isSystemwide(alert) || (alert.stopIds.length > 0
      ? alert.stopIds.some((id) => about.stopIds.includes(id))
      : alert.routeIds.some((id) => about.routeIds.has(id))))
  )

const noRoutes: ReadonlySet<RouteId> = new Set()

/**
 * Alerts about a trip between stations (or one station's trains): about those
 * stations, or a line that serves every one of them.
 */
export const forStations = (
  feed: Feed,
  snapshot: Snapshot,
  stopIds: ReadonlyArray<StopId>,
  serviceDate: ServiceDate
): ReadonlyArray<Alert> => {
  const [first = noRoutes, ...rest] = stopIds.map((id) => feed.routesByStop.get(id) ?? noRoutes)
  const routeIds = new Set([...first].filter((id) => rest.every((routes) => routes.has(id))))
  return forLines(feed, snapshot, { routeIds, stopIds }, serviceDate)
}

