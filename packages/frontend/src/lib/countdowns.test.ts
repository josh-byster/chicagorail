import { expect, it } from 'vitest';
import type { BoardRow } from '@/types/transit';
import { byLine, countdowns, shortWait } from './countdowns';

const NOW = Date.parse('2026-11-27T17:00:00-06:00');
const row = (line: string, place: string, minutes: number, direction: 0 | 1 = 0): BoardRow => ({
  direction,
  tripId: `${line}-${minutes}`,
  trainNumber: null,
  serviceDate: '2026-11-27',
  call: { scheduled: new Date(NOW + minutes * 60_000).toISOString() },
  route: { route_id: line, route_short_name: line, route_long_name: `${line} Line`, route_color: 'C60C30', route_text_color: 'FFFFFF' },
  place,
  alerts: [],
});
const read = (rows: BoardRow[]) => countdowns(rows, NOW).map(({ next, wait, then }) => [next.place, wait, then]);

it('groups trains by where they go, and counts down to the next three', () => {
  const rows = [row('Red', 'Howard', 0.5), row('Red', '95th', 4), row('Red', 'Howard', 9), row('Red', 'Howard', 17), row('Red', 'Howard', 25)];
  expect(read(rows)).toEqual([
    ['95th', '4 min', null],
    ['Howard', 'Due', 'then 9, 17 min'],
  ]);
});

it('drops trains that have gone, and gives the time of one that is hours away', () => {
  expect(read([row('P', 'Linden', -1), row('P', 'Linden', 300)])).toEqual([['Linden', '10:00 PM', null]]);
});

it('leaves out a place hours off when a train the same way comes sooner', () => {
  const rows = [row('Blue', 'Forest Park', 3), row('Blue', 'Racine', 90), row('Blue', 'UIC-Halsted', 20), row('Blue', "O'Hare", 200, 1), row('Brn', 'Kimball', 4), row('Brn', 'Loop', 300)];
  expect(read(rows).map(([place]) => place)).toEqual(['Forest Park', "O'Hare", 'UIC-Halsted', 'Kimball', 'Loop']);
});

it('keeps lines to the same place apart', () => {
  expect(read([row('Brn', 'Loop', 3), row('P', 'Loop', 2)])).toHaveLength(2);
});

it('puts each line on one sign, whatever its number of destinations', () => {
  const board = countdowns([row('Red', 'Howard', 3), row('Blue', 'O\'Hare', 2), row('Red', '95th', 4)], NOW);
  expect(byLine(board).map(({ row: r, first, last }) => [r.next.place, first, last])).toEqual([
    ["O'Hare", true, true],
    ['95th', true, false],
    ['Howard', false, true],
  ]);
});

it('counts down only to trains within the hour', () => {
  const at = (minutes: number) => shortWait(new Date(NOW + minutes * 60_000).toISOString(), NOW);
  expect([at(-1), at(0.9), at(1), at(59), at(60)]).toEqual(['Now', 'Now', '1 min', '59 min', null]);
});
