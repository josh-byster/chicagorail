// Prints the API's OpenAPI document. Clients generate their types from it:
//   pnpm openapi
import { OpenApi } from "effect/http-api"
import { Api } from "../src/Api.ts"

process.stdout.write(`${JSON.stringify(OpenApi.fromApi(Api), null, 2)}\n`)
