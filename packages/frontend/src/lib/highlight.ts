/** Which part of a station's name matches what's typed, by the same reading of both as the search itself */

import { normalize } from '@chicagorail/transit/StationNames';

/** Start and end of the match in `name`; the start of a word before the middle of one. Null when it's not in the name. */
export function matchIn(name: string, query: string): [start: number, end: number] | null {
  const q = normalize(query);
  if (!q) return null;
  let plain = '';
  /** For each character of `plain`, where it came from */
  const from: number[] = [];
  let at = 0;
  for (const char of name) {
    const letters = normalize(char);
    // Punctuation and spaces between words read as one space
    const adds = letters || (plain && !plain.endsWith(' ') ? ' ' : '');
    plain += adds;
    for (let i = 0; i < adds.length; i++) from.push(at);
    at += char.length;
  }
  const word = ` ${plain}`.indexOf(` ${q}`);
  const start = word >= 0 ? word : plain.indexOf(q);
  if (start < 0) return null;
  return [from[start], from[start + q.length - 1] + 1];
}
