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
  await expect(page.getByText(/Times come from Metra’s and CTA’s GTFS feeds.*Not affiliated with/)).toBeVisible();
});

test('on a phone the map sits above the pane, and a station board works @phone', async ({ page }) => {
  await at(page);
  await page.goto('/');
  await expect(page.getByRole('region', { name: "Map of Metra's lines and trains" })).toBeVisible();
  await page.getByRole('button', { name: 'Station lookup' }).click();
  await page.getByRole('combobox', { name: 'Search stations, trains or lines' }).fill('north');
  await page.getByRole('option', { name: /^Northbrook/ }).click();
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
    // Each move waits for the page, so on a busy machine a flick can come out as a slow drag, which
    // settles back at the middle: flick again until one is as quick as a finger
    await expect(async () => {
      const box = (await handle(page).boundingBox())!;
      await page.mouse.move(box.x + 20, box.y + 10);
      await page.mouse.down();
      await page.mouse.move(box.x + 20, box.y + 60, { steps: 2 });
      await page.mouse.up();
      await expect(handle(page)).toHaveAttribute('aria-valuetext', 'Low', { timeout: 500 });
    }).toPass();
  });

  test('live trains show without scrolling, and the sheet comes up and down by its contents', async ({ page }) => {
    await at(page);
    await page.goto('/');
    const card = page.getByRole('button', { name: /^Open BNSF 1200/ });
    await expect(card).toBeInViewport({ ratio: 1 });
    const touch = await page.context().newCDPSession(page);
    const pull = async (from: number, to: number) => {
      const at = (y: number) => [{ x: 200, y }];
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
      for (let i = 1; i <= 8; i++) {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + ((to - from) * i) / 8) });
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await pull(700, 350);
    await expect(handle(page)).toHaveAttribute('aria-valuetext', 'Full');
    // Pulled down from the contents' top, the sheet comes with it
    await page.locator('.sheet > :last-child').evaluate((el) => el.scrollTo(0, 0));
    await pull(200, 760);
    await expect(handle(page)).not.toHaveAttribute('aria-valuetext', 'Full');
  });

  test('Back to the start brings the sheet back down to show the map', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Station lookup' }).click();
    await expect(handle(page)).toHaveAttribute('aria-valuetext', 'Full');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(handle(page)).toHaveAttribute('aria-valuetext', 'Middle');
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

test('plan destination first and keep the trip when toggling the map @phone', async ({ page }) => {
  await at(page);
  await page.goto('/');
  await page.getByRole('button', { name: /To choose station/i }).click();
  await page.getByRole('combobox').fill('deer');
  await page.getByRole('option', { name: /^Deerfield/ }).click();
  await page.getByRole('combobox').fill('northb');
  await page.getByRole('option', { name: /^Northbrook/ }).click();
  await expect(page.getByText('Train 2101')).toBeVisible();
  const url = page.url();
  await page.getByRole('slider', { name: 'Panel height' }).or(page.getByRole('button', { name: 'Hide panel' })).focus();
  // On a phone the map's tools are out of the way until the sheet comes down
  if (await page.getByRole('slider', { name: 'Panel height' }).isVisible()) await page.keyboard.press('ArrowDown');
  await page.getByRole('button', { name: 'Hide map' }).click();
  await expect(page.getByRole('region', { name: /Map of Metra/ })).toHaveCount(0);
  await expect(page).toHaveURL(url);
  await expect(page.getByText('Train 2101')).toBeVisible();
  await page.getByRole('button', { name: 'Show map' }).click();
  await expect(page.getByRole('region', { name: /Map of Metra/ })).toBeVisible();
  await expect(page).toHaveURL(url);
});

test('a map put away stays away on the next visit', async ({ page }) => {
  await at(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Hide map' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Plan a trip' })).toBeVisible();
  await expect(page.getByRole('region', { name: /Map of Metra/ })).toHaveCount(0);
});

test('the panel tucks away to show the whole map, and comes back for something new', async ({ page }) => {
  await at(page);
  await page.goto('/?from=NBROOK');
  const title = page.getByRole('heading', { name: 'Northbrook Station' });
  await expect(title).toBeVisible();
  await page.getByRole('button', { name: 'Hide panel' }).click();
  await expect(title).toBeHidden();
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: /search/i }).fill('deerf');
  await page.getByRole('option', { name: /Deerfield/ }).click();
  await expect(page.getByRole('heading', { name: 'Deerfield Station' })).toBeVisible();
});

test('without WebGL the planner still works', async ({ page }) => {
  await at(page);
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/?from=NBROOK');
  await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
});

test('ticket date carries into guided planning with reduced motion @phone', async ({ page }) => {
  await at(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.ticket-lines g path').first()).toHaveCSS('animation-name', 'none');
  await page.getByRole('button', { name: 'Today' }).click();
  const calendar = page.getByRole('grid');
  await expect(calendar.getByRole('button', { name: /November 26/ })).toBeDisabled();
  await calendar.getByRole('button', { name: /November 28/ }).click();
  await expect(page.getByRole('button', { name: 'Tomorrow' })).toBeVisible();
  await page.getByRole('button', { name: 'Find trains' }).click();
  await expect(page.getByRole('combobox', { name: 'From: search stations' })).toBeFocused();
  await expect(page).toHaveURL(/date=2026-11-28/);
});
