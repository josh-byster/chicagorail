/**
 * Cuts CTA's schedule (every bus and train, 430 MB) down to the L, in `schedule-cta/`:
 * its lines, their trips and stop times, the platforms with their stations, and the track.
 *
 *   node packages/api/scripts/build-cta-schedule.ts [google_transit.zip]
 *
 * Without a file it downloads the current one. Needs `unzip`.
 */
import { spawn } from "node:child_process"
import { createWriteStream, mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { fileURLToPath } from "node:url"

const URL_ALL = "https://www.transitchicago.com/downloads/sch_data/google_transit.zip"
const OUT = fileURLToPath(new URL("../../../schedule-cta/", import.meta.url))

const download = async () => {
  const path = join(mkdtempSync(join(tmpdir(), "cta-")), "google_transit.zip")
  const response = await fetch(URL_ALL)
  if (!response.ok || response.body === null) throw new Error(`HTTP ${response.status} from ${URL_ALL}`)
  await pipeline(Readable.fromWeb(response.body as never), createWriteStream(path))
  return path
}
const zip = process.argv[2] ?? await download()

/** Fields of one CSV line. CTA quotes some fields but never puts a line break in one. */
const split = (line: string) =>
  [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1]?.replaceAll("\"\"", "\"") ?? m[2] ?? "").trim())
const quote = (field: string) => /[",]/.test(field) ? `"${field.replaceAll("\"", "\"\"")}"` : field

type Row = Record<string, string>

/** Streams one file of the archive, writing the wanted rows and columns */
const cut = async (file: string, columns: ReadonlyArray<string>, wanted: (row: Row) => boolean) => {
  const child = spawn("unzip", ["-p", zip, file], { stdio: ["ignore", "pipe", "inherit"] })
  const exited = new Promise<number | null>((resolve) => child.on("close", resolve))
  const out = [columns.join(",")]
  let header: ReadonlyArray<string> | undefined
  for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
    if (line === "") continue
    const fields = split(line.replace(/^\uFEFF/, ""))
    if (header === undefined) {
      header = fields
      const missing = columns.filter((c) => !fields.includes(c))
      if (missing.length > 0) throw new Error(`${file} has no ${missing.join(", ")}`)
      continue
    }
    const row = Object.fromEntries(header.map((name, i) => [name, fields[i] ?? ""]))
    if (wanted(row)) out.push(columns.map((c) => quote(row[c] ?? "")).join(","))
  }
  if (await exited !== 0) throw new Error(`Could not read ${file} from ${zip}`)
  if (out.length === 1) throw new Error(`Nothing wanted in ${file}`)
  writeFileSync(join(OUT, file), `${out.join("\n")}\n`)
  console.log(`${file}: ${out.length - 1} rows`)
}

mkdirSync(OUT, { recursive: true })
const routes = new Set<string>()
const services = new Set<string>()
const trips = new Set<string>()
const shapes = new Set<string>()
const stops = new Set<string>()

await cut("agency.txt", ["agency_name", "agency_url", "agency_timezone"], () => true)
await cut("routes.txt", ["route_id", "route_long_name", "route_type", "route_url", "route_color", "route_text_color"], (r) => {
  const rail = r.route_type === "1"
  if (rail) routes.add(r.route_id!)
  return rail
})
await cut("trips.txt", ["route_id", "service_id", "trip_id", "direction_id", "shape_id"], (t) => {
  if (!routes.has(t.route_id!)) return false
  services.add(t.service_id!)
  trips.add(t.trip_id!)
  shapes.add(t.shape_id!)
  return true
})
await Promise.all([
  cut(
    "stop_times.txt",
    ["trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence", "stop_headsign", "pickup_type", "shape_dist_traveled"],
    (st) => {
      if (!trips.has(st.trip_id!)) return false
      stops.add(st.stop_id!)
      return true
    }
  ),
  cut("calendar.txt", ["service_id", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "start_date", "end_date"], (c) =>
    services.has(c.service_id!)),
  cut("calendar_dates.txt", ["service_id", "date", "exception_type"], (c) => services.has(c.service_id!)),
  cut("shapes.txt", ["shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence", "shape_dist_traveled"], (s) => shapes.has(s.shape_id!))
])
// Twice: a station can come before the platforms that say it is wanted
const stations = new Set<string>()
const stopColumns = ["stop_id", "stop_name", "stop_desc", "stop_lat", "stop_lon", "location_type", "parent_station", "wheelchair_boarding"]
await cut("stops.txt", stopColumns, (s) => {
  if (stops.has(s.stop_id!) && s.parent_station) stations.add(s.parent_station)
  return stops.has(s.stop_id!)
})
await cut("stops.txt", stopColumns, (s) => stops.has(s.stop_id!) || stations.has(s.stop_id!))
