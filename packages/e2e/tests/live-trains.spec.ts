/**
 * The start screen's live trains: counts, direction split, order, what each row says.
 *
 * At 5 PM on Friday the "live" scenario has five trains in service:
 *   toward downtown: 1200 (6 min late), 2100 (on time)
 *   away:            1301 (on time), 1299 (22 min late), 2101 (3 min late)
 * plus 1297, which Metra still reports parked at Aurora long after it arrived.
 */
import { chicago, at, expect, test } from './support.ts';

const liveTrains = (page: import('@playwright/test').Page) => page.getByRole('button', { name: /^Live trains/ });
const rows = (page: import('@playwright/test').Page) =>
  page
    .locator('section')
    .filter({ has: page.getByRole('tablist') })
    .getByRole('listitem')
    .getByRole('button');

test.describe('Live trains', () => {
  test('counts trains in service, leaving out one parked long after its last stop', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await expect(liveTrains(page)).toHaveAccessibleName(/Live trains\s*5/);
  });

  test('opens to trains leaving downtown in the evening, split by direction with counts', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await liveTrains(page).click();
    await expect(page.getByRole('tab', { name: /Outbound\s*3/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: /Inbound\s*2/ })).toHaveAttribute('aria-selected', 'false');
    await expect(rows(page)).toHaveCount(3);
  });

  test('opens to trains heading downtown in the morning', async ({ page }) => {
    await at(page, chicago('2026-11-27', '09:00'));
    await page.goto('/');
    await liveTrains(page).click();
    await expect(page.getByRole('tab', { name: /Inbound/ })).toHaveAttribute('aria-selected', 'true');
  });

  test('lists trains soonest to arrive first, with arrival time and next stop', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await liveTrains(page).click();
    // Arrivals at the last stop: 1301 5:32, 1299 5:34 (5:12 + 22 late), 2101 6:23 (6:20 + 3 late)
    await expect(rows(page)).toHaveText([
      /Aurora.*5:32.*BNSF 1301 · Lisle in 9 min$/,
      /Aurora.*5:34.*BNSF 1299 · Lisle in 11 min22 min late$/,
      /Fox Lake.*6:23.*MD-N 2101 · Glenview in 22 min3 min late$/,
    ]);
    // Only being late is worth a word
    await expect(rows(page).getByText(/On time|Scheduled/)).toHaveCount(0);
  });

  test('switching direction shows the other trains, also soonest first', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await liveTrains(page).click();
    await page.getByRole('tab', { name: /Inbound/ }).click();
    // 1200 reaches Union Station 5:28 (5:22 + 6), 2100 at 5:30
    await expect(rows(page)).toHaveText([/Chicago Union Station.*5:28.*1200/, /Chicago Union Station.*5:30.*2100/]);
  });

  test('says "Arriving" rather than repeating the destination for a train on its last leg', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await liveTrains(page).click();
    await page.getByRole('tab', { name: /Inbound/ }).click();
    // 1200 is between Western Avenue and Union Station, due 5:28
    await expect(rows(page).filter({ hasText: '1200' })).toContainText('Arriving in 27 min');
    await expect(rows(page).filter({ hasText: '1200' })).not.toContainText('Chicago Union Station in');
  });

  test('Back leaves the list, and returns to it from a train', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await liveTrains(page).click();
    await rows(page).filter({ hasText: '1299' }).click();
    await expect(page.getByRole('heading', { name: 'Chicago Union Station → Aurora' })).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(rows(page)).toHaveCount(3);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('tablist')).toBeHidden();
    await expect(liveTrains(page)).toBeVisible();
  });

  test('can be narrowed to one line', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await liveTrains(page).click();
    await page.getByRole('button', { name: 'MD-N', exact: true }).click();
    await expect(rows(page)).toHaveText([/Fox Lake.*2101/]);
    await page.getByRole('button', { name: 'All lines' }).click();
    await expect(rows(page)).toHaveCount(3);
  });

  test('a train row opens that train', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await liveTrains(page).click();
    await rows(page).filter({ hasText: '1299' }).click();
    await expect(page).toHaveURL(/train=BNSF_BN1299_V1_A/);
    await expect(page.getByRole('heading', { name: 'Chicago Union Station → Aurora' })).toBeVisible();
  });

  test('without realtime there are no live trains to show', async ({ page }) => {
    await at(page, undefined, 'schedule');
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Plan a trip' })).toBeVisible();
    await expect(liveTrains(page)).toHaveCount(0);
  });

  test('with realtime but nothing running, there is no list either', async ({ page }) => {
    await at(page, undefined, 'empty');
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Station lookup' })).toBeVisible();
    await expect(liveTrains(page)).toHaveCount(0);
  });
});

test.describe('Search', () => {
  const search = (page: import('@playwright/test').Page) =>
    page.getByRole('combobox', { name: 'Search stations, trains or lines' });

  test('finds stations by name and opens one', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Station lookup' }).click();
    await search(page).fill('north');
    await page.getByRole('option', { name: /^Northbrook/ }).click();
    await expect(page).toHaveURL(/from=NBROOK/);
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
  });

  test('finds a running train by its number', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Station lookup' }).click();
    await search(page).fill('2101');
    await expect(page.getByRole('group', { name: 'Trains' })).toBeVisible();
    await expect(page.getByRole('option', { name: /Fox Lake.*2101/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /1299 to Aurora/ })).toHaveCount(0);
  });

  test('says when nothing matches', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Station lookup' }).click();
    await search(page).fill('zzzz');
    await expect(page.getByText('Nothing matches “zzzz”.')).toBeVisible();
  });
});
