/**
 * The v1 API as a typed client, generated from the same definition the server
 * implements, so the MCP tools can't drift from the API.
 */
import { Api } from "@chicagorail/api/Api"
import { Config, Context, Effect, Layer } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http"
import { HttpApiClient } from "effect/http-api"

const makeClient = (baseUrl: string) => HttpApiClient.make(Api, { baseUrl })

export type RailClient = Effect.Success<ReturnType<typeof makeClient>>

export class Rail extends Context.Service<Rail, RailClient>()("@chicagorail/mcp/Rail") {
  /** Calls the API at API_URL (default: the public API) */
  static readonly layer = Layer.effect(
    Rail,
    Effect.gen(function*() {
      const baseUrl = yield* Config.String("API_URL").pipe(Config.withDefault("https://next-api.chicagorail.app"))
      return yield* makeClient(baseUrl).pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          (yield* HttpClient.HttpClient).pipe(
            HttpClient.mapRequest(HttpClientRequest.setHeader("user-agent", "chicagorail-mcp/1.0 (+https://chicagorail.app)"))
          )
        )
      )
    })
  ).pipe(Layer.provide(FetchHttpClient.layer))
}
