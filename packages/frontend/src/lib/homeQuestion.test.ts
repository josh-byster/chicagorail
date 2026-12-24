import { describe, expect, it } from 'vitest';
import { next, read, replacesHistory, screen, type HomeEvent } from './homeQuestion';

const TODAY = '2026-11-27';

/** Where a run of things a rider does leaves the URL, from a starting one; parameters in alphabetical order */
const after = (start: string, ...events: HomeEvent[]): string => {
  const params = events.reduce((search, event) => next(search, event, TODAY), new URLSearchParams(start));
  params.sort();
  const query = params.toString();
  return query ? `?${query}` : '';
};
const showing = (search: string) => screen(read(new URLSearchParams(search), TODAY));

const enter = (entry: 'trip' | 'destination' | 'station' | 'live'): HomeEvent => ({ type: 'enter', entry });
const choose = (field: 'from' | 'to', stopId: string): HomeEvent => ({ type: 'choose', field, stopId });
const back: HomeEvent = { type: 'back' };

describe('the home page’s question', () => {
  it('starts with nothing asked', () => {
    expect(showing('')).toEqual({ kind: 'start' });
  });

  it('planning a trip asks for one end, then the other', () => {
    expect(showing(after('', enter('trip')))).toEqual({ kind: 'asking', field: 'from' });
    expect(after('', enter('trip'), choose('from', 'NBROOK'))).toBe('?from=NBROOK&view=trip');
    expect(showing('?from=NBROOK&view=trip')).toEqual({ kind: 'asking', field: 'to' });
    expect(after('?from=NBROOK&view=trip', choose('to', 'DEERFIELD'))).toBe('?from=NBROOK&to=DEERFIELD');
    expect(showing('?from=NBROOK&to=DEERFIELD')).toEqual({ kind: 'trip', from: 'NBROOK', to: 'DEERFIELD' });
  });

  it('accepts a destination first and keeps the chosen travel day', () => {
    const start = after('?date=2026-11-28', enter('destination'));
    expect(showing(start)).toEqual({ kind: 'asking', field: 'to' });
    const to = after(start, choose('to', 'CUS'));
    expect(showing(to)).toEqual({ kind: 'asking', field: 'from' });
    expect(after(to, back)).toBe(start);
    expect(after(to, { type: 'pickStation', stopId: 'CUS' })).toBe(to);
    expect(after(to, choose('from', 'NBROOK'))).toBe('?date=2026-11-28&from=NBROOK&to=CUS');
  });

  it('won’t plan a trip from a station to itself', () => {
    expect(after('?from=NBROOK&view=trip', choose('to', 'NBROOK'))).toBe('?from=NBROOK&view=trip');
  });

  it('a station asks which one, then shows its trains', () => {
    expect(showing(after('', enter('station')))).toEqual({ kind: 'asking', field: 'from' });
    expect(after('', enter('station'), choose('from', 'NBROOK'))).toBe('?from=NBROOK');
    expect(showing('?from=NBROOK')).toEqual({ kind: 'board', stopId: 'NBROOK' });
  });

  it('a destination alone is a trip waiting for where it starts', () => {
    expect(showing('?to=DEERFIELD')).toEqual({ kind: 'asking', field: 'from' });
    expect(after('?to=DEERFIELD', choose('from', 'NBROOK'))).toBe('?from=NBROOK&to=DEERFIELD');
    expect(after('?from=NBROOK&to=DEERFIELD', { type: 'clear', field: 'from' })).toBe('?to=DEERFIELD');
  });

  it('links from when departures and arrivals were separate ways in still ask for a station', () => {
    expect(showing('?view=departures')).toEqual({ kind: 'asking', field: 'from' });
    expect(showing('?view=arrivals')).toEqual({ kind: 'asking', field: 'from' });
  });

  it('a station tapped while a way in is waiting answers it', () => {
    expect(after('?view=station', { type: 'pickStation', stopId: 'CUS' })).toBe('?from=CUS');
    expect(after('?view=trip', { type: 'pickStation', stopId: 'CUS' })).toBe('?from=CUS&view=trip');
  });

  it('Back steps out one question at a time', () => {
    expect(after('?from=NBROOK&view=trip', back)).toBe('?view=trip');
    expect(after('?view=trip', back)).toBe('');
    // Escape in the station search
    expect(after('?view=station', back)).toBe('');
    expect(after('?from=NBROOK&to=DEERFIELD&date=2026-11-28&route=MD-N', back)).toBe('');
  });

  it('a train opens over the answer, and Back returns to it', () => {
    const open: HomeEvent = { type: 'openTrain', tripId: 'T1', serviceDate: TODAY };
    expect(after('?from=NBROOK&to=DEERFIELD', open)).toBe('?from=NBROOK&service_date=2026-11-27&to=DEERFIELD&train=T1');
    expect(showing('?from=NBROOK&train=T1')).toEqual({ kind: 'train', tripId: 'T1', serviceDate: null });
    expect(after('?from=NBROOK&to=DEERFIELD', open, back)).toBe('?from=NBROOK&to=DEERFIELD');
    expect(after('?view=live', open, back)).toBe('?view=live');
    // Opened from the start page or a link: Back goes home
    expect(after('', open, back)).toBe('');
  });

  it('asking about another station closes the open train and the line filter', () => {
    expect(after('?from=A&to=C&route=R&train=T&service_date=2026-11-27&date=2026-11-28', choose('from', 'B'))).toBe(
      '?date=2026-11-28&from=B&to=C'
    );
    expect(after('?from=A&train=T&service_date=2026-11-27', { type: 'pickStation', stopId: 'B' })).toBe('?from=B');
  });

  it('clearing one end of a trip keeps the other, and the date', () => {
    expect(after('?from=NB&to=CUS&date=2026-09-20&route=MD-N', { type: 'clear', field: 'to' })).toBe(
      '?date=2026-09-20&from=NB'
    );
    expect(showing('?from=NB&date=2026-09-20')).toEqual({ kind: 'board', stopId: 'NB' });
  });

  it('swapping reverses the trip, on the same day, for every line', () => {
    expect(after('?from=NBROOK&to=CUS&date=2026-11-28&route=MD-N', { type: 'swap' })).toBe(
      '?date=2026-11-28&from=CUS&to=NBROOK'
    );
  });

  it('keeps today out of the URL, and a date or line doesn’t add a step to go Back through', () => {
    expect(after('?from=A&date=2026-11-28', { type: 'setDate', date: TODAY })).toBe('?from=A');
    expect(after('?from=A', { type: 'setDate', date: '2026-11-28' })).toBe('?date=2026-11-28&from=A');
    expect(replacesHistory({ train: null }, { type: 'setDate', date: TODAY })).toBe(true);
    expect(replacesHistory({ train: null }, { type: 'setRoute', route: 'MD-N' })).toBe(true);
    expect(replacesHistory({ train: null }, back)).toBe(false);
  });

  it('goes Back from a train to what it was opened from, not to the train before it', () => {
    const open: HomeEvent = { type: 'openTrain', tripId: 'B', serviceDate: TODAY };
    expect(replacesHistory({ train: null }, open)).toBe(false);
    expect(replacesHistory({ train: { tripId: 'A', serviceDate: TODAY } }, open)).toBe(true);
    expect(replacesHistory({ train: { tripId: 'A', serviceDate: TODAY } }, { type: 'pickStation', stopId: 'CUS' })).toBe(false);
  });

  it('reads a date that isn’t a real one as today', () => {
    expect(read(new URLSearchParams('?date=2026-02-30'), TODAY).date).toBe(TODAY);
  });

  it('the live list stays until a station is asked about', () => {
    expect(showing('?view=live')).toEqual({ kind: 'live' });
    expect(after('?view=live', { type: 'pickStation', stopId: 'CUS' })).toBe('?from=CUS');
  });
});
