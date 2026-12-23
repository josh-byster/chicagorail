import { describe, expect, it } from 'vitest';
import type { GetTripDetailsResponse, LiveCall, TripProgress, TripStop } from '@/types/transit';
import { foldedStops, hasPassed, headline, placeBetween, waitFigure, withLastWord } from './trainInfo';

const at = (hhmm: string) => `2026-11-27T${hhmm}:00-06:00`;
const ms = (hhmm: string) => Date.parse(at(hhmm));
const stop = (name: string, time: string, realtime?: LiveCall['realtime']): TripStop => ({
  stop: { stop_id: name, stop_name: name, stop_desc: '', also_known_as: [] },
  stop_sequence: 0,
  call: { scheduled: at(time), realtime },
});
const skipped = { status: 'skipped', delay_seconds: 0 } as const;
const late = (time: string) => ({ status: 'late', delay_seconds: 600, predicted_time: at(time) }) as const;

const trip = (stops: TripStop[], progress: TripProgress, canceled = false): GetTripDetailsResponse => ({
  trip_id: 't',
  train_number: '1',
  route: { route_id: 'BNSF', route_short_name: 'BNSF', route_long_name: 'BNSF', route_color: '29C233', route_text_color: '000000' },
  trip_headsign: 'C',
  service_date: '2026-11-27',
  canceled,
  alerts: [],
  lineAlerts: [],
  direction: null,
  stops,
  progress,
});

describe('placeBetween', () => {
  const stops = [stop('A', '17:00'), stop('B', '17:10'), stop('C', '17:20')];

  it('is between the last stop and the next one, by time', () => {
    expect(placeBetween(stops, 1, ms('17:05'))).toEqual({ index: 0, fraction: 0.5 });
    expect(placeBetween(stops, 2, ms('17:15'))).toEqual({ index: 1, fraction: 0.5 });
  });

  it('waits at the next stop until the API says it has moved on, and never starts behind the last', () => {
    expect(placeBetween(stops, 1, ms('17:30'))).toEqual({ index: 0, fraction: 1 });
    expect(placeBetween(stops, 2, ms('17:01'))).toEqual({ index: 1, fraction: 0 });
  });

  it('takes a late train to have left its last stop as late as it will reach the next', () => {
    const running = [stops[0], stop('B', '17:10', late('17:20'))];
    expect(placeBetween(running, 1, ms('17:10'))).toEqual({ index: 0, fraction: 0 });
    expect(placeBetween(running, 1, ms('17:15'))).toEqual({ index: 0, fraction: 0.5 });
  });

  it('counts back a usual leg for an L train, whose lateness is unknown', () => {
    const live = (name: string, time: string): TripStop => ({ ...stop(name, time), call: { scheduled: at(time), live: true } });
    // Every leg takes 2 minutes and it is running 12 behind: it left B a minute ago, not 13
    const running = [stop('A', '17:00'), stop('B', '17:02'), live('C', '17:16'), live('D', '17:18')];
    expect(placeBetween(running, 2, ms('17:15'))).toEqual({ index: 1, fraction: 0.5 });
  });

  it('runs through a stop it skips', () => {
    const running = [stops[0], stop('B', '17:10', skipped), stops[2]];
    expect(placeBetween(running, 2, ms('17:05'))).toEqual({ index: 0, fraction: 0.5 });
    expect(placeBetween(running, 2, ms('17:15'))).toEqual({ index: 1, fraction: 0.5 });
  });

  it('sits at the first stop before anything is behind it', () => {
    expect(placeBetween(stops, 0, ms('17:05'))).toEqual({ index: 0, fraction: 0 });
  });
});

describe('foldedStops', () => {
  it('folds away a long tail but keeps the last stop made', () => {
    expect([0, 1, 3, 4, 20].map(foldedStops)).toEqual([0, 0, 0, 3, 19]);
  });
});

describe('waitFigure', () => {
  it('is minutes, then now; an hour or more is a time', () => {
    expect(waitFigure(at('17:11'), ms('17:00'))).toEqual({ value: '11', unit: 'min' });
    expect(waitFigure(at('17:00'), ms('17:00'))).toEqual({ value: 'Now' });
    expect(waitFigure(at('18:00'), ms('17:00'))).toEqual({ value: '6:00', unit: 'PM' });
  });
});

describe('headline', () => {
  const stops = [stop('A', '17:00'), stop('B', '17:10'), stop('C', '17:20')];
  const running = (stop_index: number) => ({ state: 'running', stop_index, source: 'reported' }) as const;

  it('is the next stop and how long, until it gets there', () => {
    expect(headline(trip(stops, running(1)), true, ms('17:05'))).toMatchObject({ label: 'Next stop', stop: stops[1], value: '5' });
    expect(headline(trip(stops, running(2)), true, ms('17:15'))).toMatchObject({ label: 'Last stop', stop: stops[2] });
    expect(headline(trip(stops, running(1)), true, ms('17:10'))).toMatchObject({ label: 'Arriving', value: 'Now' });
  });

  it('isn’t arriving once the time has gone with no word: it was due then', () => {
    expect(headline(trip(stops, running(1)), true, ms('17:12'))).toMatchObject({ label: 'Was due', stop: stops[1], value: '5:10', unit: 'PM' });
    const predicted = [stops[0], stop('B', '17:00', late('17:10')), stops[2]];
    expect(headline(trip(predicted, running(1)), true, ms('17:10'))).toMatchObject({ label: 'Arriving', value: 'Now' });
    expect(headline(trip(predicted, running(1)), true, ms('17:12'))).toMatchObject({ label: 'Was due', value: '5:10' });
  });

  it('quotes the timetable when nobody knows where the train is', () => {
    expect(headline(trip(stops, running(1)), false, ms('17:05'))).toMatchObject({
      label: 'Scheduled arrival',
      stop: stops[2],
      value: '5:20',
    });
  });

  it('says a train arrived only when the railroad has said something', () => {
    const finished = { state: 'finished', stop_index: null, source: null } as const;
    expect(headline(trip(stops, finished), false, ms('18:00'))).toMatchObject({ label: 'Was due', value: '5:20' });
    const told = [stops[0], stop('C', '17:20', late('17:30'))];
    expect(headline(trip(told, finished), false, ms('18:00'))).toMatchObject({ label: 'Arrived', value: '5:30' });
  });

  it('counts down to leaving, and a canceled train is only that', () => {
    const waiting = { state: 'not_started', stop_index: null, source: null } as const;
    expect(headline(trip(stops, waiting), false, ms('16:50'))).toMatchObject({ label: 'Leaves', stop: stops[0], value: '10' });
    expect(headline(trip(stops, waiting, true), false, ms('16:50'))).toEqual({ label: 'This train', value: 'Canceled' });
  });
});

describe('hasPassed', () => {
  it('is every stop once the train is in, and none before it leaves', () => {
    const passed = (progress: TripProgress) => [0, 1, 2].map((index) => hasPassed(progress, index));
    expect(passed({ state: 'not_started', stop_index: null, source: null })).toEqual([false, false, false]);
    expect(passed({ state: 'running', stop_index: 2, source: 'reported' })).toEqual([true, true, false]);
    expect(passed({ state: 'finished', stop_index: null, source: null })).toEqual([true, true, true]);
  });
});

describe('withLastWord', () => {
  const [a, b] = [stop('A', '17:00'), stop('B', '17:20')];
  const comingIn = { state: 'running', stop_index: 1, source: 'reported' } as const;
  const finished = { state: 'finished', stop_index: null, source: null } as const;
  const told = trip([a, stop('B', '17:20', late('17:30'))], comingIn);
  const end = (before: GetTripDetailsResponse | undefined, now: GetTripDetailsResponse, time: string) =>
    withLastWord(before, now, ms(time)).stops[1].call.realtime?.predicted_time;

  it('keeps when a train was last heard to get in, on its way there and once it’s in', () => {
    expect(end(told, trip([a, b], comingIn), '17:29')).toBe(at('17:30'));
    expect(end(told, trip([a, b], finished), '17:31')).toBe(at('17:30'));
  });

  it('gives way to anything newer, and never says a train still on its way got there', () => {
    expect(end(told, trip([a, stop('B', '17:20', late('17:33'))], comingIn), '17:29')).toBe(at('17:33'));
    expect(end(told, trip([a, stop('B', '17:20', skipped)], comingIn), '17:29')).toBeUndefined();
    expect(end(told, trip([a, b], finished), '17:21')).toBeUndefined();
    expect(end(told, trip([a, b], { ...comingIn, stop_index: 0 }), '17:10')).toBeUndefined();
    expect(end(undefined, trip([a, b], finished), '17:31')).toBeUndefined();
  });
});
