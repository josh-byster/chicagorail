/**
 * What the site keeps in this browser: saved trips (on the start page and the
 * Saved page, each with its next train) and recently picked stations.
 */
import type { Page } from '@playwright/test';
import { at, chicago, expect, test } from './support.ts';

const SAVED = 'chicagorail:saved-trips';
const RECENT = 'chicagorail:recent-stops';

const stop = (stop_id: string, stop_name: string) => ({ stop_id, stop_name, stop_desc: '', also_known_as: [] });

/** Put lists in storage before the app reads it, as if saved on an earlier visit */
const seed = (page: Page, key: string, value: string) =>
  page.addInitScript(([k, v]) => localStorage.setItem(k!, v!), [key, value]);

const saveButton = (page: Page) => page.getByRole('button', { name: /^(Save trip|Saved)$/ });
const savedCard = (page: Page, from: string, to: string) => page.getByRole('link', { name: new RegExp(`${from} → ${to}`) });
const startChip = (page: Page, from: string, to: string) =>
  page.getByRole('button').filter({ hasText: from }).filter({ hasText: to });
const pick = async (page: Page, typed: string, name: string) => {
  await page.getByRole('combobox', { name: /search stations/i }).fill(typed);
  await page.getByRole('option', { name: new RegExp(`^${name}`) }).click();
};

test.describe('Saved trips', () => {
  test('saving a trip marks it saved, and it stays saved after a reload', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await expect(saveButton(page)).toHaveText('Save trip');
    await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'false');
    await saveButton(page).click();
    await expect(saveButton(page)).toHaveText('Saved');
    await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'true');
  });

  test('a saved trip is one way: the reverse is not saved', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await saveButton(page).click();
    await page.getByRole('button', { name: 'Swap origin and destination' }).click();
    await expect(page).toHaveURL(/from=DEERFIELD/);
    await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'false');
  });

  test('the start page offers saved trips, and one opens the trip', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await saveButton(page).click();
    await page.goto('/');
    await startChip(page, 'Northbrook', 'Deerfield').click();
    await expect(page).toHaveURL(/from=NBROOK/);
    await expect(page).toHaveURL(/to=DEERFIELD/);
    await expect(page.getByText('Train 2101')).toBeVisible();
  });

  test('the start page shows at most three, newest first', async ({ page }) => {
    await seed(
      page,
      SAVED,
      JSON.stringify([
        { origin: stop('NBROOK', 'Northbrook'), destination: stop('DEERFIELD', 'Deerfield') },
        { origin: stop('CUS', 'Chicago Union Station'), destination: stop('AURORA', 'Aurora') },
        { origin: stop('LISLE', 'Lisle'), destination: stop('CUS', 'Chicago Union Station') },
        { origin: stop('GLENVIEW', 'Glenview'), destination: stop('FOXLAKE', 'Fox Lake') },
      ])
    );
    await at(page);
    await page.goto('/');
    await expect(startChip(page, 'Northbrook', 'Deerfield')).toBeVisible();
    await expect(startChip(page, 'Lisle', 'Chicago Union Station')).toBeVisible();
    await expect(startChip(page, 'Glenview', 'Fox Lake')).toHaveCount(0);
  });

  test('typing in the start search puts saved trips away', async ({ page }) => {
    await seed(page, SAVED, JSON.stringify([{ origin: stop('NBROOK', 'Northbrook'), destination: stop('DEERFIELD', 'Deerfield') }]));
    await at(page);
    await page.goto('/');
    await expect(startChip(page, 'Northbrook', 'Deerfield')).toBeVisible();
    await page.getByRole('textbox', { name: 'Search stations, trains or lines' }).fill('aur');
    await expect(startChip(page, 'Northbrook', 'Deerfield')).toHaveCount(0);
  });

  test('the Saved page shows each trip with its next train, live', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await saveButton(page).click();
    await page.goto('/saved');
    await expect(page.getByRole('heading', { name: 'Saved', exact: true })).toBeVisible();
    const card = savedCard(page, 'Northbrook', 'Deerfield');
    // 2101: due 5:26, 3 minutes late
    await expect(card).toContainText('5:29 PM');
    await expect(card).toContainText('in 28 min');
    await expect(card).toContainText('MD-N · arrives 5:35 PM · 6 min');
    await card.click();
    await expect(page).toHaveURL(/\/\?from=NBROOK&to=DEERFIELD/);
  });

  test('the Saved page says when there is no train left today', async ({ page }) => {
    await seed(page, SAVED, JSON.stringify([{ origin: stop('CUS', 'Chicago Union Station'), destination: stop('AURORA', 'Aurora') }]));
    await at(page, chicago('2026-11-27', '23:59'), 'schedule');
    await page.goto('/saved');
    const card = savedCard(page, 'Chicago Union Station', 'Aurora');
    await expect(card).toContainText('No more direct trains today');
    await expect(card).toContainText('—');
  });

  test('the Saved page says when it cannot check', async ({ page }) => {
    await seed(page, SAVED, JSON.stringify([{ origin: stop('NBROOK', 'Northbrook'), destination: stop('DEERFIELD', 'Deerfield') }]));
    await at(page);
    await page.route('**/v1/trips?**', (route) =>
      route.fulfill({ status: 503, contentType: 'application/problem+json', body: '{"title":"down","status":503}' })
    );
    await page.goto('/saved');
    await expect(savedCard(page, 'Northbrook', 'Deerfield')).toContainText('Couldn’t check for trains');
  });

  test('unsaving takes the trip off the Saved page', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await saveButton(page).click();
    await saveButton(page).click();
    await expect(saveButton(page)).toHaveAttribute('aria-pressed', 'false');
    await page.goto('/saved');
    await expect(page.getByText(/Save a trip from any set of results/)).toBeVisible();
    await expect(page.getByRole('link', { name: /→/ })).toHaveCount(0);
  });

  test('saving in one tab shows up in another', async ({ page, context }) => {
    await at(page);
    const other = await context.newPage();
    await other.clock.install({ time: chicago('2026-11-27', '17:00') });
    await other.goto('/saved');
    await expect(other.getByText(/Save a trip from any set of results/)).toBeVisible();
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await saveButton(page).click();
    await expect(savedCard(other, 'Northbrook', 'Deerfield')).toBeVisible();
  });

  test('unreadable storage is ignored rather than breaking the page', async ({ page }) => {
    await seed(page, SAVED, '{not json');
    await seed(page, RECENT, JSON.stringify([{ bogus: true }, stop('NBROOK', 'Northbrook'), 42]));
    await at(page);
    await page.goto('/saved');
    await expect(page.getByText(/Save a trip from any set of results/)).toBeVisible();
    // The one good recent station survives
    await expect(page.getByRole('link', { name: 'Northbrook', exact: true })).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Good/ })).toBeVisible();
  });

  test('the Saved page links home, and the header search opens the station picker', async ({ page }) => {
    await at(page);
    await page.goto('/saved');
    await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Saved' })).toHaveClass(
      /bg-accent/
    );
    await page.getByRole('link', { name: 'Back' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/saved');
    await page.getByRole('button', { name: /Search stations/ }).click();
    await page.getByRole('combobox', { name: /search/i }).fill('deerf');
    await page.getByRole('option', { name: /Deerfield/ }).click();
    await expect(page).toHaveURL(/from=DEERFIELD/);
    await expect(page.getByRole('heading', { name: 'Deerfield Station' })).toBeVisible();
  });
});

test.describe('Recent stations', () => {
  test('a station picked once is offered first next time, and only once', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Start' }).getByRole('button', { name: 'Station' }).click();
    await pick(page, 'northb', 'Northbrook');
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();

    await page.goto('/');
    await page.getByRole('navigation', { name: 'Start' }).getByRole('button', { name: 'Station' }).click();
    await expect(page.getByRole('group', { name: 'Recent' })).toBeVisible();
    await expect(page.getByRole('option').first()).toHaveAccessibleName(/^Northbrook/);
    await expect(page.getByRole('option', { name: /^Northbrook/ })).toHaveCount(1);
  });

  test('keeps the five most recent, newest first', async ({ page }) => {
    await at(page);
    const picks: ReadonlyArray<readonly [string, string]> = [
      ['aur', 'Aurora'],
      ['lisl', 'Lisle'],
      ['naper', 'Naperville'],
      ['glenv', 'Glenview'],
      ['deerf', 'Deerfield'],
      ['fox', 'Fox Lake'],
    ];
    for (const [typed, name] of picks) {
      await page.goto('/');
      await page.getByRole('navigation', { name: 'Start' }).getByRole('button', { name: 'Station' }).click();
      await pick(page, typed, name);
      await expect(page.getByRole('region', { name: 'Departures' })).toBeVisible();
    }
    await page.goto('/saved');
    const stations = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Stations' }) }).getByRole('link');
    await expect(stations).toHaveText(['Fox Lake', 'Deerfield', 'Glenview', 'Naperville', 'Lisle']);
    await stations.first().click();
    await expect(page).toHaveURL(/from=FOXLAKE/);
  });
});
