/**
 * The API over a real socket, as browsers and other clients meet it: CORS for
 * the website's origin, cache headers and 304s, RFC 9457 problems, the docs.
 * Handler logic is covered in packages/api; this is what only HTTP shows.
 */
import { FRIDAY_5PM } from '../src/scenarios.ts';
import { API, expect, switchTo, test } from './support.ts';

const ORIGIN = 'https://chicagorail.app';

test.beforeEach(() => switchTo('live', FRIDAY_5PM));

test.describe('CORS', () => {
  test('a preflight from any origin is allowed for reads, for a day', async ({ request }) => {
    const response = await request.fetch(`${API}/v1/stops/NBROOK/departures`, {
      method: 'OPTIONS',
      headers: { origin: ORIGIN, 'access-control-request-method': 'GET' },
    });
    expect(response.status()).toBeLessThan(300);
    const headers = response.headers();
    expect(headers['access-control-allow-origin']).toBe('*');
    expect(headers['access-control-allow-methods']).toMatch(/GET/);
    expect(headers['access-control-allow-methods']).not.toMatch(/POST|PUT|DELETE/);
    expect(headers['access-control-max-age']).toBe('86400');
  });

  test('responses let the browser read the ETag', async ({ request }) => {
    const response = await request.get(`${API}/v1/stops/NBROOK`, { headers: { origin: ORIGIN } });
    expect(response.headers()['access-control-allow-origin']).toBe('*');
    expect(response.headers()['access-control-expose-headers']).toMatch(/etag/i);
  });

  test('errors carry CORS headers too, so the website can read them', async ({ request }) => {
    const response = await request.get(`${API}/v1/stops/NOPE`, { headers: { origin: ORIGIN } });
    expect(response.status()).toBe(404);
    expect(response.headers()['access-control-allow-origin']).toBe('*');
  });
});

test.describe('Caching', () => {
  for (const [path, cacheControl] of [
    ['/v1/stops/NBROOK/departures', 'public, max-age=15'],
    ['/v1/stops/NBROOK/arrivals', 'public, max-age=15'],
    ['/v1/trips?origin=NBROOK&destination=DEERFIELD', 'public, max-age=15'],
    ['/v1/trips/MD-N_MN2101_V1_A/2026-11-27', 'public, max-age=15'],
    ['/v1/vehicles', 'public, max-age=10'],
    ['/v1/stops/NBROOK/reachable?role=origin', 'public, max-age=300'],
    ['/v1/stops', 'public, max-age=3600'],
    ['/v1/routes/BNSF', 'public, max-age=3600'],
    ['/v1/feed', 'no-store'],
    ['/health', 'no-store'],
    ['/v1/stops/NOPE', 'no-store'],
  ] as const) {
    test(`${path} → ${cacheControl}`, async ({ request }) => {
      const response = await request.get(`${API}${path}`);
      expect(response.headers()['cache-control']).toBe(cacheControl);
    });
  }

  test('schedule data answers 304 to its own ETag, and 200 to a stale one', async ({ request }) => {
    const first = await request.get(`${API}/v1/routes`);
    const etag = first.headers()['etag']!;
    expect(etag).toMatch(/^W\/"[0-9a-f]{16}"$/);
    const again = await request.get(`${API}/v1/routes`, { headers: { 'if-none-match': etag } });
    expect(again.status()).toBe(304);
    expect(await again.body()).toHaveLength(0);
    expect(again.headers()['etag']).toBe(etag);
    const stale = await request.get(`${API}/v1/routes`, { headers: { 'if-none-match': 'W/"0000000000000000"' } });
    expect(stale.status()).toBe(200);
  });

  test('different answers have different ETags', async ({ request }) => {
    const a = await request.get(`${API}/v1/stops/NBROOK`);
    const b = await request.get(`${API}/v1/stops/DEERFIELD`);
    expect(a.headers()['etag']).not.toBe(b.headers()['etag']);
  });
});

test.describe('Problems', () => {
  for (const [path, status, type, field] of [
    ['/v1/stops/NOPE', 404, 'stop-not-found', { stop_id: 'NOPE' }],
    ['/v1/stops/NOPE/departures', 404, 'stop-not-found', { stop_id: 'NOPE' }],
    ['/v1/routes/NOPE', 404, 'route-not-found', { route_id: 'NOPE' }],
    ['/v1/stops/NBROOK/departures?route_id=NOPE', 404, 'route-not-found', { route_id: 'NOPE' }],
    ['/v1/trips/NOPE_1', 404, 'trip-not-found', { trip_id: 'NOPE_1' }],
    // A weekday train on a Sunday
    ['/v1/trips/MD-N_MN2101_V1_A/2026-11-29', 404, 'trip-not-running', { service_date: '2026-11-29' }],
    [
      '/v1/stops/NBROOK/departures?after=2026-11-27T18:00:00-06:00&before=2026-11-27T17:00:00-06:00',
      400,
      'invalid-request',
      {},
    ],
  ] as const) {
    test(`${path} is a ${status} ${type}`, async ({ request }) => {
      const response = await request.get(`${API}${path}`);
      expect(response.status()).toBe(status);
      expect(response.headers()['content-type']).toMatch(/^application\/problem\+json/);
      const body = await response.json();
      expect(body).toMatchObject({ type: `https://api.chicagorail.app/problems/${type}`, status, ...field });
      expect(typeof body.title).toBe('string');
    });
  }

  for (const query of ['limit=0', 'limit=101', 'limit=abc', 'after=yesterday', 'after=2026-11-27T17:00:00', 'service_date=2026-02-30']) {
    test(`a bad query (${query}) is a 400 problem, never a 500`, async ({ request }) => {
      const response = await request.get(`${API}/v1/stops/NBROOK/departures?${query}`);
      expect(response.status()).toBe(400);
      expect(response.headers()['content-type']).toMatch(/^application\/problem\+json/);
    });
  }

  test('trips need both ends', async ({ request }) => {
    const response = await request.get(`${API}/v1/trips?origin=NBROOK`);
    expect(response.status()).toBe(400);
  });

  test('writes are not allowed', async ({ request }) => {
    const response = await request.post(`${API}/v1/stops`, { data: {} });
    expect(response.status()).toBeGreaterThanOrEqual(400);
    expect(response.status()).toBeLessThan(500);
  });
});

test.describe('System', () => {
  test('the root redirects to the docs, which load', async ({ request }) => {
    const root = await request.get(`${API}/`, { maxRedirects: 0 });
    expect(root.status()).toBe(302);
    expect(root.headers()['location']).toBe('/docs');
    const docs = await request.get(`${API}/docs`);
    expect(docs.ok()).toBe(true);
    expect(docs.headers()['content-type']).toMatch(/text\/html/);
  });

  test('the OpenAPI document describes every endpoint the website calls', async ({ request }) => {
    const spec = await (await request.get(`${API}/v1/openapi.json`)).json();
    expect(spec.info.title).toBe('Chicago Rail API');
    for (const path of [
      '/v1/stops',
      '/v1/stops/{stop_id}',
      '/v1/stops/{stop_id}/reachable',
      '/v1/stops/{stop_id}/departures',
      '/v1/stops/{stop_id}/arrivals',
      '/v1/trips',
      '/v1/trips/{trip_id}',
      '/v1/trips/{trip_id}/{service_date}',
      '/v1/vehicles',
    ]) {
      expect(Object.keys(spec.paths)).toContain(path);
    }
  });

  test('health and feed say what is loaded and whether realtime is flowing', async ({ request }) => {
    const health = await (await request.get(`${API}/health`)).json();
    expect(health).toEqual({ status: 'ok', schedule_version: 'e2e' });
    const live = await (await request.get(`${API}/v1/feed`)).json();
    expect(live.schedule).toMatchObject({ version: 'e2e', agency_name: 'Metra', timezone: 'America/Chicago' });
    expect(live.realtime.available).toBe(true);

    await switchTo('schedule', FRIDAY_5PM);
    const down = await (await request.get(`${API}/v1/feed`)).json();
    expect(down.realtime.available).toBe(false);
    const board = await (await request.get(`${API}/v1/stops/NBROOK/departures`)).json();
    expect(board.realtime.available).toBe(false);
    for (const event of board.events) expect(event.realtime.state).toBe('scheduled');
  });

  test('times are written with Chicago’s offset', async ({ request }) => {
    const board = await (await request.get(`${API}/v1/stops/NBROOK/departures?limit=1`)).json();
    expect(board.events[0].scheduled).toBe('2026-11-27T17:26:00-06:00');
    expect(board.events[0].realtime).toMatchObject({ state: 'late', delay_seconds: 180, predicted: '2026-11-27T17:29:00-06:00' });
  });
});
