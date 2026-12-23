# Chicago Rail

Metra departures, trip planning and live train status for Chicago.

- **Website:** https://chicagorail.app
- **API:** https://api.chicagorail.app ([docs](https://api.chicagorail.app/docs), [OpenAPI](https://api.chicagorail.app/v1/openapi.json))
- **MCP server:** https://mcp.chicagorail.app/mcp, for Claude, ChatGPT and other AI assistants

## Layout

```
packages/
  transit/    Pure GTFS domain: CSV parsing, the indexed feed, schedule queries, realtime merge (Effect)
  api/        REST API: endpoints, schedule download and refresh, GTFS-realtime (Effect HttpApi)
  mcp/        MCP server whose tools call the API through a typed client (Effect)
  frontend/   React + Vite website; API types generated from the OpenAPI document
  ios/        SwiftUI app
schedule/     Bundled Metra GTFS schedule, used until the hourly download succeeds
repos/effect  Vendored Effect source, read-only reference
```

## Development

Requires Node 24 and pnpm.

```bash
pnpm install
pnpm check                       # lint, typecheck, tests, OpenAPI types up to date
pnpm api:dev                     # API on http://localhost:3000 (docs at /docs)
VITE_API_ORIGIN=http://localhost:3000 pnpm frontend:dev
pnpm openapi                     # regenerate the website's API types after an API change
```

Live train data needs a Metra GTFS-realtime token in `GTFS_TOKEN`. Without one the API serves the schedule and reports realtime as unavailable. The L's live trains need a CTA Train Tracker key in `CTA_TRAIN_TRACKER_KEY`; without it the L runs on its timetable. Never commit either.

## API

All times are ISO 8601 with their Chicago offset. Every train event has `scheduled` and `realtime` (`state`: scheduled, on_time, late, early, canceled or skipped). Errors are RFC 9457 `application/problem+json`.

| Endpoint | |
|---|---|
| `GET /v1/routes`, `/v1/routes/{route_id}` | Lines, and a line's stops in order |
| `GET /v1/stops?q=&near=lat,lon&route_id=` | Stations, searchable by name or alias |
| `GET /v1/stops/{stop_id}` | One station |
| `GET /v1/stops/{stop_id}/departures`, `/arrivals` | Trains boarding or alighting there, `after`/`before`/`route_id`/`limit` |
| `GET /v1/stops/{stop_id}/reachable?role=&service_date=` | Stations reachable by a direct train |
| `GET /v1/trips?origin=&destination=` | Direct trains between two stations |
| `GET /v1/trips/{trip_id}/{service_date}` | One train's run, with every stop and its position |
| `GET /v1/vehicles?agency=&route_id=` | Trains reporting where they are |
| `GET /v1/feed` | Loaded schedule version and realtime status |

## Deploys

Pushing `main` deploys. GitHub Actions runs `pnpm check`, deploys the API and MCP server to Dokku, then checks the live services. Vercel deploys the website.
