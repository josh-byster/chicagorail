/** Every station and line on the map, Metra's and the L's. They share no ids. */

import { cta } from './cta';
import { network } from './network';

export const stationById = (id: string) => network.stationById.get(id) ?? cta.stationById.get(id);

export const lineColor = (id: string): string | undefined => (network.lineById.get(id) ?? cta.lineById.get(id))?.color;

/** The lines that stop at every one of these stations, or at any if none stops at all; null without stations */
export function linesThrough(stationIds: readonly string[]): string[] | null {
  if (stationIds.length === 0) return null;
  const each = stationIds.map((id) => stationById(id)?.lines ?? []);
  const shared = each[0].filter((line) => each.every((at) => at.includes(line)));
  return shared.length > 0 ? shared : each.flat();
}
