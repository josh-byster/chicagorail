/**
 * A small Metra-shaped feed for end-to-end tests.
 *
 * Real stop ids, names and coordinates, so the website's map draws them where
 * they belong, on two lines (BNSF and MD-N). Every trip is written as a line's
 * run times plus a start, so the schedule reads at a glance.
 *
 * 2026-11-27 is a Friday (weekday service); the 28th is a Saturday.
 */
import { Feed, Gtfs, RouteId, StopId, Time, TripId } from "@chicagorail/transit";
import { Effect, Schema } from "effect";

const STOPS = {
  CUS: ["Chicago Union Station", 41.87889, -87.63889],
  BNWESTERN: ["Western Avenue", 41.85778, -87.68528],
  LISLE: ["Lisle", 41.79778, -88.07194],
  NAPERVILLE: ["Naperville", 41.77972, -88.14556],
  ROUTE59: ["Route 59", 41.77778, -88.20861],
  AURORA: ["Aurora", 41.76083, -88.30833],
  WESTERNAVE: ["Western Ave", 41.88917, -87.68806],
  GLENVIEW: ["Glenview", 42.075, -87.80556],
  NBROOK: ["Northbrook", 42.12694, -87.82778],
  DEERFIELD: ["Deerfield", 42.16806, -87.85],
  FOXLAKE: ["Fox Lake", 42.39833, -88.18222],
} as const satisfies Record<string, readonly [string, number, number]>;

export type StopKey = keyof typeof STOPS;

/** Minutes from the first stop, outbound (away from downtown) */
const RUNS = {
  BNSF: [
    ["CUS", 0],
    ["BNWESTERN", 7],
    ["LISLE", 30],
    ["NAPERVILLE", 38],
    ["ROUTE59", 45],
    ["AURORA", 52],
  ],
  "MD-N": [
    ["CUS", 0],
    ["WESTERNAVE", 7],
    ["GLENVIEW", 30],
    ["NBROOK", 36],
    ["DEERFIELD", 42],
    ["FOXLAKE", 90],
  ],
} as const satisfies Record<string, ReadonlyArray<readonly [StopKey, number]>>;

export type Line = keyof typeof RUNS;

export interface TripSpec {
  readonly id: string;
  readonly line: Line;
  /** 0 away from downtown, 1 toward it */
  readonly direction: 0 | 1;
  /** First departure as HH:MM, may pass 24:00 */
  readonly start: string;
  readonly service: "WK" | "SA";
}

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const gtfsTime = (total: number) =>
  `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}:00`;

/** A trip's calls in order: stop and minutes after midnight of its service day */
export const callsOf = (spec: TripSpec): ReadonlyArray<{ stop: StopKey; at: number; sequence: number }> => {
  const run = RUNS[spec.line];
  const total = run[run.length - 1]![1];
  const ordered = spec.direction === 0 ? run : [...run].reverse().map(([s, m]) => [s, total - m] as const);
  return ordered.map(([stop, offset], i) => ({ stop, at: minutes(spec.start) + offset, sequence: i + 1 }));
};

const trip = (id: string, line: Line, direction: 0 | 1, start: string, service: "WK" | "SA" = "WK"): TripSpec => ({
  id,
  line,
  direction,
  start,
  service,
});

/** Every trip, named after its train number like Metra's own ids */
export const TRIPS: ReadonlyArray<TripSpec> = [
  // BNSF toward downtown. 1200 is under way at 5 PM, between Lisle and Western Avenue
  trip("BNSF_BN1200_V1_A", "BNSF", 1, "16:30"),
  trip("BNSF_BN1202_V1_A", "BNSF", 1, "17:30"),
  trip("BNSF_BN1204_V1_A", "BNSF", 1, "18:30"),
  // BNSF away from downtown
  trip("BNSF_BN1297_V1_A", "BNSF", 0, "15:00"), // finished long ago; Metra still reports it parked at Aurora
  trip("BNSF_BN1299_V1_A", "BNSF", 0, "16:20"), // running 22 minutes late
  trip("BNSF_BN1301_V1_A", "BNSF", 0, "16:40"), // on time
  trip("BNSF_BN1303_V1_A", "BNSF", 0, "17:30"), // canceled
  ...Array.from({ length: 12 }, (_, i) =>
    trip(`BNSF_BN${1305 + i * 2}_V1_A`, "BNSF", 0, gtfsTime(18 * 60 + i * 30).slice(0, 5)),
  ),
  // MD-N away from downtown; 2107 runs past midnight
  trip("MD-N_MN2101_V1_A", "MD-N", 0, "16:50"), // 3 minutes late
  trip("MD-N_MN2103_V1_A", "MD-N", 0, "17:50"),
  trip("MD-N_MN2105_V1_A", "MD-N", 0, "19:50"),
  trip("MD-N_MN2107_V1_A", "MD-N", 0, "23:40"),
  // MD-N toward downtown
  trip("MD-N_MN2100_V1_A", "MD-N", 1, "16:00"), // on time, near Glenview at 5 PM
  trip("MD-N_MN2102_V1_A", "MD-N", 1, "17:30"),
  // Saturday only
  trip("MD-N_MN2200_V1_A", "MD-N", 1, "08:00", "SA"),
  trip("MD-N_MN2201_V1_A", "MD-N", 0, "09:00", "SA"),
];

export const byId = (id: string): TripSpec => {
  const spec = TRIPS.find((t) => t.id === id);
  if (spec === undefined) throw new Error(`No trip ${id}`);
  return spec;
};

const ROUTES = {
  BNSF: ["BNSF", "BNSF Railway", "29C233", "000000"],
  "MD-N": ["MD-N", "Milwaukee District North", "CC5500", "FFFFFF"],
} as const;

const headsign = (spec: TripSpec) => {
  const calls = callsOf(spec);
  return STOPS[calls[calls.length - 1]!.stop][0];
};

export const files: Gtfs.GtfsFiles = {
  "agency.txt": "agency_name,agency_url,agency_timezone\nMetra,https://metra.com,America/Chicago\n",
  "routes.txt": [
    "route_id,route_short_name,route_long_name,route_type,route_color,route_text_color",
    ...Object.entries(ROUTES).map(([id, [short, long, color, text]]) => `${id},${short},${long},2,${color},${text}`),
  ].join("\n"),
  "stops.txt": [
    "stop_id,stop_name,stop_lat,stop_lon,wheelchair_boarding",
    ...Object.entries(STOPS).map(([id, [name, lat, lon]]) => `${id},${name},${lat},${lon},1`),
  ].join("\n"),
  "calendar.txt": [
    "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date",
    "WK,1,1,1,1,1,0,0,20260101,20261231",
    "SA,0,0,0,0,0,1,0,20260101,20261231",
  ].join("\n"),
  "calendar_dates.txt": "service_id,date,exception_type\n",
  "trips.txt": [
    "route_id,service_id,trip_id,trip_headsign,direction_id",
    ...TRIPS.map((t) => `${t.line},${t.service},${t.id},${headsign(t)},${t.direction}`),
  ].join("\n"),
  "stop_times.txt": [
    "trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type",
    ...TRIPS.flatMap((t) =>
      callsOf(t).map((c) => `${t.id},${gtfsTime(c.at)},${gtfsTime(c.at)},${c.stop},${c.sequence},0,0`),
    ),
  ].join("\n"),
};

/** The feed, decoded and indexed exactly as the API does with Metra's */
export const loadFeed = Effect.gen(function* () {
  const tables = yield* Effect.fromResult(Gtfs.decodeTables(files));
  return yield* Effect.fromResult(Feed.build("e2e", tables));
});

export const stopId = Schema.decodeSync(StopId);
export const tripId = Schema.decodeSync(TripId);
export const routeId = Schema.decodeSync(RouteId);
export const serviceDate = Schema.decodeSync(Time.ServiceDate);

export const coordinates = (stop: StopKey) => ({ lat: STOPS[stop][1], lon: STOPS[stop][2] });
