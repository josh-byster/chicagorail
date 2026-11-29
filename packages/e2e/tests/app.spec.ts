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

test.describe('Phone sheet @phone-only', () => {
  const handle = (page: import('@playwright/test').Page) => page.getByRole('slider', { name: 'Panel height' });
  const dragTo = async (page: import('@playwright/test').Page, y: number, steps = 12) => {
    const box = (await handle(page).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, y, { steps });
    await page.mouse.up();
  };

  test('starts at the middle; a slow drag settles on the nearest height', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await expect(handle(page)).toHaveAttribute('aria-valuetext', 'Middle');
    await dragTo(page, 80);
    await expect(handle(page)).toHaveAttribute('aria-valuetext', 'Full');
    const viewport = page.viewportSize()!;
    await dragTo(page, viewport.height - 100);
    await expect(handle(page)).toHaveAttribute('aria-valuetext', 'Low');
  });

  test('a quick flick moves one height', async ({ page }) => {
    await at(page);
    await page.goto('/');
    const box = (await handle(page).boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + 20, box.y + 60, { steps: 2 });
    await page.mouse.up();
    await expect(handle(page)).toHaveAttribute('aria-valuetext', 'Low');
  });

  test('the handle works from the keyboard', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await handle(page).focus();
    await page.keyboard.press('ArrowUp');
    await expect(handle(page)).toHaveAttribute('aria-valuetext', 'Full');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(handle(page)).toHaveAttribute('aria-valuetext', 'Low');
  });

  test('opening a train from a low sheet raises it to show the train', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await page.getByRole('button', { name: /^Live trains/ }).click();
    await handle(page).focus();
    await page.keyboard.press('ArrowDown');
    await expect(handle(page)).toHaveAttribute('aria-valuetext', 'Low');
    // Trains on the map open the same way as from the list
    await page.getByRole('button', { name: /1299 to Aurora/ }).click();
    await expect(page.getByRole('heading', { name: 'Chicago Union Station → Aurora' })).toBeVisible();
  });

  test('the page itself never scrolls; the sheet does', async ({ page }) => {
    await at(page);
    await page.goto('/?from=CUS');
    await expect(page.getByRole('list', { name: 'Destination' }).getByRole('listitem').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Show more' }).click();
    await expect(page.getByRole('list', { name: 'Destination' }).getByRole('listitem')).toHaveCount(16);
  });
});
