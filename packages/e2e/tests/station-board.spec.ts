/**
 * A station's board: title, live status, direction split, lateness, cancellations,
 * late trains scheduled before now, paging, line filter, dates and the way back.
 */
import type { Page } from '@playwright/test';
import { at, chicago, expect, test } from './support.ts';

const board = (page: Page) => page.getByRole('list', { name: 'Destination' });
const boardRows = (page: Page) => board(page).getByRole('listitem');

test.describe('Station board', () => {
  test('is titled with the station and says it is live', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
    await expect(page.getByText('Live', { exact: true })).toBeVisible();
    // Fresh data: no "updated …s ago"
    await expect(page.getByText(/updated .* ago/)).toHaveCount(0);
  });

  test('does not double up a name that already ends in Station', async ({ page }) => {
    await at(page);
    await page.goto('/?from=CUS');
    await expect(page.getByRole('heading', { name: 'Chicago Union Station', exact: true })).toBeVisible();
  });

  test('splits by direction where trains go both ways, defaulting to away from downtown in the evening', async ({
    page,
  }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await expect(page.getByRole('tab', { name: /Outbound\s*4/ })).toHaveAttribute('aria-selected', 'true');
    await expect(boardRows(page)).toHaveCount(4);
    await page.getByRole('tab', { name: /Inbound\s*1/ }).click();
    await expect(boardRows(page)).toHaveCount(1);
    await expect(boardRows(page).first()).toContainText('6:24 PM');
    await expect(boardRows(page).first()).toContainText('Chicago Union Station');
    await expect(page.getByText('Showing 1 of 1')).toBeVisible();
  });

  test('has no direction switch where every train goes the same way', async ({ page }) => {
    await at(page);
    await page.goto('/?from=CUS');
    await expect(boardRows(page).first()).toBeVisible();
    await expect(page.getByRole('tablist')).toHaveCount(0);
  });

  test('shows the expected time with how late it is right beside it', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    const first = boardRows(page).first();
    // 2101 is due 5:26, running 3 minutes late
    await expect(first).toContainText('5:29 PM');
    await expect(first).toContainText('3 min late');
    await expect(first).toContainText('in 28 min');
    await expect(first).toContainText('Fox Lake');
    // No train numbers or "scheduled" notes on the board
    await expect(first).not.toContainText('2101');
    await expect(first).not.toContainText('scheduled');
  });

  test('keeps a late train that was scheduled before now, in the order it will actually come', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NAPERVILLE');
    // 1299 was due 4:58 but is 22 minutes late: it comes after 1301 (5:18)
    await expect(boardRows(page).nth(0)).toContainText('5:18 PM');
    await expect(boardRows(page).nth(1)).toContainText('5:20 PM');
    await expect(boardRows(page).nth(1)).toContainText('22 min late');
  });

  test('marks a canceled train', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NAPERVILLE');
    const canceled = boardRows(page).filter({ hasText: '6:08 PM' });
    await expect(canceled).toContainText('Canceled');
  });

  test('pages through a long board', async ({ page }) => {
    await at(page);
    await page.goto('/?from=CUS');
    await expect(boardRows(page)).toHaveCount(12);
    await expect(page.getByText('Showing 12 of 16')).toBeVisible();
    await page.getByRole('button', { name: 'Show more' }).click();
    await expect(boardRows(page)).toHaveCount(16);
    await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(0);
  });

  test('shows which line only where more than one line stops', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await expect(boardRows(page).first()).toContainText('Fox Lake');
    await expect(boardRows(page).first()).not.toContainText('MD-N');
    await page.goto('/?from=CUS');
    await expect(boardRows(page).filter({ hasText: 'Fox Lake' }).first()).toContainText('MD-N');
    await expect(boardRows(page).filter({ hasText: 'Aurora' }).first()).toContainText('BNSF');
  });

  test('filters by line', async ({ page }) => {
    await at(page);
    await page.goto('/?from=CUS');
    await page.getByRole('button', { name: 'MD-N', exact: true }).click();
    await expect(page).toHaveURL(/route=MD-N/);
    await expect(boardRows(page)).toHaveCount(3);
    for (const row of await boardRows(page).all()) await expect(row).toContainText('Fox Lake');
    await page.getByRole('button', { name: 'All lines' }).click();
    await expect(boardRows(page)).toHaveCount(12);
  });

  test('a link to one line still offers the others', async ({ page }) => {
    await at(page);
    await page.goto('/?from=CUS&route=MD-N');
    await expect(boardRows(page)).toHaveCount(3);
    await page.getByRole('button', { name: 'All lines' }).click();
    await expect(boardRows(page)).toHaveCount(12);
  });

  test('an empty board for another day does not say today', async ({ page }) => {
    await at(page);
    // A Sunday: no service
    await page.goto('/?from=NBROOK&date=2026-11-29');
    await expect(page.getByText('No departures from this station that day')).toBeVisible();
  });

  test('opens a train from its row and comes back to the board', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await boardRows(page).first().getByRole('button').click();
    await expect(page).toHaveURL(/train=MD-N_MN2101_V1_A/);
    await expect(page.getByRole('heading', { name: 'Chicago Union Station → Fox Lake' })).toBeVisible();
    await page.getByRole('button', { name: /Back/ }).click();
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
    await expect(page).not.toHaveURL(/train=/);
  });

  test('shows Saturday service for tomorrow, without countdowns', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await page.getByRole('button', { name: 'Tomorrow' }).click();
    await expect(page.getByRole('region', { name: 'Departures' }).getByText(/^Tomorrow/)).toBeVisible();
    // Saturday's calendar day: Friday night's 2107 at 12:16 AM, then 2201 at 9:36 AM; 2200 in at 8:54 AM
    await expect(page.getByRole('tab', { name: /Inbound\s*1/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Outbound\s*2/ })).toBeVisible();
    await expect(boardRows(page)).toHaveText([/12:16 AM.*Fox Lake/, /9:36 AM.*Fox Lake/]);
    await expect(boardRows(page).first()).not.toContainText(/in \d/);
    await expect(page.getByText('Live', { exact: true })).toHaveCount(0);
  });

  test('the calendar does not offer past days', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await page.getByRole('button', { name: 'Date' }).click();
    const calendar = page.getByRole('grid');
    await expect(calendar.getByRole('button', { name: /November 26/ })).toBeDisabled();
    await expect(calendar.getByRole('button', { name: /November 27/ })).toBeEnabled();
    await calendar.getByRole('button', { name: /December 1/ }).click();
    await expect(page).toHaveURL(/date=2026-12-01/);
  });

  test('going back home forgets the chosen date', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await page.getByRole('button', { name: 'Tomorrow' }).click();
    await expect(page).toHaveURL(/date=/);
    await page.getByRole('button', { name: /Back/ }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('button', { name: 'Station lookup' }).click();
    await page.getByRole('combobox', { name: 'Search stations, trains or lines' }).fill('north');
    await page.getByRole('option', { name: /^Northbrook/ }).click();
    await expect(page).not.toHaveURL(/date=/);
    await expect(page.getByText('Live', { exact: true })).toBeVisible();
  });

  test('says Scheduled when realtime is unavailable', async ({ page }) => {
    await at(page, undefined, 'schedule');
    await page.goto('/?from=NBROOK');
    await expect(page.getByText('Scheduled', { exact: true })).toBeVisible();
    await expect(boardRows(page).first()).toContainText('5:26 PM');
    await expect(boardRows(page).first()).not.toContainText('late');
  });

  test('after the last train of the night, tomorrow morning is still reachable', async ({ page }) => {
    await at(page, chicago('2026-11-27', '23:59'), 'schedule');
    await page.goto('/?from=NBROOK');
    // 2107 leaves Northbrook at 12:16 AM on Friday's service
    await expect(boardRows(page).first()).toContainText('12:16 AM');
  });

  test('Escape goes back', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/$/);
  });

  test('a train that has gone leaves the board, even when it can’t be refreshed', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await expect(boardRows(page).first()).toContainText('5:29 PM');
    await page.route('**/v1/stops/NBROOK/departures**', (route) => route.abort());
    await page.clock.runFor(32 * 60_000);
    await expect(boardRows(page).first()).toContainText('6:26 PM');
    await expect(boardRows(page)).toHaveCount(3);
  });

  test('a failed request says so instead of showing an empty board', async ({ page }) => {
    await at(page);
    await page.route('**/v1/stops/NBROOK/departures**', (route) =>
      route.fulfill({ status: 500, contentType: 'application/problem+json', body: '{"title":"boom","status":500}' })
    );
    await page.goto('/?from=NBROOK');
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(boardRows(page)).toHaveCount(0);
  });
});

test('a date in the past in the URL is not trusted for countdowns @phone', async ({ page }) => {
  await at(page);
  await page.goto('/?from=NBROOK&date=2026-11-20');
  await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
  await expect(boardRows(page).first()).not.toContainText(/in \d/);
});

test.describe('Somewhere else in the world', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });

  test('today is Chicago’s today', async ({ page }) => {
    await at(page); // Friday 5 PM in Chicago is Saturday morning in Tokyo
    await page.goto('/?from=NBROOK');
    await expect(page.getByText('Live', { exact: true })).toBeVisible();
    await expect(boardRows(page).first()).toContainText('5:29 PM');
    await page.getByRole('button', { name: 'Tomorrow' }).click();
    await expect(page).toHaveURL(/date=2026-11-28/);
    await expect(boardRows(page)).toHaveText([/12:16 AM.*Fox Lake/, /9:36 AM.*Fox Lake/]);
  });
});
