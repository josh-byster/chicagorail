/**
 * Names riders use for Metra stations that differ from the GTFS stop_name.
 * Searched like names and returned as `also_known_as`. Keys that are not in
 * the loaded feed are ignored.
 */
import type { Queries } from "@chicagorail/transit"
import { StopId } from "@chicagorail/transit"
import { Schema } from "effect"

const raw: Record<string, ReadonlyArray<string>> = {
  OTC: ["Ogilvie", "Ogilvie Transportation Center", "Northwestern Station"],
  CUS: ["Union Station"],
  LSS: ["LaSalle", "LaSalle St Station"],
  MILLENNIUM: ["Randolph Street", "Millennium Park"],
  VANBUREN: ["Van Buren Street"],
  MUSEUM: ["Roosevelt", "11th Street", "Museum Campus"],
  OHARE: ["O'Hare", "O'Hare Airport", "ORD"],
  // Hyde Park has three; which is nearest is for the rider to say
  "51ST-53RD": ["Hyde Park"],
  "55-56-57TH": ["Hyde Park", "Museum of Science and Industry"],
  "59TH-UP": ["Hyde Park", "University of Chicago"]
}

const decodeStopId = Schema.decodeSync(StopId)

export const metraAliases: Queries.StopAliases = new Map(
  Object.entries(raw).map(([id, names]) => [decodeStopId(id), names])
)
