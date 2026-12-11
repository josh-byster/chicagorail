/**
 * The home page's URL: the question it's answering.
 *
 * ?from= &to= stations, &date= the service day, &route= one line only, and
 * &train= &service_date= the train open over it all.
 */

export interface HomeQuery {
  from?: string | null;
  to?: string | null;
  date?: string | null;
  route?: string | null;
  train?: string | null;
  service_date?: string | null;
}

/** A query with some parts changed: null takes a part out, undefined leaves it */
export function withQuery(search: string | URLSearchParams, changes: HomeQuery): URLSearchParams {
  const params = new URLSearchParams(search);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) params.delete(key);
    else if (value !== undefined) params.set(key, value);
  }
  return params;
}

/** Asking about other stations: whatever train or line was being looked at no longer applies */
export const forStations = (stations: Pick<HomeQuery, 'from' | 'to'>): HomeQuery => ({
  ...stations,
  route: null,
  train: null,
  service_date: null,
});

/** The home page, with changes to the query it's coming from */
export function homePath(changes: HomeQuery, search: string | URLSearchParams = ''): string {
  const query = withQuery(search, changes).toString();
  return query ? `/?${query}` : '/';
}

/**
 * Opens a train over whatever's being looked at. The service date says which
 * day's run it is; after midnight that's the previous calendar day.
 */
export const trainPath = (tripId: string, serviceDate: string, search = ''): string =>
  homePath({ train: tripId, service_date: serviceDate }, search);
