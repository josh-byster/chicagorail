import { NodeHttpServer, NodeRuntime } from "@effect/platform-node"
import { Config, Effect, Layer } from "effect"
import { HttpRouter } from "effect/http"
import { createServer } from "node:http"
import { Rail } from "./Rail.ts"
import { AppLayer } from "./Server.ts"

const ServerLayer = Layer.unwrap(
  Effect.map(
    Config.all({
      port: Config.Port("PORT").pipe(Config.withDefault(3001)),
      host: Config.String("HOST").pipe(Config.withDefault("0.0.0.0"))
    }),
    ({ host, port }) => NodeHttpServer.layer(createServer, { port, host })
  )
)

HttpRouter.serve(AppLayer).pipe(
  Layer.provide(Rail.layer),
  Layer.provide(ServerLayer),
  Layer.launch,
  NodeRuntime.runMain
)
