/**
 * Things that cut across screens: theme, the phone layout, the disclaimer.
 */
import { at, expect, test } from './support.ts';

test('dark mode switches and is remembered', async ({ page }) => {
  await at(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Dark mode' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.getByRole('button', { name: 'Light mode' }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test('says where times come from', async ({ page }) => {
  await at(page);
  await page.goto('/');
  await expect(page.getByText(/Times come from Metra’s GTFS feeds.*Not affiliated with Metra/)).toBeVisible();
});

test('on a phone the map sits above the pane, and a station board works @phone', async ({ page }) => {
  await at(page);
  await page.goto('/');
  await expect(page.getByRole('region', { name: "Map of Metra's lines and trains" })).toBeVisible();
  await page.getByRole('textbox', { name: 'Search stations, trains or lines' }).fill('north');
  await page.getByRole('button', { name: 'Northbrook' }).click();
  await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Destination' }).getByRole('listitem').first()).toContainText('5:29 PM');
});

test('on a phone the live trains list opens and a train opens @phone', async ({ page }) => {
  await at(page);
  await page.goto('/');
  await page.getByRole('button', { name: /^Live trains/ }).click();
  await page.getByRole('button', { name: /1299 to Aurora/ }).click();
  await expect(page.getByRole('heading', { name: 'Chicago Union Station → Aurora' })).toBeVisible();
});
