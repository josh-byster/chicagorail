#!/usr/bin/env node
// Compare the legacy /api backend with the v1 API, station by station.
//
//   node scripts/compare-apis.mjs [oldBase] [newBase]
//
// For each station, fetches upcoming departures (now, and from midnight
// tomorrow) from both and diffs them by trip id and scheduled time. Also diffs
// direct trips for common origin/destination pairs. Every difference must be
// explained before cutover.

const OLD = process.argv[2] ?? "https://api.chicagorail.app/api"
const NEW = process.argv[3] ?? "https://next-api.chicagorail.app/v1"

const STATIONS = [
  "CUS", "OTC", "LSS", "MILLENNIUM", "VANBUREN", "ROUTE59", "NAPERVILLE", "AURORA", "ELBURN", "CRYSTAL",
  "HARVARD", "KENOSHA", "WAUKEGAN", "EVANSTON", "JOLIET", "ELGIN", "FOXLAKE", "ANTIOCH", "OHARE", "WESTERNAVE"
]
const PAIRS = [
  ["ROUTE59", "CUS"], ["NAPERVILLE", "CUS"], ["CUS", "AURORA"], ["OTC", "KENOSHA"],
  ["EVANSTON", "OTC"], ["JOLIET", "LSS"], ["ELGIN", "CUS"], ["CUS", "OHARE"]
]

const get = async (url) => {
  const res = await fetch(url, { headers: { accept: "application/json", "user-agent": "chicagorail-compare/1.0" } })
  return { status: res.status, body: res.status === 200 ? await res.json() : await res.text() }
}

const chicagoDate = (offsetDays) => {
  const now = new Date(Date.now() + offsetDays * 86400_000)
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(now) // YYYY-MM-DD
}
const chicagoMidnight = (date) => {
  // Offset at noon that day is the day's offset except on DST days; fine for this check
  const probe = new Date(`${date}T12:00:00Z`)
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", timeZoneName: "longOffset" })
    .formatToParts(probe).find((p) => p.type === "timeZoneName").value.replace("GMT", "") || "+00:00"
  return `${date}T00:00:00${offset}`
}

// The legacy API leaks the current time's milliseconds into its timestamps; compare whole minutes
const minute = (iso) => Math.floor(new Date(iso).getTime() / 60_000)
const key = (tripId, iso) => `${tripId}@${new Date(iso).toISOString().slice(0, 16)}`
const hhmm = (iso) => new Intl.DateTimeFormat("en-GB", { timeZone: "America/Chicago", hour: "2-digit", minute: "2-digit" }).format(new Date(iso))

const report = { stations: [], pairs: [], realtime: { oldInconsistent: [] } }
let differences = 0

const compareLists = (label, oldList, newList, extra = {}) => {
  // Compare over the common horizon: the shorter list's last time bounds the window
  const horizon = Math.min(
    oldList.length ? minute(oldList.at(-1).at) : Infinity,
    newList.length ? minute(newList.at(-1).at) : Infinity
  )
  const within = (l) => l.filter((e) => minute(e.at) <= horizon)
  const o = within(oldList), n = within(newList)
  const ok = new Set(o.map((e) => key(e.trip, e.at))), nk = new Set(n.map((e) => key(e.trip, e.at)))
  const onlyOld = o.filter((e) => !nk.has(key(e.trip, e.at)))
  const onlyNew = n.filter((e) => !ok.has(key(e.trip, e.at)))
  differences += onlyOld.length + onlyNew.length
  const line = { label, compared: Math.max(o.length, n.length), onlyOld, onlyNew, ...extra }
  const status = onlyOld.length + onlyNew.length === 0 ? "match" : "DIFF"
  console.log(`${status.padEnd(5)} ${label.padEnd(34)} ${String(line.compared).padStart(3)} events` +
    (onlyOld.length ? `  only old: ${onlyOld.map((e) => `${e.trip} ${hhmm(e.at)}`).join(", ")}` : "") +
    (onlyNew.length ? `  only new: ${onlyNew.map((e) => `${e.trip} ${hhmm(e.at)}`).join(", ")}` : ""))
  return line
}

for (const [when, oldQuery, newQuery] of [
  ["now", "", ""],
  ["tomorrow 00:00", `&date=${chicagoDate(1)}`, `&after=${encodeURIComponent(chicagoMidnight(chicagoDate(1)))}`]
]) {
  console.log(`\n== Departures from ${when}`)
  for (const stop of STATIONS) {
    const [o, n] = await Promise.all([
      get(`${OLD}/stops/${stop}/departures?limit=30${oldQuery}`),
      get(`${NEW}/stops/${stop}/departures?limit=30${newQuery}`)
    ])
    if (o.status !== 200 || n.status !== 200) {
      console.log(`ERR   ${stop}: old ${o.status}, new ${n.status}`)
      differences++
      continue
    }
    const oldList = o.body.departures.map((d) => ({ trip: d.trip_id, at: d.departure_time, rt: d.realtime }))
    const newList = n.body.events.map((e) => ({ trip: e.trip.trip_id, at: e.scheduled, rt: e.realtime }))
    for (const d of oldList) {
      const r = d.rt
      if (r?.predicted_time && r.status === "on_time") {
        const gap = (new Date(r.predicted_time) - new Date(d.at)) / 1000
        if (Math.abs(gap) >= 60) report.realtime.oldInconsistent.push(`${stop} ${d.trip}: "on_time" but predicted ${Math.round(gap)}s from schedule`)
      }
    }
    report.stations.push(compareLists(`${stop} (${when})`, oldList, newList))
  }
}

console.log("\n== Direct trips (now)")
for (const [from, to] of PAIRS) {
  const [o, n] = await Promise.all([
    get(`${OLD}/trips/direct?origin=${from}&destination=${to}&limit=10`),
    get(`${NEW}/trips?origin=${from}&destination=${to}&limit=10`)
  ])
  if (o.status !== 200 || n.status !== 200) {
    console.log(`ERR   ${from}→${to}: old ${o.status}, new ${n.status}`)
    differences++
    continue
  }
  const oldTrips = (o.body.trips ?? o.body).map((t) => ({ trip: t.trip_id ?? t.trip?.trip_id, at: t.departure_time ?? t.origin_departure ?? t.departure }))
  const newList = n.body.trips.map((t) => ({ trip: t.trip.trip_id, at: t.departure.scheduled }))
  report.pairs.push(compareLists(`${from} → ${to}`, oldTrips, newList))
}

if (report.realtime.oldInconsistent.length) {
  console.log("\n== Old API realtime inconsistencies")
  for (const line of report.realtime.oldInconsistent) console.log(`  ${line}`)
}
console.log(`\n${differences} schedule difference(s)`)
