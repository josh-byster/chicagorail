/** Recently picked stations, which this browser keeps to offer first in a search */
import type { Page } from '@playwright/test';
import { at, expect, test } from './support.ts';

const pick = async (page: Page, typed: string, name: string) => {
  await page.getByRole('combobox', { name: /search stations/i }).fill(typed);
  await page.getByRole('option', { name: new RegExp(`^${name}`) }).first().click();
};

test.describe('Recent stations', () => {
  test('a station picked once is offered first next time, and only once', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Start' }).getByRole('button', { name: 'Station lookup' }).click();
    await pick(page, 'northb', 'Northbrook');
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();

    await page.goto('/');
    await page.getByRole('navigation', { name: 'Start' }).getByRole('button', { name: 'Station lookup' }).click();
    await expect(page.getByRole('group', { name: 'Recent' })).toBeVisible();
    await expect(page.getByRole('option').first()).toHaveAccessibleName(/^Northbrook/);
    await expect(page.getByRole('option', { name: /^Northbrook/ })).toHaveCount(1);
  });

  test('keeps the five most recent, newest first', async ({ page }) => {
    test.slow(); // Six visits, each loading the map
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
      await page.getByRole('navigation', { name: 'Start' }).getByRole('button', { name: 'Station lookup' }).click();
      await pick(page, typed, name);
      await expect(page.getByRole('region', { name: 'Departures' })).toBeVisible();
    }
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Start' }).getByRole('button', { name: 'Station lookup' }).click();
    const stations = page.getByRole('group', { name: 'Recent' }).getByRole('option');
    await expect(stations).toHaveText([/^Fox Lake/, /^Deerfield/, /^Glenview/, /^Naperville/, /^Lisle/]);
    await stations.first().click();
    await expect(page).toHaveURL(/from=FOXLAKE/);
  });
});

test('the old Saved page leads home', async ({ page }) => {
  await at(page);
  await page.goto('/saved');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Plan a trip' })).toBeVisible();
});

test('the search box stays still as it opens @phone', async ({ page }) => {
  await at(page);
  await page.goto('/');
  await page.evaluate(() => {
    const places: string[] = [];
    Object.assign(window, { places });
    const look = () => {
      const box = document.querySelector('[cmdk-input]')?.getBoundingClientRect();
      if (box) places.push(`${box.x},${box.y}`);
      requestAnimationFrame(look);
    };
    look();
  });
  await page.getByRole('navigation', { name: 'Start' }).getByRole('button', { name: 'Station lookup' }).click();
  await expect(page.getByRole('option').first()).toBeVisible();
  await page.waitForTimeout(500);
  const across = await page.evaluate(() => new Set((window as unknown as { places: string[] }).places.map((at) => at.split(',')[0])).size);
  expect(across).toBe(1);
});
