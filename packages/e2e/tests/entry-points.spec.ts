/**
 * The start page's controls: each leads in to one thing you might have come to do.
 */
import type { Page } from '@playwright/test';
import { at, expect, test } from './support.ts';

/** A phone's start page has a line for this, a panel beside the map its From field */
const planning = /^Plan a trip|From choose station/i;
const enter = async (page: Page, name: string | RegExp) => {
  await at(page);
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Start' }).getByRole('button', { name }).click();
};
const pick = async (page: Page, typed: string, name: string) => {
  await page.getByRole('combobox', { name: /search stations/i }).fill(typed);
  await page.getByRole('option', { name: new RegExp(`^${name}`) }).click();
};
const back = (page: Page) => page.getByRole('button', { name: 'Back', exact: true }).click();

test.describe('Ways in @phone', () => {
  test('planning a trip asks for one end, then the other', async ({ page }) => {
    await enter(page, planning);
    await pick(page, 'northb', 'Northbrook');
    await expect(page.getByText('From Northbrook', { exact: true })).toBeVisible();
    // Only where a direct train goes, before anything is typed
    await expect(page.getByRole('option', { name: /^Aurora/ })).toHaveCount(0);
    await pick(page, 'deer', 'Deerfield');
    await expect(page.getByText('Train 2101')).toBeVisible();
    await expect(page).toHaveURL(/from=NBROOK&to=DEERFIELD$/);
  });

  test('a station asks which one, then shows its trains', async ({ page }) => {
    await enter(page, 'Station lookup');
    await pick(page, 'northb', 'Northbrook');
    await expect(page).toHaveURL(/\?from=NBROOK$/);
    await expect(page.getByRole('region', { name: 'Departures' })).toBeVisible();
  });

  test('a destination alone asks where the trip starts', async ({ page }) => {
    await at(page);
    await page.goto('/?to=DEERFIELD');
    await expect(page.getByRole('combobox', { name: 'To Deerfield: search stations' })).toBeVisible();
    await pick(page, 'northb', 'Northbrook');
    await expect(page).toHaveURL(/from=NBROOK/);
    await expect(page.getByText('Train 2101')).toBeVisible();
  });

  test('lists stations before anything is typed', async ({ page }) => {
    await enter(page, 'Station lookup');
    await expect(page.getByRole('option', { name: /^Deerfield/ })).toBeVisible();
  });

  test('Back steps out one question at a time, as does the browser’s', async ({ page }) => {
    await enter(page, planning);
    await pick(page, 'northb', 'Northbrook');
    await back(page);
    await expect(page).toHaveURL(/\?view=trip$/);
    // The URL changes before the screen does
    await expect(page.getByText('From', { exact: true })).toBeVisible();
    await back(page);
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('button', { name: 'Station lookup' }).click();
    await expect(page.getByRole('combobox')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('navigation', { name: 'Start' })).toBeVisible();
  });

  test('a station’s destination search can be put away, back to its trains', async ({ page }) => {
    await enter(page, 'Station lookup');
    await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0); // Back does that here
    await pick(page, 'northb', 'Northbrook');
    await page.getByRole('button', { name: /^To / }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('region', { name: 'Departures' })).toBeVisible();
    await expect(page).toHaveURL(/\?from=NBROOK$/);
  });

  test('clearing a planned trip’s destination shows the station', async ({ page }) => {
    await enter(page, planning);
    await pick(page, 'northb', 'Northbrook');
    await pick(page, 'deer', 'Deerfield');
    await page.getByRole('button', { name: 'Clear destination' }).click();
    await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
  });
});

test('the search box keeps focus from one end of a trip to the other', async ({ page }) => {
  await enter(page, planning);
  const search = (name: string) => page.getByRole('combobox', { name });
  await expect(search('From: search stations')).toBeFocused();
  await page.keyboard.type('northb');
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(search('From Northbrook: search stations')).toBeFocused();
  await page.keyboard.type('deer');
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/to=DEERFIELD/);
});

test('Escape in the search leaves it', async ({ page }) => {
  await enter(page, 'Station lookup');
  await expect(page.getByRole('combobox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/$/);
});
