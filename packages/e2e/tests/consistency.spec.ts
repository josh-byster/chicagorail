/**
 * The website shows what the API says, everywhere.
 *
 * For every station's board and every weekday train, in each kind of
 * realtime day (good, messy, none): the times and places on screen are exactly
 * the API's, none missing, none extra. A slip in mapping, sorting, paging or the
 * direction split shows up here even where no hand-written test looks.
 */
import type { Page } from '@playwright/test';
import { files, TRIPS } from '../src/feed.ts';
import type { Scenario } from '../src/scenarios.ts';
import { API, at, expect, test } from './support.ts';

const DAY = '2026-11-27';
const SCENARIOS: ReadonlyArray<Scenario> = ['live', 'edge', 'schedule'];

const STOPS = (files['stops.txt'] ?? '')
  .split('\n')
  .slice(1)
  .map((line) => {
    const [id, name] = line.split(',');
    return { id: id!, name: name! };
  });

const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' });
/** As the site writes a time, with ordinary spaces */
const shown = (iso: string) => clock.format(new Date(iso)).replace(/\s/g, ' ');
const tidy = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

interface Realtime {
  readonly predicted: string | null;
}
interface StopEvent {
  readonly scheduled: string;
  readonly realtime: Realtime;
  readonly trip: { readonly headsign: string; readonly origin: { readonly name: string } };
}
interface TripCall {
  readonly stop: { readonly name: string };
  readonly time: { readonly scheduled: string; readonly realtime: Realtime };
}

const getJson = async <A>(page: Page, path: string): Promise<A> => {
  const response = await page.request.get(`${API}${path}`);
  expect(response.ok(), `${path} → ${response.status()}`).toBe(true);
  return (await response.json()) as A;
};

/** Every row on the board, through each direction and every page of it */
const allBoardRows = async (page: Page) => {
  const region = page.getByRole('region', { name: 'Departures' });
  // Until the board is in there are no tabs to count, and it would pass for a board with one direction
  await expect(region.getByText(/^Showing \d+ of \d+$/)).toBeVisible();
  const tabs = region.getByRole('tab');
  const tabCount = await tabs.count();
  const read = async () => {
    const more = region.getByRole('button', { name: 'Show more' });
    while (await more.isVisible()) await more.click();
    await expect(region.getByText(/^Showing (\d+) of \1$/)).toBeVisible();
    return page
      .getByRole('list', { name: 'Destination' })
      .getByRole('listitem')
      .evaluateAll((items) =>
        items.map((li) => {
          const time = li.querySelector('.font-heading')?.textContent ?? '';
          const place = li.querySelector('span.truncate')?.textContent ?? '';
          return `${time.replace(/\s+/g, ' ').trim()} · ${place.trim()}`;
        })
      );
  };
  if (tabCount === 0) return read();
  const rows: string[] = [];
  for (let i = 0; i < tabCount; i++) {
    await tabs.nth(i).click();
    await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true');
    rows.push(...(await read()));
  }
  return rows;
};

for (const scenario of SCENARIOS) {
  test.describe(`Boards agree with the API (${scenario})`, () => {
    for (const stop of STOPS) {
      test(`departures at ${stop.name}`, async ({ page }) => {
        await at(page, undefined, scenario);
        await page.goto(`/?from=${stop.id}`);
        const { events } = await getJson<{ events: ReadonlyArray<StopEvent> }>(
          page,
          `/v1/stops/${stop.id}/departures?service_date=${DAY}`
        );
        const expected = events.map((e) => `${shown(e.realtime.predicted ?? e.scheduled)} · ${e.trip.headsign}`);
        if (expected.length === 0) {
          await expect(page.getByText('No more departures from this station today')).toBeVisible();
          return;
        }
        const onScreen = await allBoardRows(page);
        // The direction split reorders across tabs; nothing may be lost or added
        expect([...onScreen].sort()).toEqual([...expected].sort());
      });
    }
  });
}

const WEEKDAY_TRIPS = TRIPS.filter((t) => t.service === 'WK');

for (const scenario of ['live', 'edge'] as const) {
  test.describe(`Train views agree with the API (${scenario})`, () => {
    for (const trip of WEEKDAY_TRIPS) {
      test(trip.id, async ({ page }) => {
        await at(page, undefined, scenario);
        await page.goto(`/?train=${trip.id}&service_date=${DAY}`);
        const { calls } = await getJson<{ calls: ReadonlyArray<TripCall> }>(page, `/v1/trips/${trip.id}/${DAY}`);
        const rows = page.locator('main ol > li');
        await expect(rows).toHaveCount(calls.length);
        const onScreen = await rows.evaluateAll((items) =>
          items.map((li) => {
            const time = li.querySelector('.tabular-nums')?.firstChild?.textContent ?? '';
            return { time: time.replace(/\s+/g, ' ').trim(), text: (li.textContent ?? '').replace(/\s+/g, ' ') };
          })
        );
        calls.forEach((call, i) => {
          const row = onScreen[i]!;
          expect(row.text, `stop ${i + 1}`).toContain(call.stop.name);
          expect(row.time, `${call.stop.name}`).toBe(shown(call.time.realtime.predicted ?? call.time.scheduled));
        });
      });
    }
  });
}

test.describe('The live list agrees with the API', () => {
  for (const scenario of ['live', 'edge'] as const) {
    test(`every train in service is listed once, under its direction (${scenario})`, async ({ page }) => {
      await at(page, undefined, scenario);
      await page.goto('/');
      const { vehicles } = await getJson<{
        vehicles: ReadonlyArray<{ trip: { short_name: string; headsign: string; direction: 'inbound' | 'outbound' } }>;
      }>(page, '/v1/vehicles');
      await expect(page.getByRole('button', { name: /^Live trains/ })).toHaveAccessibleName(
        new RegExp(`Live trains\\s*${vehicles.length}$`)
      );
      await page.getByRole('button', { name: /^Live trains/ }).click();
      for (const [direction, tab] of [
        ['inbound', /To downtown/],
        ['outbound', /From downtown/],
      ] as const) {
        const want = vehicles.filter((v) => v.trip.direction === direction);
        const tabButton = page.getByRole('tab', { name: tab });
        await expect(tabButton).toHaveAccessibleName(new RegExp(`\\s*${want.length}$`));
        if (want.length === 0) continue;
        await tabButton.click();
        const rows = page
          .locator('section')
          .filter({ has: page.getByRole('tablist') })
          .getByRole('button')
          .filter({ hasText: / to / });
        await expect(rows).toHaveCount(want.length);
        const texts = (await rows.allTextContents()).map(tidy);
        for (const v of want) {
          expect(texts.filter((t) => t.includes(`${v.trip.short_name} to ${v.trip.headsign}`))).toHaveLength(1);
        }
      }
    });
  }
});
