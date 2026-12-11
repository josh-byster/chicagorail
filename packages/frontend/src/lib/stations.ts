/** Finding stations by what riders type, by the same rule as the API and MCP server */

import { matchedAlias, search, type StationName } from '@chicagorail/transit/StationNames';
import type { Stop } from '@/types/transit';

const named = (stop: Stop): StationName => ({
  id: stop.stop_id,
  name: stop.stop_name,
  // Recent stations saved by older versions may not have any
  aliases: stop.also_known_as ?? [],
});

/** Whether something read from storage is a station */
export const isStop = (value: unknown): value is Stop =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Stop).stop_id === 'string' &&
  typeof (value as Stop).stop_name === 'string';

/** Stations matching a name, alias or id, best first */
export const searchStations = (stops: readonly Stop[], query: string): readonly Stop[] => search(stops, query, named);

/** The name that matched, when it isn't the station's own: "Ogilvie" for Chicago OTC */
export const aliasFor = (stop: Stop, query: string): string | undefined => matchedAlias(named(stop), query);
