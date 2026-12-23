/** Things riders do that aren't a tidy walk through the site: tunnels, tabs left open, double taps */
import type { Page } from '@playwright/test';
import { FRIDAY_5PM } from '../src/scenarios.ts';
import { at, chicago, expect, switchTo, test } from './support.ts';

const boardRows = (page: Page) => page.getByRole('list', { name: 'Destination' }).getByRole('listitem');
const liveTrains = (page: Page) => page.getByRole('button', { name: /^Live trains/ });

/** What the browser says to a page as its tab is left and come back to */
const setVisible = (page: Page, visible: boolean) =>
  page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  }, visible ? 'visible' : 'hidden');

test.describe('Without a connection', () => {
  test('a board says it can’t connect, not that there are no trains, and comes back by itself', async ({ page, context }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await expect(boardRows(page).first()).toBeVisible();
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Tomorrow' }).click();
    await expect(page.getByRole('alert')).toContainText('Unable to connect');
    await expect(page.getByText(/No (more )?departures/)).toHaveCount(0);
    await context.setOffline(false);
    await expect(boardRows(page).first()).toBeVisible({ timeout: 4000 });
  });

  test('a train says it can’t connect, not that it isn’t in the schedule', async ({ page, context }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await expect(boardRows(page).first()).toBeVisible();
    await context.setOffline(true);
    await boardRows(page).first().getByRole('button').click();
    await expect(page.getByRole('alert')).toContainText('Unable to connect');
    await expect(page.getByText(/not in the current schedule/)).toHaveCount(0);
  });

  test('a trip says it can’t connect', async ({ page, context }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await expect(page.getByRole('group', { name: 'Next train' })).toBeVisible();
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Tomorrow' }).click();
    await expect(page.getByRole('alert')).toContainText('Unable to connect');
  });
});

test.describe('A tab left open', () => {
  test('is up to date as soon as it’s looked at again', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await expect(boardRows(page).first()).toContainText('5:29 PM');
    await setVisible(page, false);
    await switchTo('live', FRIDAY_5PM + 60 * 60_000);
    await page.clock.pauseAt(FRIDAY_5PM + 60 * 60_000);
    await page.waitForTimeout(500);
    // The clock is stopped, so only being looked at can have asked
    const asked = page.waitForRequest(/NBROOK\/departures/, { timeout: 2000 });
    await setVisible(page, true);
    await asked;
    await expect(boardRows(page).first()).toContainText('6:26 PM');
    await expect(boardRows(page).first()).toContainText('26 min');
  });

  test('overnight moves on to the new day', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('map', 'hidden'));
    await at(page, FRIDAY_5PM - 24 * 3600_000, 'schedule');
    await page.goto('/?from=NBROOK');
    await expect(boardRows(page).first()).toBeVisible();
    await switchTo('schedule', chicago('2026-11-27', '07:00'));
    await page.clock.fastForward(14 * 3600_000);
    await page.clock.runFor(31_000);
    await expect(boardRows(page).first()).toContainText(/PM/, { timeout: 4000 });
    await expect(page.getByText(/No more departures/)).toHaveCount(0);
  });

  test('a train that can’t be refreshed says how old it is', async ({ page }) => {
    await at(page);
    await page.goto('/?train=BNSF_BN1301_V1_A&service_date=2026-11-27');
    await expect(page.getByText('On time').first()).toBeVisible();
    await page.route('**/v1/trips/**', (route) => route.fulfill({ status: 503, body: '{}' }));
    await page.clock.runFor(4 * 60_000);
    await expect(page.getByText(/pdated \dm ago/)).toBeVisible();
  });

  test('live trains that can’t be refreshed don’t stay live for long', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await expect(liveTrains(page)).toBeVisible();
    await page.route('**/v1/vehicles**', (route) => route.fulfill({ status: 503, body: '{}' }));
    await page.clock.runFor(8 * 60_000);
    await expect(liveTrains(page)).toHaveCount(0);
  });
});

test.describe('Getting around', () => {
  test('tapping a train twice opens it once: one Back returns to the board', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await boardRows(page).first().getByRole('button').dblclick();
    await expect(page).toHaveURL(/train=/);
    await expect(page.getByRole('region', { name: 'Train', exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).not.toHaveURL(/train=/);
  });

  test('tapping a live train twice opens it once', async ({ page }) => {
    await at(page);
    await page.goto('/?view=live');
    await page.getByRole('button', { name: /1301 to/ }).dblclick();
    await expect(page.getByRole('region', { name: 'Train', exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).not.toHaveURL(/train=/);
  });

  test('pressing Back twice in a hurry goes back once', async ({ page }) => {
    await at(page);
    await page.goto('/?view=live');
    await page.getByRole('button', { name: /1301 to/ }).click();
    await page.getByRole('region', { name: 'Train', exact: true }).getByRole('button', { name: /Naperville/ }).click();
    await expect(page.getByRole('heading', { name: 'Naperville Station' })).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).dblclick();
    await expect(page.getByRole('region', { name: 'Train', exact: true })).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/train=/);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).not.toHaveURL(/train=/);
  });

  test('the title goes back with the page', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await expect(page).toHaveTitle(/Northbrook Departures/);
    await boardRows(page).first().getByRole('button').click();
    await expect(page).toHaveTitle(/train/);
    await page.goBack();
    await expect(page).toHaveTitle(/Northbrook Departures/);
  });

  test('the keyboard starts in the new screen, not back at the top of the page', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    const row = boardRows(page).first().getByRole('button');
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name: 'Train', exact: true })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Back' })).toBeFocused();
  });

  test('a screen reader is taken to the new screen', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await boardRows(page).first().getByRole('button').click();
    await expect(page.getByRole('region', { name: 'Train', exact: true })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Train details' })).toBeFocused();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Station trains' })).toBeFocused();
  });

  test('typing in a search scrolls back up to its best match @phone', async ({ page }) => {
    await at(page);
    // Every real station, from the map's own list: too many to fit
    await page.route('**/v1/stops?*', (route) => route.abort());
    await page.goto('/?view=station');
    const rows = page.getByRole('option');
    await expect.poll(() => rows.count()).toBeGreaterThan(200);
    const pane = page.locator('[data-pane]');
    await pane.evaluate((el) => (el.scrollTop = 900));
    await page.getByRole('combobox').pressSequentially('st');
    await expect.poll(() => rows.count()).toBeLessThan(200);
    expect(await pane.evaluate((el) => el.scrollTop)).toBe(0);
    await expect(rows.first()).toBeInViewport();
  });

  test('a link from a station to itself shows the station', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=NBROOK');
    await expect(boardRows(page).first()).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

test.describe('What it says', () => {
  /** The API's answer, changed on its way */
  const altered = (page: Page, url: string, change: (body: any) => void) =>
    page.route(url, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      change(body);
      await route.fulfill({ response, json: body });
    });

  test('the last train is one that’s running', async ({ page }) => {
    await at(page, FRIDAY_5PM, 'schedule');
    await altered(page, '**/v1/trips?*service_date*', ({ trips }) => {
      trips.at(-1).departure.realtime = { state: 'canceled', delay_seconds: null, predicted: null };
    });
    await page.goto('/?from=CUS&to=DEERFIELD');
    await expect(page.getByText('Last train 7:50 PM')).toBeVisible();
  });

  test('a trip with every train gone says so, before it’s refreshed', async ({ page }) => {
    await at(page, chicago('2026-11-27', '23:39'), 'schedule');
    await page.goto('/?from=CUS&to=DEERFIELD');
    await expect(page.getByRole('group', { name: 'Next train' })).toBeVisible();
    await page.route('**/v1/trips?*', (route) => route.abort());
    await page.clock.runFor(3 * 60_000);
    await expect(page.getByText('No more trains')).toBeVisible();
  });

  test('a day with no trains is written as a day', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD&date=2026-11-29');
    await expect(page.getByText('between these stations on Sunday, November 29.')).toBeVisible();
  });

  test('a line with no trains left isn’t the whole station', async ({ page }) => {
    await at(page, chicago('2026-11-27', '23:35'), 'schedule');
    await page.goto('/?from=CUS&route=BNSF');
    await expect(page.getByText('No more departures on this line today')).toBeVisible();
  });

  test('a live train whose next stop’s time has passed with no word of it isn’t arriving "now"', async ({ page }) => {
    await at(page);
    await altered(page, '**/v1/vehicles?agency=metra', ({ vehicles }) => {
      const late = vehicles.find((v: any) => v.trip.short_name === '1301');
      late.stop_arrival = { ...late.stop_arrival, scheduled: '2026-11-27T16:48:00-06:00', realtime: { state: 'scheduled', delay_seconds: null, predicted: null } };
    });
    await page.goto('/?view=live');
    const row = page.getByRole('button', { name: /1301 to/ });
    await expect(row).toContainText('Lisle, due 4:48');
    // How it's running is known from where it's going
    await expect(row).toContainText('On time');
    await expect(row).not.toContainText('Scheduled');
  });

  test('a trip that can’t exist isn’t offered again', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NAPERVILLE&to=41320');
    await expect(page.getByRole('alert')).toContainText('No train runs between a Metra station and an L station');
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  });

  test('errors and cancellations can be read on every surface', async ({ page }) => {
    await at(page);
    await page.goto('/');
    const ratio = (surface: string) =>
      page.evaluate((name) => {
        const canvas = document.createElement('canvas').getContext('2d')!;
        const luminance = (token: string) => {
          const probe = document.body.appendChild(document.createElement('i'));
          probe.style.color = `var(${token})`;
          canvas.fillStyle = getComputedStyle(probe).color;
          probe.remove();
          canvas.fillRect(0, 0, 1, 1);
          const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((v) =>
            v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4
          );
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
        };
        const [low, high] = [luminance('--destructive'), luminance(name)].sort((a, b) => a - b);
        return (high! + 0.05) / (low! + 0.05);
      }, surface);
    for (const surface of ['--panel', '--card', '--accent']) expect(await ratio(surface), surface).toBeGreaterThan(4.5);
  });
});
