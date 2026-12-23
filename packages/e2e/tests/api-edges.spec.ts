/**
 * What the API can send besides a good day: realtime Metra gets wrong or leaves
 * out, realtime going away, and HTTP failures, slow answers and bad bodies.
 */
import type { Page } from '@playwright/test';
import { FRIDAY_5PM } from '../src/scenarios.ts';
import { at, chicago, expect, switchTo, test } from './support.ts';

const liveTrains = (page: Page) => page.getByRole('button', { name: /^Live trains/ });
const liveRows = (page: Page) =>
  page
    .locator('section')
    .filter({ has: page.getByRole('tablist') })
    .getByRole('listitem')
    .getByRole('button');
const boardRows = (page: Page) => page.getByRole('list', { name: 'Destination' }).getByRole('listitem');
const stop = (page: Page, name: string) =>
  page
    .locator('main ol')
    .getByRole('button')
    .filter({ has: page.getByText(name, { exact: true }) });

test.describe('Realtime Metra gets wrong or leaves out', () => {
  test('live trains: only matched, fresh positions; unknown and stale trains are left out', async ({ page }) => {
    await at(page, FRIDAY_5PM, 'edge');
    await page.goto('/');
    // 1299, 1301, 2101 report positions. 1305's is 20 minutes old, 9999 is not in the schedule, 2102 has none
    await expect(liveTrains(page)).toHaveAccessibleName(/Live trains\s*3/);
    await liveTrains(page).click();
    await expect(liveRows(page)).toHaveText([
      /Aurora.*5:12.*1299/, // no trip update: on schedule
      /Aurora.*5:30.*1301/, // two minutes early: 5:32 → 5:30
      /Fox Lake.*6:23.*2101/,
    ]);
  });

  test('a train with a position but no trip update shows no lateness', async ({ page }) => {
    await at(page, FRIDAY_5PM, 'edge');
    await page.goto('/?train=BNSF_BN1299_V1_A&service_date=2026-11-27');
    await expect(page.getByRole('heading', { name: 'Chicago Union Station → Aurora' })).toBeVisible();
    await expect(page.getByText(/min (late|early)/)).toHaveCount(0);
    await expect(page.locator('main .line-through')).toHaveCount(0);
    await expect(stop(page, 'Aurora')).toContainText('5:12 PM');
  });

  test('an early train says early, and each stop gives the time it will really be there', async ({ page }) => {
    await at(page, FRIDAY_5PM, 'edge');
    await page.goto('/?train=BNSF_BN1301_V1_A&service_date=2026-11-27');
    await expect(page.getByText('2 min early').first()).toBeVisible();
    await expect(stop(page, 'Naperville')).toContainText('5:16 PM');
    await expect(stop(page, 'Naperville').locator('.line-through')).toHaveCount(0);
  });

  test('an early train on a board', async ({ page }) => {
    await at(page, FRIDAY_5PM, 'edge');
    await page.goto('/?from=NAPERVILLE');
    const row = boardRows(page).first();
    await expect(row).toContainText('5:16 PM');
    await expect(row).toContainText('2 min early');
  });

  test('a skipped stop says the train is not stopping, there and in the train view', async ({ page }) => {
    await at(page, FRIDAY_5PM, 'edge');
    await page.goto('/?train=MD-N_MN2101_V1_A&service_date=2026-11-27');
    await expect(stop(page, 'Glenview')).toContainText('Not stopping');
    // The stops after it still get the delay
    await expect(stop(page, 'Northbrook')).toContainText('5:29 PM');

    await page.goto('/?from=GLENVIEW');
    const row = boardRows(page).filter({ hasText: 'Fox Lake' }).first();
    await expect(row).toContainText('Not stopping');
    await expect(row).not.toContainText(/in \d+ min/);
  });

  test("what Metra says about a train is on it, and on its station's board", async ({ page }) => {
    await at(page, FRIDAY_5PM, 'edge');
    await page.goto('/?from=NBROOK');
    const row = boardRows(page).filter({ hasText: '5:29 PM' });
    await expect(row).toContainText('MDN #2101 - Terminating at Deerfield');
    // Only named as the one to take instead
    await expect(boardRows(page).nth(1)).not.toContainText('Alert');
    await page.getByText('1 alert', { exact: true }).click();
    await expect(page.getByText('Morton Grove Station Construction')).toBeVisible();
    await row.click();
    await expect(page.getByRole('alert')).toContainText('will not operate past Deerfield');

    await page.goto('/?from=NBROOK&to=FOXLAKE');
    await expect(page.getByRole('alert')).toContainText('will not operate past Deerfield');
  });

  test('the start page counts what Metra is saying, and says it when opened', async ({ page }) => {
    await at(page, FRIDAY_5PM, 'edge');
    await page.goto('/');
    const alerts = page.locator('summary', { hasText: 'Metra alerts' });
    await expect(alerts).toContainText('1 train change');
    await expect(page.getByText('MDN #2101 - Terminating at Deerfield')).toBeHidden();
    await alerts.click();
    await expect(page.getByText('MDN #2101 - Terminating at Deerfield')).toBeVisible();
    await expect(page.getByText('MDN - Morton Grove Station Construction')).toBeVisible();
  });

  test('the start page has no alerts section when Metra says nothing', async ({ page }) => {
    await at(page, FRIDAY_5PM, 'live');
    await page.goto('/');
    await expect(liveTrains(page)).toBeVisible();
    await expect(page.getByText('Metra alerts')).toHaveCount(0);
  });

  test('a live train skipping its next stop names the next stop it will make', async ({ page }) => {
    await at(page, FRIDAY_5PM, 'edge');
    await page.goto('/');
    await liveTrains(page).click();
    const row = liveRows(page).filter({ hasText: '2101' });
    await expect(row).toContainText('Northbrook in 28 min');
    await expect(row).not.toContainText('Glenview');
  });

  test('a trip update with no position: late on the board, not on the live list', async ({ page }) => {
    await at(page, FRIDAY_5PM, 'edge');
    await page.goto('/?from=NBROOK');
    await page.getByRole('tab', { name: /Inbound/ }).click();
    // 2102 is due at Northbrook 6:24, 5 minutes late
    await expect(boardRows(page).first()).toContainText('6:29 PM');
    await expect(boardRows(page).first()).toContainText('5 min late');
  });

  test("a delay dated for yesterday's run does not touch today's train", async ({ page }) => {
    await at(page, FRIDAY_5PM, 'edge');
    await page.goto('/?from=NBROOK');
    const row = boardRows(page).filter({ hasText: '8:26 PM' });
    await expect(row).toHaveCount(1);
    await expect(row).not.toContainText(/late|early/);
    await expect(boardRows(page).filter({ hasText: '8:56 PM' })).toHaveCount(0);
  });

  test('after midnight, a late train from the day before is still live and on the board', async ({ page }) => {
    await at(page, chicago('2026-11-28', '00:30'), 'midnight');
    await page.goto('/');
    await expect(liveTrains(page)).toHaveAccessibleName(/Live trains\s*1/);
    await liveTrains(page).click();
    // Friday's 2107, due at Fox Lake 1:10 AM, 15 minutes late
    await expect(liveRows(page)).toHaveText([/Fox Lake.*1:25.*2107/]);
    await liveRows(page).click();
    await expect(page).toHaveURL(/service_date=2026-11-27/);
    await expect(page.getByText('15 min late').first()).toBeVisible();

    await page.goto('/?from=NBROOK');
    await expect(boardRows(page).first()).toContainText('12:31 AM');
    await expect(boardRows(page).first()).toContainText('15 min late');
  });
});

test.describe('Realtime coming and going', () => {
  test('when realtime goes down, boards fall back to the schedule', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await expect(boardRows(page).first()).toContainText('3 min late');
    await switchTo('schedule', FRIDAY_5PM + 60_000);
    await page.clock.runFor(35_000);
    await expect(page.getByText('Scheduled', { exact: true })).toBeVisible();
    await expect(boardRows(page).first()).toContainText('5:26 PM');
    await expect(boardRows(page).first()).not.toContainText('late');
  });

  test('when realtime comes back, lateness reappears', async ({ page }) => {
    await at(page, FRIDAY_5PM, 'schedule');
    await page.goto('/?from=NBROOK');
    await expect(page.getByText('Scheduled', { exact: true })).toBeVisible();
    await switchTo('live', FRIDAY_5PM + 60_000);
    await page.clock.runFor(35_000);
    await expect(page.getByText('Live', { exact: true })).toBeVisible();
    await expect(boardRows(page).first()).toContainText('3 min late');
  });

  test('trains that stop reporting leave the live list', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await expect(liveTrains(page)).toHaveAccessibleName(/Live trains\s*5/);
    await switchTo('empty', FRIDAY_5PM + 30_000);
    await page.clock.runFor(20_000);
    await expect(liveTrains(page)).toHaveCount(0);
  });
});

test.describe('HTTP failures', () => {
  const fail = (status: number) => ({
    status,
    contentType: 'application/problem+json',
    body: JSON.stringify({ title: 'Something broke', status }),
  });

  test('a board that cannot load says so; Refresh recovers once the API is back', async ({ page }) => {
    await at(page);
    await page.route('**/v1/stops/NBROOK/departures**', (route) => route.abort('connectionrefused'));
    await page.goto('/?from=NBROOK');
    await expect(page.getByRole('alert')).toBeVisible();
    await page.unroute('**/v1/stops/NBROOK/departures**');
    await page
      .getByRole('button', { name: /Refresh|Try again/ })
      .first()
      .click();
    await expect(boardRows(page).first()).toContainText('5:29 PM');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('a failed refresh keeps the last board and says how old it is', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await expect(boardRows(page).first()).toContainText('5:29 PM');
    await page.route('**/v1/stops/NBROOK/departures**', (route) => route.fulfill(fail(503)));
    await page.clock.runFor(3 * 60_000);
    await expect(boardRows(page).first()).toContainText('5:29 PM');
    await expect(page.getByText(/updated 3m ago/)).toBeVisible();
  });

  test('an unknown station in the URL says so instead of a blank board', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NOPE');
    await expect(page.getByRole('heading', { name: 'Station not found' })).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('not in the current schedule');
  });

  test('a nonsense date in the URL falls back to today', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&date=not-a-date');
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
    await expect(boardRows(page).first()).toContainText('5:29 PM');
  });

  test('a train link without its date still opens the train', async ({ page }) => {
    await at(page);
    await page.goto('/?train=BNSF_BN1299_V1_A');
    await expect(page.getByRole('heading', { name: 'Chicago Union Station → Aurora' })).toBeVisible();
  });

  test('trips that cannot load say so', async ({ page }) => {
    await at(page);
    await page.route('**/v1/trips?**', (route) => route.fulfill(fail(500)));
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await expect(page.getByRole('alert')).toBeVisible();
  });

  test('with the live train feed down, the rest of the site still works', async ({ page }) => {
    await at(page);
    await page.route('**/v1/vehicles**', (route) => route.fulfill(fail(502)));
    await page.goto('/');
    await expect(liveTrains(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Station lookup' }).click();
    await page.getByRole('combobox', { name: 'Search stations, trains or lines' }).fill('north');
    await page.getByRole('option', { name: /^Northbrook/ }).click();
    await expect(boardRows(page).first()).toContainText('5:29 PM');
  });

  test('the live list never says there are no trains when it could not ask', async ({ page }) => {
    await at(page);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/v1/vehicles**', async (route) => {
      await held;
      await route.fulfill(fail(502));
    });
    await page.goto('/?view=live');
    await expect(page.getByRole('status', { name: 'Finding live trains' })).toBeVisible();
    release();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByText('No live trains right now.')).toHaveCount(0);
    await page.unroute('**/v1/vehicles**');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('tab', { name: /^Inbound/ })).toBeVisible();
  });

  test('a slow board shows it is loading, never "no departures"', async ({ page }) => {
    await at(page);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/v1/stops/NBROOK/departures**', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/?from=NBROOK');
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
    await expect(page.getByText(/No more departures/)).toHaveCount(0);
    release();
    await expect(boardRows(page).first()).toContainText('5:29 PM');
  });

  test('a malformed response does not take the page down', async ({ page }) => {
    await at(page);
    await page.route('**/v1/stops/NBROOK/departures**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{"events": null}' })
    );
    await page.goto('/?from=NBROOK');
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Something went wrong');
    await expect(page.getByText(/Cannot read|undefined|TypeError/)).toHaveCount(0);
  });

  test('a station with nothing left today says so', async ({ page }) => {
    await at(page, chicago('2026-11-27', '23:59'), 'schedule');
    await page.goto('/?from=AURORA');
    await expect(page.getByText(/No more departures/)).toBeVisible();
  });
});
