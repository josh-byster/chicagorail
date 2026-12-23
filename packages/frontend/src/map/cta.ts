/** The L on the ground, from CTA's schedule (cta.json, built by `pnpm geo:cta`) */

import ctaData from './cta.json';
import type { NetworkStation } from './network';

type Point = [lon: number, lat: number];

const { lines, stations, tracks } = ctaData as unknown as {
  lines: { id: string; name: string; color: string }[];
  stations: NetworkStation[];
  /** Stretches of track, each with the lines that share it */
  tracks: { lines: string[]; path: Point[] }[];
};
const lineById = new Map(lines.map((l) => [l.id, l]));

export const cta = {
  lines,
  lineById,
  /** With CTA's full names: several stations share one, so "Damen (Blue)" */
  stations,
  tracks,
  stationById: new Map(stations.map((s) => [s.id, s])),
  /** Each line on each stretch, and how many places it stands from the middle of the lines there */
  lanes: tracks.flatMap(({ lines: shared, path }) =>
    shared.map((id, i) => ({ line: lineById.get(id)!, place: i - (shared.length - 1) / 2, path }))
  ),
};

/** Whether a station is the L's rather than Metra's */
export const isL = (stationId: string | null | undefined): boolean => !!stationId && cta.stationById.has(stationId);

/** "Damen (Blue)" → "Damen", where its place or its lines already say which. Metra's "47th St. (Kenwood)" stays whole. */
export const withoutLines = (name: string): string =>
  name.replace(/ \((Red|Blue|Brown|Green|Orange|Pink|Purple|Yellow)\b[^)]*\)$/, '');
