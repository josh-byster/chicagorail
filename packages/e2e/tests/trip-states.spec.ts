/**
 * The trip card when the next train is not a plain on-time train: canceled,
 * skipping your station, early; the rest of the day's list; another day.
 */
import type { Page } from '@playwright/test';
import { at, expect, test } from './support.ts';

/** The card under the next train: the innermost box holding both its heading and its list */
const later = (page: Page) =>
  page
    .locator('div')
    .filter({ has: page.getByRole('heading', { name: /^(Later today|More trains)$/ }) })
    .filter({ has: page.getByRole('list') })
    .last()
    .getByRole('listitem');

test.describe('The next train, when something is wrong', () => {
  test('canceled: says so, crosses out its times and points to the next train', async ({ page }) => {
    await at(page);
    // From Union Station the next BNSF train, 1303 at 5:30, is canceled
    await page.goto('/?from=CUS&to=AURORA');
    await expect(page.getByText('Train 1303')).toBeVisible();
    await expect(page.getByText(/Canceled\s*: check the next train/)).toBeVisible();
    await expect(page.getByText(/in \d+ min/)).toHaveCount(0);
    await expect(later(page).first()).toContainText('6:00 PM');
  });

  test('not stopping at your station: says which, and points to the next train', async ({ page }) => {
    await at(page, undefined, 'edge');
    // 2101 is skipping Glenview
    await page.goto('/?from=GLENVIEW&to=NBROOK');
    await expect(page.getByText('Train 2101')).toBeVisible();
    await expect(page.getByText(/Not stopping at Glenview\s*: check the next train/)).toBeVisible();
  });

  test('early: the earlier time, how early, and the scheduled time', async ({ page }) => {
    await at(page, undefined, 'edge');
    // 1301 is due at Lisle 5:10, two minutes early
    await page.goto('/?from=LISLE&to=AURORA');
    await expect(page.getByText('Train 1301')).toBeVisible();
    await expect(page.getByText('5:08 PM').first()).toBeVisible();
    await expect(page.getByText('2 min early').first()).toBeVisible();
    await expect(page.getByText('scheduled 5:10 PM')).toBeVisible();
  });

  test('a train Metra says something about carries the alert on the card', async ({ page }) => {
    await at(page, undefined, 'edge');
    await page.goto('/?from=GLENVIEW&to=DEERFIELD');
    await expect(page.getByRole('alert')).toContainText('will not operate past Deerfield');
  });
});

test.describe('The rest of the day', () => {
  test('shows five later trains, then all of them on request', async ({ page }) => {
    await at(page);
    // After 1303: twelve more BNSF trains, every half hour from 6:00 to 11:30
    await page.goto('/?from=CUS&to=AURORA');
    await expect(page.getByText('Last train 11:30 PM')).toBeVisible();
    await expect(later(page)).toHaveCount(5);
    await page.getByRole('button', { name: 'Show all 12' }).click();
    await expect(later(page)).toHaveCount(12);
    await expect(later(page).last()).toContainText('11:30 PM');
    await expect(page.getByRole('button', { name: /^Show all/ })).toHaveCount(0);
  });

  test('a later train opens with all its stops, and Back returns to the trip', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await later(page).filter({ hasText: '#2105' }).getByRole('button').click();
    await expect(page).toHaveURL(/train=MD-N_MN2105_V1_A/);
    await expect(page.getByText('Train 2105')).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/from=NBROOK/);
    await expect(page).toHaveURL(/to=DEERFIELD/);
    await expect(page).not.toHaveURL(/train=/);
  });

  test('a late train in the later list says how late', async ({ page }) => {
    await at(page);
    // From Naperville: 1301 at 5:18 first, then 1299, due 4:58 but 22 minutes late
    await page.goto('/?from=NAPERVILLE&to=AURORA');
    await expect(page.getByText('Train 1301')).toBeVisible();
    const row = later(page).first();
    await expect(row).toContainText('5:20 PM');
    await expect(row).toContainText('22 min late');
    await expect(later(page).filter({ hasText: '6:08 PM' })).toContainText('Canceled');
  });
});

test.describe('Another day', () => {
  test('tomorrow: Saturday trains, no countdowns, and the list is "More trains"', async ({ page }) => {
    await at(page);
    await page.goto('/?from=CUS&to=FOXLAKE');
    await page.getByRole('button', { name: 'Tomorrow' }).click();
    await expect(page).toHaveURL(/date=2026-11-28/);
    // Saturday's only trip out is 2201 at 9:00
    await expect(page.getByText('Train 2201')).toBeVisible();
    await expect(page.getByText('9:00 AM').first()).toBeVisible();
    await expect(page.getByText(/in \d+ (min|hr)/)).toHaveCount(0);
    await expect(page.getByText('Later today')).toHaveCount(0);
  });

  test('a day with no service says nothing runs straight through that day', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD&date=2026-11-29');
    await expect(page.getByText('No direct trains')).toBeVisible();
    await expect(page.getByText(/Nothing runs straight through between these stations/)).toBeVisible();
  });

  test('the date carries over when the trip is swapped', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=CUS&date=2026-11-28');
    await page.getByRole('button', { name: 'Swap origin and destination' }).click();
    await expect(page).toHaveURL(/from=CUS/);
    await expect(page).toHaveURL(/date=2026-11-28/);
    await expect(page.getByRole('button', { name: 'Tomorrow' })).toHaveAttribute('aria-pressed', 'true');
  });
});

test('with only one end chosen there is nothing to swap', async ({ page }) => {
  await at(page);
  await page.goto('/?from=NBROOK');
  await expect(page.getByRole('button', { name: 'Swap origin and destination' })).toBeDisabled();
});
