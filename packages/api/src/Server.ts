/**
 * The HTTP application: API routes, docs, CORS and caching, without a socket.
 * main.ts binds it to a Node server; tests drive it through a web handler.
 */
import { Context, Effect, Layer } from "effect"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"
import { HttpApi, HttpApiBuilder, HttpApiMiddleware, HttpApiScalar } from "effect/http-api"
import { Api, type CachePolicy, Caching } from "./Api.ts"
import { HandlersLayer } from "./Handlers.ts"
import { createHash } from "node:crypto"

const SCHEDULE_MAX_AGE = 3600

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** "/v1/stops/:stop_id" matches "/v1/stops/CUS" */
const patternOf = (path: string) =>
  new RegExp(`^${path.split("/").map((part) => (part.startsWith(":") ? "[^/]+" : escapeRegExp(part))).join("/")}$`)

interface Route {
  readonly pattern: RegExp
  readonly policy: CachePolicy
}

/** Each endpoint's path, with the caching it declares in Api.ts */
const routes: ReadonlyArray<Route> = (() => {
  const found: Array<Route> = []
  HttpApi.reflect(Api, {
    onGroup: () => {},
    onEndpoint: ({ endpoint, mergedAnnotations }) =>
      found.push({
        pattern: patternOf(endpoint.path),
        policy: Context.getOrElse(mergedAnnotations, Caching, (): CachePolicy => ({ _tag: "noStore" }))
      })
  })
  return found
})()

/** The OpenAPI document changes only with a deploy */
const extras: ReadonlyMap<string, CachePolicy> = new Map([["/v1/openapi.json", { _tag: "schedule" }]])

export const cachePolicy = (path: string): CachePolicy =>
  extras.get(path) ?? routes.find((r) => r.pattern.test(path))?.policy ?? { _tag: "noStore" }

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

/** All routes; requires ScheduleFeed, RealtimeFeed, CtaFeed and the platform services */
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
