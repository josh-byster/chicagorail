/**
 * Shared setup: every test starts from a known scenario and moment.
 *
 * `at(page, ...)` puts the API (through its control route) and the browser's
 * clock on the same instant, so "in 4 min" on screen and the API's idea of now
 * agree. The map's basemap is a blank local style, so nothing leaves the machine.
 */
import { expect, test as base, type Page } from '@playwright/test';
import { Effect, Schema } from 'effect';
import { FetchHttpClient, HttpClient, HttpClientResponse } from 'effect/http';
import { FRIDAY_5PM, type Scenario } from '../src/scenarios.ts';

export const API = `http://127.0.0.1:${process.env['E2E_API_PORT'] ?? '3190'}`;

/** Wall-clock time in Chicago on a given day, e.g. chicago('2026-11-27', '17:00') */
export const chicago = (day: string, hhmm: string) => Date.parse(`${day}T${hhmm}:00-06:00`);

const ScenarioSet = Schema.Struct({ scenario: Schema.String, now: Schema.String });

/** Switch the API's scenario and clock, through its control route */
const setScenario = (scenario: Scenario, now: number) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const response = yield* client.get(`${API}/__e2e/scenario/${scenario}`, { urlParams: { now: String(now) } });
    return yield* HttpClientResponse.schemaBodyJson(ScenarioSet)(yield* HttpClientResponse.filterStatusOk(response));
  }).pipe(Effect.provide(FetchHttpClient.layer));

const BLANK_STYLE = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f3f1ec' } }],
};

/** Keep the map offline: a blank basemap and empty glyphs */
const offlineMap = async (page: Page) => {
  // Playwright tries the most recently added route first, so the catch-all goes in first
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.route('https://tiles.openfreemap.org/styles/**', (route) => route.fulfill({ json: BLANK_STYLE }));
  await page.route('https://tiles.openfreemap.org/fonts/**', (route) =>
    route.fulfill({ body: Buffer.alloc(0), contentType: 'application/x-protobuf' })
  );
};

/** Switch what the API serves while a page is open, e.g. realtime going down */
export const switchTo = (scenario: Scenario, now: number) => Effect.runPromise(setScenario(scenario, now));

/** Put the API and the browser at `now` in `scenario`, before the page loads */
export const at = async (page: Page, now: number = FRIDAY_5PM, scenario: Scenario = 'live') => {
  await Effect.runPromise(setScenario(scenario, now));
  await page.clock.install({ time: now });
};

export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    await offlineMap(page);
    await page.addInitScript(() => {
      // Light theme unless a test asks otherwise
      if (!localStorage.getItem('theme')) localStorage.setItem('theme', 'light');
    });
    await use(page);
  },
});

export { expect };

/** The side pane (desktop) or the page body below the map (phone) */
export const pane = (page: Page) => page.locator('main');
