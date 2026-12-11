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
import type { ServiceDate } from "./Time.ts"

/** Trains still out this long after midnight are the night before's */
const NIGHT_MS = 3 * 60 * 60 * 1000

const isActive = (alert: Alert, at: Time.Instant): boolean =>
  alert.activePeriods.length === 0 ||
  alert.activePeriods.some(({ from, to }) => (from === undefined || at >= from) && (to === undefined || at < to))

/** Everything in force when the snapshot was taken */
export const current = (snapshot: Snapshot): ReadonlyArray<Alert> =>
  snapshot.alerts.filter((alert) => isActive(alert, snapshot.fetchedAt))

/** The train numbers in a headline: "#365", "Train 367", "Trains #365 and #367" */
export const trainNumbersIn = (headline: string): ReadonlySet<string> =>
  new Set(
    [...headline.matchAll(/(?:#\s*|\btrains?\s+(?:no\.?\s*)?)(\d{1,4})\b((?:\s*(?:,|&|and|\/)\s*#?\d{1,4}\b)*)/gi)]
      .flatMap(([, first, rest]) => [first as string, ...((rest ?? "").match(/\d+/g) ?? [])])
  )

/** Whether an alert is about a train rather than its whole line */
const namesTrain = (alert: Alert): boolean => alert.tripIds.length > 0 || trainNumbersIn(alert.title).size > 0

/** Alerts about one train on one day. An alert that gives no date is about today's. */
export const forTrain = (
  feed: Feed,
  snapshot: Snapshot,
  trip: Trip,
  serviceDate: ServiceDate
): ReadonlyArray<Alert> => {
  const today = Time.localDateOf(Time.instantFromMillis(snapshot.fetchedAt - NIGHT_MS), feed.timeZone)
  if (serviceDate !== today) return []
  const number = trainNumber(trip)
  return current(snapshot).filter((alert) =>
    alert.tripIds.includes(trip.id) ||
    (number !== undefined && alert.routeIds.includes(trip.routeId) && trainNumbersIn(alert.title).has(number))
  )
}

/** Alerts about these lines, or these stations, as a whole */
export const forLines = (
  snapshot: Snapshot,
  about: { readonly routeIds: ReadonlySet<RouteId>; readonly stopIds: ReadonlyArray<StopId> }
): ReadonlyArray<Alert> =>
  current(snapshot).filter((alert) =>
    !namesTrain(alert) &&
    (alert.stopIds.length > 0
      ? alert.stopIds.some((id) => about.stopIds.includes(id))
      : alert.routeIds.some((id) => about.routeIds.has(id)))
  )

