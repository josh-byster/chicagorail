/**
 * Realtime as Metra would report it, scripted per scenario.
 *
 * Each scenario builds a snapshot for a given "now", so positions are fresh and
 * delays line up with the schedule in feed.ts.
 */
import { Realtime, Time } from "@chicagorail/transit";
import { Option, Schema } from "effect";
import { byId, callsOf, coordinates, routeId, serviceDate, stopId, tripId } from "./feed.ts";

export const SCENARIOS = ["live", "schedule", "empty", "edge", "midnight", "l", "arrived"] as const;
export type Scenario = (typeof SCENARIOS)[number];
export const isScenario = Schema.is(Schema.Literals(SCENARIOS));

/** Friday 2026-11-27, 5:00 PM in Chicago */
export const FRIDAY_5PM = Date.parse("2026-11-27T17:00:00-06:00");

const FRIDAY = serviceDate("2026-11-27");
const THURSDAY = serviceDate("2026-11-26");

interface Running {
  readonly trip: string;
  /** Where it is: part way from one stop (by sequence) to the next, 0..1 */
  readonly between: readonly [from: number, t: number];
  /** Delay in seconds applied from the next stop on */
  readonly delay?: number;
  readonly canceled?: boolean;
  /** A trip update without a delay: Metra still knows the trip but says nothing about timing */
  readonly silent?: boolean;
  /** Stop sequences Metra says the train will not stop at */
  readonly skip?: ReadonlyArray<number>;
  /** Report a position (default) or not */
  readonly position?: boolean;
  /** Report a trip update (default) or not */
  readonly update?: boolean;
  /** The start_date Metra sends: Friday by default, null for none */
  readonly startDate?: Time.ServiceDate | null;
  /** How old the reported position is, in minutes */
  readonly positionAgeMinutes?: number;
}

/** Trains with a position and/or a trip update in the "live" scenario */
const LIVE: ReadonlyArray<Running> = [
  { trip: "BNSF_BN1200_V1_A", between: [5, 0.5], delay: 360 }, // Western Avenue → Union Station, its last leg, 6 min late
  { trip: "BNSF_BN1299_V1_A", between: [2, 0.7], delay: 22 * 60 }, // Western Avenue → Lisle, 22 min late
  { trip: "BNSF_BN1301_V1_A", between: [2, 0.4], delay: 0 }, // on time
  { trip: "BNSF_BN1297_V1_A", between: [6, 0], silent: true }, // parked at Aurora since 3:52
  { trip: "MD-N_MN2101_V1_A", between: [2, 0.5], delay: 180 }, // Western Ave → Glenview, 3 min late
  { trip: "MD-N_MN2100_V1_A", between: [4, 0.05], delay: 0 }, // just leaving Glenview
];

/** 1200 standing at Union Station, where Metra has nothing more to say of when it gets in */
const ARRIVED: ReadonlyArray<Running> = [{ trip: "BNSF_BN1200_V1_A", between: [6, 0], silent: true }];

const CANCELED = ["BNSF_BN1303_V1_A"];

const positionOf = (r: Running, at: number): Realtime.VehiclePosition => {
  const calls = callsOf(byId(r.trip));
  const [from, t] = r.between;
  const a = calls[from - 1]!;
  const b = calls[Math.min(from, calls.length - 1)]!;
  const pa = coordinates(a.stop);
  const pb = coordinates(b.stop);
  return {
    tripId: tripId(r.trip),
    startDate: r.startDate === null ? undefined : (r.startDate ?? FRIDAY),
    latitude: pa.lat + (pb.lat - pa.lat) * t,
    longitude: pa.lon + (pb.lon - pa.lon) * t,
    currentStopSequence: t === 0 ? a.sequence : b.sequence,
    stopId: stopId(t === 0 ? a.stop : b.stop),
    currentStatus: t === 0 ? "stopped_at" : "in_transit_to",
    timestamp: Time.instantFromMillis(at - (r.positionAgeMinutes ?? 0) * 60_000),
  };
};

const updateOf = (r: Running): Realtime.TripUpdate => {
  const calls = callsOf(byId(r.trip));
  const next = Math.min(r.between[0] + (r.between[1] === 0 ? 0 : 1), calls.length);
  return {
    tripId: tripId(r.trip),
    startDate: r.startDate === null ? undefined : (r.startDate ?? FRIDAY),
    canceled: false,
    stopTimeUpdates:
      r.silent || r.delay === undefined
        ? []
        : calls
            .filter((c) => c.sequence >= next)
            .map((c) => ({
              stopSequence: c.sequence,
              stopId: stopId(c.stop),
              arrival: { delay: r.delay! },
              departure: { delay: r.delay! },
              relationship: r.skip?.includes(c.sequence) ? ("skipped" as const) : ("scheduled" as const),
            })),
  };
};

/**
 * What Metra really sends on a bad day, at 5 PM Friday:
 *   1301  two minutes early
 *   2101  three minutes late and skipping Glenview, its next stop
 *   1299  a position but no trip update: on the map, times as scheduled
 *   2102  a trip update (5 min late) but no position yet: late on boards, not on the map
 *   1305  a position 20 minutes old: dropped as stale
 *   9999  a train the schedule does not know: ignored
 *   2105  a 30-minute delay dated Thursday: must not touch Friday's 2105
 */
const EDGE: ReadonlyArray<Running> = [
  { trip: "BNSF_BN1301_V1_A", between: [2, 0.4], delay: -120 },
  { trip: "MD-N_MN2101_V1_A", between: [2, 0.5], delay: 180, skip: [3] },
  { trip: "BNSF_BN1299_V1_A", between: [2, 0.7], update: false },
  { trip: "MD-N_MN2102_V1_A", between: [1, 0], delay: 300, position: false },
  { trip: "BNSF_BN1305_V1_A", between: [1, 0], positionAgeMinutes: 20, update: false },
  { trip: "MD-N_MN2105_V1_A", between: [1, 0], delay: 1800, startDate: THURSDAY, position: false },
];

/** Just past midnight: Friday's 2107 is still out, 15 minutes late, nearly at Northbrook, and Metra sends no start_date */
const MIDNIGHT: ReadonlyArray<Running> = [{ trip: "MD-N_MN2107_V1_A", between: [3, 0.9], delay: 900, startDate: null }];

/** As Metra writes them: tagged with the line, the train only in the headline */
const alertOn = (line: string, title: string, text: string): Realtime.Alert => ({
  id: title, title, text, activePeriods: [], routeIds: [routeId(line)], stopIds: [], tripIds: [],
});
const ALERTS = [
  alertOn("MD-N", "MDN #2101 - Terminating at Deerfield", "MDN train #2101 will not operate past Deerfield. Train #2103 will accommodate customers."),
  alertOn("MD-N", "MDN - Morton Grove Station Construction", "Please use caution near the work area."),
];

const UNKNOWN_TRIP = tripId("BNSF_BN9999_V1_A");

const snapshotOf = (
  running: ReadonlyArray<Running>,
  now: number,
  canceled: ReadonlyArray<string> = [],
  alerts: ReadonlyArray<Realtime.Alert> = [],
): Realtime.Snapshot => ({
  alerts,
  fetchedAt: Time.instantFromMillis(now),
  vehicles: new Map(running.filter((r) => r.position !== false).map((r) => [tripId(r.trip), [positionOf(r, now)]])),
  tripUpdates: new Map([
    ...running.filter((r) => r.update !== false).map((r) => [tripId(r.trip), [updateOf(r)]] as const),
    ...canceled.map(
      (id) => [tripId(id), [{ tripId: tripId(id), startDate: FRIDAY, canceled: true, stopTimeUpdates: [] }]] as const,
    ),
  ]),
});

/** The snapshot a scenario serves at `now`, or none when realtime is unavailable */
export const snapshotFor = (scenario: Scenario, now: number): Option.Option<Realtime.Snapshot> => {
  const fetchedAt = Time.instantFromMillis(now);
  switch (scenario) {
    case "schedule":
    // The L's trains, in server.ts, with nothing from Metra
    case "l":
      return Option.none();
    case "empty":
      return Option.some(Realtime.emptySnapshot(fetchedAt));
    case "live":
      return Option.some(snapshotOf(LIVE, now, CANCELED));
    case "arrived":
      return Option.some(snapshotOf(ARRIVED, now));
    case "midnight":
      return Option.some(snapshotOf(MIDNIGHT, now));
    case "edge": {
      const snapshot = snapshotOf(EDGE, now, [], ALERTS);
      const ghost: Realtime.VehiclePosition = {
        tripId: UNKNOWN_TRIP,
        startDate: FRIDAY,
        latitude: 41.85,
        longitude: -87.9,
        timestamp: Time.instantFromMillis(now),
      };
      return Option.some({
        ...snapshot,
        vehicles: new Map([...snapshot.vehicles, [UNKNOWN_TRIP, [ghost]]]),
        tripUpdates: new Map([
          ...snapshot.tripUpdates,
          [
            UNKNOWN_TRIP,
            [{ tripId: UNKNOWN_TRIP, startDate: FRIDAY, canceled: false, delay: 600, stopTimeUpdates: [] }],
          ],
        ]),
      });
    }
  }
};
