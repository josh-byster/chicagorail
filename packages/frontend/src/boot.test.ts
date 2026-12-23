import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_CONFIG } from '@/config';
import { queries } from '@/lib/queries';
import { chicagoToday } from '@/lib/time';

/** What index.html runs before the site's own code is there */
const script = /<script>([\s\S]*?)<\/script>/
  .exec(readFileSync(resolve(__dirname, '../index.html'), 'utf8'))![1]
  .replace(/%VITE_API_ORIGIN%/g, API_CONFIG.origin);

const open = (path: string): string[] => {
  window.history.replaceState(null, '', path);
  new Function(script)();
  return [...document.head.querySelectorAll<HTMLLinkElement>('link[rel=preload]')].map((link) => link.href);
};

/** What the site itself then asks for */
async function asked(...wanted: { queryFn?: unknown }[]): Promise<string[]> {
  const urls: string[] = [];
  const { fetch } = globalThis;
  globalThis.fetch = ((request: Request) => {
    urls.push(request.url);
    return Promise.reject(new DOMException('Only the address matters', 'AbortError'));
  }) as typeof fetch;
  for (const { queryFn } of wanted) {
    await (queryFn as (context: { signal: AbortSignal }) => Promise<unknown>)({ signal: new AbortController().signal }).catch(() => {});
  }
  globalThis.fetch = fetch;
  return urls;
}

const isDark = () => document.documentElement.classList.contains('dark');
const today = chicagoToday();
const metra = queries.runningTrains('metra');

describe('what index.html asks for ahead of the site', () => {
  beforeEach(() => {
    localStorage.clear();
    // The minute mustn't turn between the two
    vi.spyOn(Date, 'now').mockReturnValue(new Date('2026-12-23T18:00:10Z').getTime());
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.head.innerHTML = '';
    document.documentElement.className = '';
    window.history.replaceState(null, '', '/');
  });

  it.each([
    ['the start page', '/', [metra, queries.alerts('metra'), queries.alerts('cta')]],
    ['a station', '/?from=CUS', [queries.board('CUS', today), metra]],
    ['a station on a line and a day', '/?from=CUS&date=2027-01-05&route=BNSF', [queries.board('CUS', '2027-01-05'), metra]],
    ['an L station', '/?from=40380', [queries.board('40380', today), metra]],
    ['an L station on another day', '/?from=40380&date=2027-01-05', [queries.board('40380', '2027-01-05'), metra]],
    ['a trip', '/?from=CUS&to=AURORA', [queries.directTrips('CUS', 'AURORA', today), queries.directTripsUnderway('CUS', 'AURORA'), metra]],
    ['a trip on the L', '/?from=40380&to=41320&date=2027-01-05', [queries.directTrips('40380', '41320', '2027-01-05'), metra]],
    ['a train', '/?from=CUS&train=BNSF_1&service_date=2026-12-23', [queries.train('BNSF_1', '2026-12-23'), metra]],
    ['a train on its current run', '/?train=BNSF_1', [queries.train('BNSF_1'), metra]],
    ['a search', '/?view=trip&from=CUS', [metra]],
  ])('is what the site asks for: %s', async (_, path, wanted) => {
    expect(open(path)).toEqual(await asked(...wanted));
  });

  it('asks for no trains when there is no map to put them on', () => {
    localStorage.setItem('map', 'hidden');
    expect(open('/?view=trip')).toEqual([]);
  });

  it('is dark from the first frame, for whoever chose that', () => {
    open('/');
    expect(isDark()).toBe(false);
    localStorage.setItem('theme', 'dark');
    open('/');
    expect(isDark()).toBe(true);
  });
});
