/**
 * The HTTP application: API routes, docs, CORS and caching, without a socket.
 * main.ts binds it to a Node server; tests drive it through a web handler.
 */
import { Effect, Layer } from "effect"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"
import { HttpApiBuilder, HttpApiMiddleware, HttpApiScalar } from "effect/http-api"
import { Api } from "./Api.ts"
import { HandlersLayer } from "./Handlers.ts"
import { createHash } from "node:crypto"

type CachePolicy =
  /** Changes only with the schedule or a deploy: long max-age, then an ETag of what it says */
  | { readonly _tag: "schedule" }
  /** Changes with the date or with realtime data */
  | { readonly _tag: "maxAge"; readonly seconds: number }
  | { readonly _tag: "noStore" }

const SCHEDULE_MAX_AGE = 3600
const REALTIME_MAX_AGE = 15

export const cachePolicy = (path: string): CachePolicy => {
  if (/^\/v1\/stops\/[^/]+\/(departures|arrivals)$/.test(path) || /^\/v1\/trips(\/|$)/.test(path)) {
    return { _tag: "maxAge", seconds: REALTIME_MAX_AGE }
  }
  if (path === "/v1/vehicles") return { _tag: "maxAge", seconds: 10 }
  // Without service_date, reachable means "today", which changes at midnight
  if (/^\/v1\/stops\/[^/]+\/reachable$/.test(path)) return { _tag: "maxAge", seconds: 300 }
  if (/^\/v1\/(routes|stops)(\/[^/]+)?$/.test(path) || path === "/v1/openapi.json") return { _tag: "schedule" }
  return { _tag: "noStore" }
}

const etagMatches = (header: string | undefined, etag: string) =>
  header !== undefined && header.split(",").some((tag) => tag.trim() === etag || tag.trim() === "*")

/** Of the answer itself, so a new schedule or a new deploy that changes it can't be missed */
const etagOf = (body: Uint8Array) => `W/"${createHash("sha256").update(body).digest("hex").slice(0, 16)}"`

/**
 * Cache-Control on every response, and ETag / 304 for schedule data. Only
 * successful responses are cacheable; errors are no-store.
 */
export const CacheHeaders = HttpRouter.middleware(
  (httpEffect) =>
    Effect.gen(function*() {
      const request = yield* HttpServerRequest.HttpServerRequest
      const response = yield* httpEffect
      const path = request.url.split("?")[0] ?? request.url
      const policy = cachePolicy(path)
      if (response.status < 200 || response.status >= 300 || policy._tag === "noStore") {
        return HttpServerResponse.setHeader(response, "cache-control", "no-store")
      }
      if (policy._tag === "maxAge") {
        return HttpServerResponse.setHeader(response, "cache-control", `public, max-age=${policy.seconds}`)
      }
      const cacheControl = `public, max-age=${SCHEDULE_MAX_AGE}`
      if (response.body._tag !== "Uint8Array") return HttpServerResponse.setHeader(response, "cache-control", cacheControl)
      const etag = etagOf(response.body.body)
      const headers = { "cache-control": cacheControl, etag }
      return etagMatches(request.headers["if-none-match"], etag)
        ? HttpServerResponse.empty({ status: 304, headers })
        : HttpServerResponse.setHeaders(response, headers)
    }),
  { global: true }
)

const Cors = HttpRouter.cors({
  // Public, read-only and credential-free: any origin may call it
  allowedMethods: ["GET", "HEAD", "OPTIONS"],
  exposedHeaders: ["etag"],
  maxAge: 86400
})

const Home = HttpRouter.add("GET", "/", HttpServerResponse.redirect("/docs", { status: 302 }))

/** All routes; requires ScheduleFeed, RealtimeFeed and the platform services */
export const AppLayer = Layer.mergeAll(
  HttpApiBuilder.layer(Api, { openapiPath: "/v1/openapi.json" }),
  HttpApiScalar.layer(Api, { path: "/docs" }),
  Home,
  Cors,
  CacheHeaders
).pipe(
  Layer.provide(HandlersLayer),
  Layer.provide(HttpApiMiddleware.layerProblemDetails({ includeDetails: true }))
)
