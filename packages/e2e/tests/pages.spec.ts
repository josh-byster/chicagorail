/**
 * What each page says it is (title and share tags), links from older versions
 * of the site, and the browser's own Back and Forward.
 */
import type { Page } from '@playwright/test';
import { at, expect, test } from './support.ts';

const meta = (page: Page, selector: string) => page.locator(selector).getAttribute('content');

test.describe('Page titles', () => {
  for (const [url, title] of [
    ['/', 'Chicago Rail - Metra Train Tracker & Schedule'],
    ['/?from=NBROOK', 'Northbrook Departures - Metra Schedule | Chicago Rail'],
    ['/?from=NBROOK&to=DEERFIELD', 'Northbrook to Deerfield - Metra Schedule | Chicago Rail'],
    ['/?train=MD-N_MN2101_V1_A&service_date=2026-11-27', 'MD-N train #2101 to Fox Lake - Metra Schedule | Chicago Rail'],
  ] as const) {
    test(`${url} is titled "${title}"`, async ({ page }) => {
      await at(page);
      await page.goto(url);
      await expect(page).toHaveTitle(title);
      expect(await meta(page, 'meta[property="og:title"]')).toBe(title);
    });
  }

  test('a station page describes that station for sharing', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await expect(page).toHaveTitle(/Northbrook Departures/);
    expect(await meta(page, 'meta[name="description"]')).toContain('Metra departures from Northbrook');
  });

  test('going back home puts the title back', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK');
    await expect(page).toHaveTitle(/Northbrook Departures/);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveTitle('Chicago Rail - Metra Train Tracker & Schedule');
  });
});

test.describe('Links from the old site', () => {
  test('the trip planner', async ({ page }) => {
    await at(page);
    await page.goto('/trip-planner?origin=NBROOK&destination=DEERFIELD');
    await expect(page).toHaveURL(/\/\?from=NBROOK&to=DEERFIELD/);
    await expect(page.getByText('MD-N 2101')).toBeVisible();
  });

  test('arrivals: now the station’s one board', async ({ page }) => {
    await at(page);
    await page.goto('/arrivals?stop=CUS');
    await expect(page).toHaveURL(/\/\?from=CUS/);
    await expect(page.getByRole('region', { name: 'Departures' })).toBeVisible();
  });

  test('departures for a line on a date', async ({ page }) => {
    await at(page);
    await page.goto('/departures?stop=CUS&route=MD-N&date=2026-11-28');
    await expect(page).toHaveURL(/from=CUS/);
    await expect(page).toHaveURL(/route=MD-N/);
    await expect(page).toHaveURL(/date=2026-11-28/);
    await expect(page.getByRole('region', { name: 'Departures' }).getByText('Saturday, November 28')).toBeVisible();
  });

  test('anything else goes to the start page', async ({ page }) => {
    await at(page);
    await page.goto('/no/such/page');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Plan a trip' })).toBeVisible();
  });
});

test.describe('The browser’s Back and Forward', () => {
  test('the page’s own Back goes where the rider was, one screen at a time @phone', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Station lookup' }).click();
    await page.getByRole('combobox', { name: 'Search stations, trains or lines' }).fill('north');
    await page.getByRole('option', { name: /^Northbrook/ }).click();
    await page.getByRole('list', { name: 'Destination' }).getByRole('button').first().click();
    const train = page.getByRole('heading', { name: 'Chicago Union Station → Fox Lake' });
    await expect(train).toBeVisible();
    await page.locator('main ol').getByRole('button').filter({ hasText: 'Deerfield' }).click();
    await expect(page.getByRole('heading', { name: 'Deerfield Station' })).toBeVisible();

    const back = page.getByRole('button', { name: 'Back', exact: true });
    await back.click();
    await expect(train).toBeVisible();
    await back.click();
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
    // Past the search that found it
    await back.click();
    await expect(page.getByRole('heading', { name: 'Plan a trip' })).toBeVisible();
    // It moved through the browser's history rather than adding to it
    await page.goForward();
    await expect(page.getByRole('combobox', { name: 'Search stations, trains or lines' })).toBeVisible();
  });

  test('Back from a train opened by a link leads out to the start', async ({ page }) => {
    await at(page);
    await page.goto('/?train=MD-N_MN2101_V1_A&service_date=2026-11-27');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Plan a trip' })).toBeVisible();
  });

  test('walk through start → lookup → board → train → station and back again', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Station lookup' }).click();
    await page.getByRole('combobox', { name: 'Search stations, trains or lines' }).fill('north');
    await page.getByRole('option', { name: /^Northbrook/ }).click();
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
    await page.getByRole('list', { name: 'Destination' }).getByRole('button').first().click();
    await expect(page.getByRole('heading', { name: 'Chicago Union Station → Fox Lake' })).toBeVisible();
    await page.locator('main ol').getByRole('button').filter({ hasText: 'Deerfield' }).click();
    await expect(page.getByRole('heading', { name: 'Deerfield Station' })).toBeVisible();

    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Chicago Union Station → Fox Lake' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
    await page.goBack();
    const lookup = page.getByRole('combobox', { name: 'Search stations, trains or lines' });
    await expect(lookup).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'Plan a trip' })).toBeVisible();

    await page.goForward();
    await expect(lookup).toBeVisible();
    await page.goForward();
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
    await page.goForward();
    await expect(page.getByRole('heading', { name: 'Chicago Union Station → Fox Lake' })).toBeVisible();
  });

  test('a reload keeps whatever was open: board, line filter, date, direction-free trip', async ({ page }) => {
    await at(page);
    await page.goto('/?from=CUS');
    await page.getByRole('button', { name: 'MD-N', exact: true }).click();
    await page.getByRole('button', { name: 'Tomorrow' }).click();
    await expect(page).toHaveURL(/route=MD-N/);
    await expect(page).toHaveURL(/date=2026-11-28/);
    await page.reload();
    await expect(page.getByRole('button', { name: 'MD-N', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Tomorrow' })).toHaveAttribute('aria-pressed', 'true');
    for (const row of await page.getByRole('list', { name: 'Destination' }).getByRole('listitem').all()) {
      await expect(row).toContainText('Fox Lake');
    }
  });
});
