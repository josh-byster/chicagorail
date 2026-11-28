/**
 * The MCP endpoint (/mcp, Streamable HTTP), a landing page and a health check.
 * Stateless, unauthenticated and read-only.
 */
import { Layer } from "effect"
import { McpProtocol, McpServer } from "effect/ai"
import { HttpRouter, HttpServerResponse } from "effect/http"
import { RailToolkit, RailToolkitLayer } from "./Tools.ts"

export const INSTRUCTIONS = `Chicago Rail answers questions about Metra, Chicago's commuter rail (not CTA 'L' trains or buses).
- Resolve stations with find_stations, or pass a station name directly; if a tool returns ambiguous_station, ask the rider which candidate they mean or pick the obvious one.
- All times are Chicago time (America/Chicago). Report them as local clock times, e.g. "5:42 PM".
- status 'scheduled' means Metra has no live data for that train yet, not that it is on time.
- plan_direct_trip only finds one-seat rides. When there are none, the usual transfer points are the downtown terminals (Union Station, Ogilvie, LaSalle Street, Millennium Station).`

const LANDING = `Chicago Rail MCP server

Metra schedules and live train status for AI assistants.

  MCP endpoint:  https://mcp.chicagorail.app/mcp  (Streamable HTTP, no auth)
  Claude Code:   claude mcp add --transport http chicagorail https://mcp.chicagorail.app/mcp
  REST API:      https://api.chicagorail.app/docs

Tools: find_stations, next_departures, plan_direct_trip, trip_status, list_lines, service_status
`

const Mcp = McpServer.layerHttp({
  name: "chicagorail",
  version: "1.0.0",
  description: "Metra (Chicago commuter rail) schedules and live train status",
  websiteUrl: "https://chicagorail.app",
  instructions: INSTRUCTIONS,
  path: "/mcp",
  protocols: [
    McpProtocol.v2026_07_28,
    McpProtocol.v2025_11_25,
    McpProtocol.v2025_06_18,
    McpProtocol.v2025_03_26,
    McpProtocol.v2024_11_05
  ],
  registrations: McpServer.toolkit(RailToolkit).pipe(Layer.provide(RailToolkitLayer))
})

const Pages = Layer.mergeAll(
  HttpRouter.add("GET", "/", HttpServerResponse.text(LANDING)),
  HttpRouter.add("GET", "/health", HttpServerResponse.jsonUnsafe({ status: "ok" }))
)

/** All routes; requires Rail */
export const AppLayer = Layer.mergeAll(Mcp, Pages)
