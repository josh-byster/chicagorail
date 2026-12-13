/**
 * From → To: the in-place station search, direct trips, the next train and the rest
 * of the day, swapping, clearing and trips that need a transfer.
 */
import type { Page } from '@playwright/test';
import { FRIDAY_5PM } from '../src/scenarios.ts';
import { at, expect, switchTo, test } from './support.ts';

const field = (page: Page, which: 'From' | 'To') => page.getByRole('button', { name: new RegExp(`^${which} `) });
const stationSearch = (page: Page) => page.getByRole('combobox', { name: /search stations/ });
const option = (page: Page, name: string) => page.getByRole('option', { name: new RegExp(`^${name}`) });

test.describe('Choosing a destination in place', () => {
  test('turns the To field into a search listing stations with a direct train', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await field(page, 'To').click();
    await expect(stationSearch(page)).toBeFocused();
    // No popup: it's part of the pane
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // Every MD-N station but Northbrook itself; nothing unreachable until you type
    for (const name of ['Chicago Union Station', 'Western Ave', 'Glenview', 'Deerfield', 'Fox Lake']) {
      await expect(option(page, name)).toBeVisible();
    }
    await expect(option(page, 'Aurora')).toHaveCount(0);
    await expect(page.getByText('No direct train')).toHaveCount(0);
  });

  test('shows unreachable stations struck out once they match what you type', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await field(page, 'To').click();
    await stationSearch(page).fill('aur');
    await expect(page.getByText('No direct train')).toBeVisible();
    await expect(option(page, 'Aurora')).toHaveAttribute('aria-disabled', 'true');
  });

  test('picking a station fills the field and shows trips', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await field(page, 'To').click();
    await stationSearch(page).fill('deer');
    await option(page, 'Deerfield').click();
    await expect(page).toHaveURL(/from=NBROOK.*to=DEERFIELD|to=DEERFIELD.*from=NBROOK/);
    await expect(field(page, 'To')).toContainText('Deerfield');
    await expect(page.getByText('Departs')).toBeVisible();
  });

  test('the keyboard works: arrows and Enter pick, Escape cancels', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await field(page, 'To').click();
    await stationSearch(page).fill('fox');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/to=FOXLAKE/);

    await field(page, 'To').click();
    await page.keyboard.press('Escape');
    await expect(stationSearch(page)).toHaveCount(0);
    await expect(field(page, 'To')).toContainText('Fox Lake');
  });

  test('going back puts the search away', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await field(page, 'To').click();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'Station lookup' }).click();
    await page.getByRole('combobox', { name: /Search stations/ }).fill('northbrook');
    await option(page, 'Northbrook').click();
    await expect(field(page, 'From')).toContainText('Northbrook');
    await expect(stationSearch(page)).toHaveCount(0);
  });

  test('the search box stays put while the list scrolls', async ({ page }) => {
    await at(page);
    await page.setViewportSize({ width: 1440, height: 420 });
    await page.goto('/?from=CUS');
    await field(page, 'To').click();
    await page.mouse.wheel(0, 2000);
    await expect(stationSearch(page)).toBeInViewport();
  });
});

test.describe('Direct trips', () => {
  test('the next train: times, lateness, countdown and ride length', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    const next = page.getByRole('region', { name: /trips/i }).or(page.locator('main'));
    await expect(next.getByText('Train 2101')).toBeVisible();
    await expect(next.getByText('5:29 PM').first()).toBeVisible();
    await expect(next.getByText('5:35 PM').first()).toBeVisible();
    await expect(next.getByText('3 min late').first()).toBeVisible();
    await expect(next.getByText('in 28 min').first()).toBeVisible();
    await expect(next.getByText('6 min ride')).toBeVisible();
  });

  test('lists the rest of the day through the last train after midnight', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await expect(page.getByText('Later today')).toBeVisible();
    await expect(page.getByText('Last train 12:16 AM')).toBeVisible();
    for (const n of ['#2103', '#2105', '#2107']) await expect(page.getByText(n)).toBeVisible();
  });

  test('no count line above the results', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await expect(page.getByText('Later today')).toBeVisible();
    await expect(page.getByText(/direct trains? on/)).toHaveCount(0);
  });

  test('swapping reverses the trip', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=CUS');
    await page.getByRole('button', { name: 'Swap origin and destination' }).click();
    await expect(page).toHaveURL(/from=CUS/);
    await expect(page).toHaveURL(/to=NBROOK/);
    // Union Station → Northbrook: 2103 leaves 5:50 PM
    await expect(page.getByText('5:50 PM').first()).toBeVisible();
  });

  test('says when there is no direct train', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=AURORA');
    await expect(page.getByText('No direct trains')).toBeVisible();
    await expect(page.getByText(/transfer downtown/)).toBeVisible();
  });

  test('clearing the destination goes back to the station board', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await page.getByRole('button', { name: 'Clear destination' }).click();
    await expect(page).not.toHaveURL(/to=/);
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
  });

  test('View all stops opens the train and Back returns to the trip', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await page.getByRole('button', { name: /View all stops/ }).click();
    await expect(page).toHaveURL(/train=MD-N_MN2101_V1_A/);
    await page.getByRole('button', { name: /Back/ }).click();
    await expect(page).toHaveURL(/to=DEERFIELD/);
    await expect(page).not.toHaveURL(/train=/);
  });

  test('keeps itself current, like a board', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await expect(page.getByText('3 min late').first()).toBeVisible();
    await switchTo('schedule', FRIDAY_5PM + 60_000);
    await page.clock.runFor(35_000);
    await expect(page.getByText('3 min late')).toHaveCount(0);
    await expect(page.getByText('5:26 PM').first()).toBeVisible();
  });
});
