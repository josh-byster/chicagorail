/**
 * Trip results when the next train is not a plain on-time train: canceled,
 * skipping your station, early; the rest of the day's list; another day.
 */
import type { Page } from '@playwright/test';
import { at, chicago, expect, test } from './support.ts';

/** The trains after the next one */
const later = (page: Page) =>
  page.getByRole('region', { name: /^(Later today|More trains)$/ }).getByRole('listitem');

/** The rows for trains that have left and not yet arrived */
const onItsWay = (page: Page) => page.getByRole('button', { name: /on its way/ });

/** The line on top that they're folded into */
const leftLine = (page: Page) => page.locator('summary', { hasText: 'already on the way' });

/** The next train a rider can catch */
const nextCard = (page: Page) => page.getByRole('group', { name: 'Next train' });

/** Trains before it that aren't running, or not for this trip */
const missed = (page: Page) => page.getByRole('list', { name: 'Not running' }).getByRole('listitem');

test.describe('The next train, when something is wrong', () => {
  test('canceled: says so, crosses out its times, and the next train is the one after', async ({ page }) => {
    await at(page);
    // From Union Station the next BNSF train, 1303 at 5:30, is canceled
    await page.goto('/?from=CUS&to=AURORA');
    await expect(missed(page)).toHaveCount(1);
    await expect(missed(page)).toContainText('#1303');
    await expect(missed(page)).toContainText('Canceled');
    await expect(missed(page).locator('s')).toHaveText(['5:30 PM', /PM/]);
    // No countdown to catch a canceled train; the one to catch is the next
    await expect(missed(page)).not.toContainText(/in \d+ min/);
    await expect(nextCard(page)).toContainText('Train 1305');
    await expect(nextCard(page)).toContainText('6:00 PM');
    await expect(nextCard(page)).toContainText(/in (59|60) min/);
    await expect(later(page).first()).toContainText('6:30 PM');
  });

  test('not stopping at your station: says which, and the next train is one that does', async ({ page }) => {
    await at(page, undefined, 'edge');
    // 2101 is skipping Glenview
    await page.goto('/?from=GLENVIEW&to=NBROOK');
    await expect(missed(page)).toContainText('#2101');
    await expect(missed(page)).toContainText('Not stopping at Glenview');
    await expect(nextCard(page)).toContainText('Train 2103');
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
  test('trains that have already left are one line on top, out of the way of the next one', async ({ page }) => {
    await at(page);
    await page.goto('/?from=CUS&to=AURORA');
    await expect(leftLine(page)).toHaveText('2 trains already on the way');
    await expect(onItsWay(page).first()).toBeHidden();
    await expect(page.getByRole('heading', { level: 3 })).toHaveText(['Next train', 'Later today']);
    const [line, heading] = [await leftLine(page).boundingBox(), await page.getByRole('heading', { name: 'Next train' }).boundingBox()];
    expect(line!.y + line!.height).toBeLessThanOrEqual(heading!.y);
  });

  test('shows every later train', async ({ page }) => {
    await at(page);
    // 1303 is canceled and 1305 is next: eleven more BNSF trains, every half hour from 6:30 to 11:30
    await page.goto('/?from=CUS&to=AURORA');
    await expect(page.getByText('Last train 11:30 PM')).toBeVisible();
    await expect(later(page)).toHaveCount(11);
    await expect(later(page).last()).toContainText('11:30 PM');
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

test.describe('A train already on its way', () => {
  test('stays on screen after it leaves, with how far along it is and when it gets in', async ({ page }) => {
    await at(page);
    // At 5:00, 1301 (left 4:40) and 1299 (left 4:20, 22 min late) are both still short of Aurora
    await page.goto('/?from=CUS&to=AURORA');
    await leftLine(page).click();
    const cards = onItsWay(page);
    await expect(cards).toHaveCount(2);
    await expect(cards.first()).toContainText('Train 1301');
    await expect(cards.first()).toContainText('Left 20 min ago');
    await expect(cards.first()).toContainText('Arrives in 31 min');
    await expect(cards.nth(1)).toContainText('Train 1299');
    await expect(cards.nth(1)).toContainText('5:34 PM');
    await cards.first().click();
    await expect(page).toHaveURL(/train=BNSF_BN1301/);
    // Back from it, they're still open
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(cards).toHaveCount(2);
  });

  test('goes once it reaches your station', async ({ page }) => {
    // 5:33: 1301 is in, 1299 is a minute out
    await at(page, chicago('2026-11-27', '17:33'));
    await page.goto('/?from=CUS&to=AURORA');
    await expect(leftLine(page)).toHaveText('1 train already on the way');
    await leftLine(page).click();
    await expect(onItsWay(page)).toHaveCount(1);
    await expect(onItsWay(page).first()).toContainText('Train 1299');
    await expect(onItsWay(page).first()).toContainText('Arriving now');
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
  await expect(page.getByRole('button', { name: 'Swap origin and destination' })).toHaveCount(0);
});
