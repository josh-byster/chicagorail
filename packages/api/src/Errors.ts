/**
 * Errors the API returns, as RFC 9457 problems (application/problem+json).
 *
 * `type` is a stable URI clients can switch on; `title` is fixed per type and
 * `detail` explains the specific occurrence.
 */
import { Schema } from "effect"
import { HttpApiError } from "effect/http-api"

const problemType = (slug: string) => `https://api.chicagorail.app/problems/${slug}` as const

export class StopNotFound extends HttpApiError.Problem<StopNotFound>()("StopNotFound", {
  type: problemType("stop-not-found"),
  status: 404,
  title: "Stop not found"
}, { stop_id: Schema.String }) {}

export class RouteNotFound extends HttpApiError.Problem<RouteNotFound>()("RouteNotFound", {
  type: problemType("route-not-found"),
  status: 404,
  title: "Route not found"
}, { route_id: Schema.String }) {}

export class TripNotFound extends HttpApiError.Problem<TripNotFound>()("TripNotFound", {
  type: problemType("trip-not-found"),
  status: 404,
  title: "Trip not found"
}, { trip_id: Schema.String }) {}

export class TripNotRunning extends HttpApiError.Problem<TripNotRunning>()("TripNotRunning", {
  type: problemType("trip-not-running"),
  status: 404,
  title: "Trip does not run on this service date"
}, { trip_id: Schema.String, service_date: Schema.String }) {}

/** A request that decodes but makes no sense, e.g. a window that ends before it starts */
export class InvalidRequest extends HttpApiError.Problem<InvalidRequest>()("InvalidRequest", {
  type: problemType("invalid-request"),
  status: 400,
  title: "Invalid request"
}, { detail: Schema.String }) {}
