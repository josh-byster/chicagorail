import { NodeHttpServer, NodeRuntime, NodeServices } from "@effect/platform-node"
import { Config, Effect, Layer } from "effect"
import { FetchHttpClient, HttpRouter } from "effect/http"
import { createServer } from "node:http"
import { CtaFeed } from "./CtaFeed.ts"
import { RealtimeFeed } from "./RealtimeFeed.ts"
import { ScheduleFeed } from "./ScheduleFeed.ts"
import { AppLayer } from "./Server.ts"

const Feeds = Layer.mergeAll(ScheduleFeed.layer, RealtimeFeed.layer, CtaFeed.layer).pipe(
  Layer.provide([FetchHttpClient.layer, NodeServices.layer])
)

const ServerLayer = Layer.unwrap(
  Effect.map(
    Config.all({
      port: Config.Port("PORT").pipe(Config.withDefault(3000)),
      host: Config.String("HOST").pipe(Config.withDefault("0.0.0.0"))
    }),
    ({ host, port }) => NodeHttpServer.layer(createServer, { port, host })
  )
)

HttpRouter.serve(AppLayer).pipe(
  Layer.provide(Feeds),
  Layer.provide(ServerLayer),
  Layer.launch,
  NodeRuntime.runMain
)
