/**
 * The question the home page is answering, and how each thing a rider does
 * changes it.
 *
 * The question lives in the URL (see `links.ts`), so Back, reloads and shared
 * links all work, and Back is the browser's own (`useSteps`). Everything that changes it goes through `next`: picking or
 * clearing a station, swapping, opening a train, stepping back, a way in from
 * the start page. Nothing else decides what a change leaves behind.
 */

import { entryPointFrom, withQuery, type EntryPoint, type HomeQuery } from './links';
import { dayFrom } from './serviceDay';

export type StationField = 'from' | 'to';

export interface Question {
  from: string | null;
  to: string | null;
  /** The service day being shown, YYYY-MM-DD */
  date: string;
  /** One line only */
  route: string | undefined;
  /** The train open over everything else; without a service date, its current run */
  train: { tripId: string; serviceDate: string | null } | null;
  /** The way in taken from the start page, until there's a question to answer */
  entry: EntryPoint | null;
}

export function read(search: URLSearchParams, today: string): Question {
  const tripId = search.get('train');
  const from = search.get('from');
  const to = search.get('to');
  return {
    from,
    // From a station to itself is just the station
    to: to === from ? null : to,
    date: dayFrom(search.get('date'), today),
    route: search.get('route') ?? undefined,
    train: tripId ? { tripId, serviceDate: search.get('service_date') } : null,
    entry: entryPointFrom(search.get('view')),
  };
}

const noStations = (q: Question) => !q.from && !q.to;

/**
 * Which station is still needed; null once there's enough to answer. A
 * destination alone is a trip still waiting for where it starts.
 */
export function asking(q: Question): StationField | null {
  if (q.to && !q.from) return 'from';
  switch (q.entry) {
    case 'trip':
      return !q.from ? 'from' : !q.to ? 'to' : null;
    case 'destination':
      return !q.to ? 'to' : null;
    case 'station':
      return noStations(q) ? 'from' : null;
    default:
      return null;
  }
}

/** What the page shows for a question */
export type Screen =
  /** Nothing asked yet: the start page over the map */
  | { kind: 'start' }
  | { kind: 'train'; tripId: string; serviceDate: string | null }
  /** Trains running now */
  | { kind: 'live' }
  /** Waiting for a station */
  | { kind: 'asking'; field: StationField }
  /**
   * A station's trains. One board, not departures and arrivals: at a station
   * along the line a train arrives and leaves at the same moment
   */
  | { kind: 'board'; stopId: string }
  | { kind: 'trip'; from: string; to: string };

export function screen(q: Question): Screen {
  if (q.train) return { kind: 'train', ...q.train };
  const field = asking(q);
  if (field) return { kind: 'asking', field };
  if (q.from && q.to) return { kind: 'trip', from: q.from, to: q.to };
  if (q.from) return { kind: 'board', stopId: q.from };
  return q.entry === 'live' ? { kind: 'live' } : { kind: 'start' };
}

export type HomeEvent =
  /** A starting point on the home page */
  | { type: 'enter'; entry: EntryPoint }
  /** A station picked for one field: in its search, or ⌘K */
  | { type: 'choose'; field: StationField; stopId: string }
  /** A station tapped on the map or among a train's stops, or found from the start page */
  | { type: 'pickStation'; stopId: string }
  | { type: 'clear'; field: StationField }
  | { type: 'swap' }
  | { type: 'openTrain'; tripId: string; serviceDate: string }
  /** Back, with nothing of ours behind this screen to go to: one step out */
  | { type: 'back' }
  | { type: 'setDate'; date: string }
  | { type: 'setRoute'; route: string | undefined };

/** Asking about other stations: whatever train, line or way in was being looked at no longer applies */
export const forStations = (stations: Pick<HomeQuery, 'from' | 'to'>, view: EntryPoint | null = null): HomeQuery => ({
  ...stations,
  route: null,
  train: null,
  service_date: null,
  view,
});

const RESET = 'reset';

/** A station for the way in that's waiting for one; planning a trip then asks for the other end */
function answer(q: Question, field: StationField, stopId: string): HomeQuery | null {
  if (field === 'from' && stopId === q.to) return null;
  if (field === 'from') return forStations({ from: stopId }, q.entry === 'trip' && !q.to ? 'trip' : null);
  return stopId === q.from ? null : forStations({ to: stopId }, q.entry === 'destination' && !q.from ? 'destination' : null);
}

function changes(q: Question, event: HomeEvent): HomeQuery | typeof RESET | null {
  const waitingFor = asking(q);
  switch (event.type) {
    case 'enter':
      return { view: event.entry };
    case 'choose':
      return waitingFor ? answer(q, waitingFor, event.stopId) : forStations({ [event.field]: event.stopId });
    case 'pickStation':
      return waitingFor && !q.train ? answer(q, waitingFor, event.stopId) : forStations({ from: event.stopId, to: null });
    case 'clear':
      return forStations({ [event.field]: null });
    case 'swap':
      return forStations({ from: q.to, to: q.from });
    case 'openTrain':
      return { train: event.tripId, service_date: event.serviceDate };
    case 'back':
      // From a train opened off a board, trip or list, back to that
      if (q.train && (q.from || q.to || q.entry)) return { train: null, service_date: null };
      // Planning a trip, from asking for its destination back to asking for its origin
      if (q.entry === 'trip' && waitingFor === 'to') return forStations({ from: null }, 'trip');
      if (q.entry === 'destination' && waitingFor === 'from') return forStations({ to: null }, 'destination');
      // Otherwise back to the start, on today
      return RESET;
    case 'setDate':
      return { date: event.date };
    case 'setRoute':
      return { route: event.route ?? null };
  }
}

/** The question after something a rider did, as the URL's query */
export function next(search: URLSearchParams, event: HomeEvent, today: string): URLSearchParams {
  const change = changes(read(search, today), event);
  if (change === RESET) return new URLSearchParams();
  const params = withQuery(search, change ?? {});
  // Today is the default, so it stays out of the URL
  if (params.get('date') === today) params.delete('date');
  return params;
}

/**
 * Picking a date or a line, or turning a trip around, refines what's on screen rather than asking something new, so
 * Back skips it. So does going from train to train on the map: Back closes the train, however many were looked at.
 */
export const replacesHistory = (q: Pick<Question, 'train'>, event: HomeEvent): boolean =>
  event.type === 'setDate' || event.type === 'setRoute' || event.type === 'swap' || (event.type === 'openTrain' && q.train !== null);

/** The home page's path after an event, from wherever the site is */
export function pathAfter(search: URLSearchParams, event: HomeEvent, today: string): string {
  const query = next(search, event, today).toString();
  return query ? `/?${query}` : '/';
}
