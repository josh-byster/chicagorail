/**
 * One train: the journey bar, stop list, cancellations, stops that open their
 * station, the way back, and the map following the train.
 */
import type { Page } from '@playwright/test';
import { FRIDAY_5PM } from '../src/scenarios.ts';
import { at, expect, switchTo, test, chicago } from './support.ts';

const open = (page: Page, trip: string) => page.goto(`/?train=${trip}&service_date=2026-11-27`);
/** The train's stop list: an ordered list of buttons, each opening that station */
const stops = (page: Page) => page.locator('main ol');
const stop = (page: Page, name: string) =>
  stops(page)
    .getByRole('button')
    .filter({ has: page.getByText(name, { exact: true }) });

test.describe('Train view', () => {
  test('a late train: delay, journey bar with the scheduled arrival crossed out', async ({ page }) => {
    await at(page);
    await open(page, 'BNSF_BN1299_V1_A');
    await expect(page.getByRole('heading', { name: 'Chicago Union Station → Aurora' })).toBeVisible();
    await expect(page.getByText('Train 1299')).toBeVisible();
    await expect(page.getByText('22 min late').first()).toBeVisible();
    // Departed 4:20, now due at Aurora 5:34 instead of 5:12
    const bar = page.locator('main').getByText('1 hr 14 min').locator('..');
    await expect(bar).toContainText('4:20 PM');
    await expect(bar).toContainText('5:34 PM');
    await expect(bar.locator('.line-through')).toHaveText('5:12 PM');
  });

  test('lists every stop with its live time, the scheduled one crossed out', async ({ page }) => {
    await at(page);
    await open(page, 'BNSF_BN1299_V1_A');
    await expect(stops(page).getByRole('listitem')).toHaveCount(6);
    const naperville = stop(page, 'Naperville');
    await expect(naperville).toContainText('5:20 PM');
    await expect(naperville.locator('.line-through')).toHaveText('4:58 PM');
    // Stops already passed keep their scheduled time only
    await expect(stop(page, 'Western Avenue').locator('.line-through')).toHaveCount(0);
  });

  test('an on-time train shows each time once', async ({ page }) => {
    await at(page);
    await open(page, 'BNSF_BN1301_V1_A');
    await expect(stop(page, 'Lisle')).toContainText('5:10 PM');
    await expect(page.locator('main .line-through')).toHaveCount(0);
  });

  test('a canceled train says so, with no journey bar and no doubled times', async ({ page }) => {
    await at(page);
    await open(page, 'BNSF_BN1303_V1_A');
    await expect(page.getByText('Metra has canceled this train.')).toBeVisible();
    await expect(page.getByText('Canceled').first()).toBeVisible();
    await expect(stop(page, 'Naperville')).toHaveText(/^6:08 PM\s*Naperville$/);
  });

  test('a train that has not left yet runs on its schedule', async ({ page }) => {
    await at(page);
    await open(page, 'BNSF_BN1305_V1_A');
    await expect(page.getByRole('heading', { name: 'Chicago Union Station → Aurora' })).toBeVisible();
    await expect(page.getByText('6:00 PM').first()).toBeVisible();
    await expect(page.getByText('52 min')).toBeVisible();
  });

  test('tapping a stop opens that station', async ({ page }) => {
    await at(page);
    await open(page, 'BNSF_BN1299_V1_A');
    await stop(page, 'Naperville').click();
    await expect(page).toHaveURL(/from=NAPERVILLE/);
    await expect(page).not.toHaveURL(/train=/);
    await expect(page.getByRole('heading', { name: 'Naperville Station' })).toBeVisible();
  });

  test('opened from the start screen, Back goes home', async ({ page }) => {
    await at(page);
    await open(page, 'BNSF_BN1299_V1_A');
    await page.getByRole('button', { name: /Back/ }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Plan a trip' })).toBeVisible();
  });

  test('an unknown train says it is not in the schedule', async ({ page }) => {
    await at(page);
    await open(page, 'NOPE_123');
    await expect(page.getByRole('alert')).toBeVisible();
  });
});

test.describe('Map follows the open train', () => {
  test("another day's run isn't taken for the one that's out now", async ({ page }) => {
    await at(page);
    // Monday's 1299, while Friday's is on the map. Dragging offers to follow only a train being followed
    await page.goto('/?train=BNSF_BN1299_V1_A&service_date=2026-11-30');
    const canvas = page.locator('.maplibregl-canvas');
    await expect(canvas).toBeVisible();
    await page.waitForTimeout(2500);
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6 + 200, box.y + box.height * 0.5 + 100, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    await expect(page.getByRole('button', { name: 'Follow train' })).toHaveCount(0);
  });

  test('dragging the map stops following; the locate button picks the train back up', async ({ page }) => {
    await at(page);
    await open(page, 'BNSF_BN1299_V1_A');
    const follow = page.getByRole('button', { name: 'Follow train' });
    await expect(page.getByRole('heading', { name: 'Chicago Union Station → Aurora' })).toBeVisible();
    // Let the camera arrive, then drag the map well clear of the pane
    await page.waitForTimeout(1800);
    await expect(follow).toHaveCount(0);
    await page.mouse.move(1100, 450);
    await page.mouse.down();
    await page.mouse.move(1000, 400, { steps: 8 });
    await page.mouse.up();
    await expect(follow).toBeVisible();
    await follow.click();
    await expect(follow).toHaveCount(0);
  });
});

test.describe('Progress agrees everywhere', () => {
  const listProgress = async (page: Page, train: string) =>
    Number(
      await page
        .getByRole('button', { name: new RegExp(`${train} to`) })
        .locator('[data-progress]')
        .getAttribute('data-progress')
    );
  const viewProgress = async (page: Page) =>
    Number(await page.locator('main [data-progress]').first().getAttribute('data-progress'));

  for (const [scenario, train, trip, expected] of [
    // Left 4:20, due 5:34 (22 late): 40 of 74 minutes
    ['live', '1299', 'BNSF_BN1299_V1_A', 54],
    // Left 4:40, due 5:30 (2 early, not 5:32): 20 of 50 minutes
    ['edge', '1301', 'BNSF_BN1301_V1_A', 40],
  ] as const) {
    test(`train ${train}: the live list and the train view show the same progress, by time`, async ({ page }) => {
      await at(page, undefined, scenario);
      await page.goto('/');
      await page.getByRole('button', { name: /^Live trains/ }).click();
      const inList = await listProgress(page, train);
      expect(inList).toBeGreaterThanOrEqual(expected - 1);
      expect(inList).toBeLessThanOrEqual(expected + 1);
      await page.goto(`/?train=${trip}&service_date=2026-11-27`);
      await expect(page.getByRole('heading', { name: 'Chicago Union Station → Aurora' })).toBeVisible();
      const inView = await viewProgress(page);
      expect(Math.abs(inView - inList)).toBeLessThanOrEqual(1);
    });
  }
});

test('a train link without a date, after midnight, is the one still out', async ({ page }) => {
  await at(page, chicago('2026-11-25', '00:30'), 'schedule');
  await page.goto('/?train=MD-N_MN2107_V1_A');
  await expect(page.getByRole('heading', { name: 'Chicago Union Station → Fox Lake' })).toBeVisible();
  await expect(page.getByText('Tuesday, November 24')).toBeVisible();
});

test('finding a station with ⌘K closes the open train', async ({ page }) => {
  await at(page);
  await open(page, 'BNSF_BN1299_V1_A');
  await expect(page.getByRole('heading', { name: 'Chicago Union Station → Aurora' })).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: /search/i }).fill('northbrook');
  await page.getByRole('option', { name: /Northbrook/ }).click();
  await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
});

test('the next stop is one the train will make, as in the live list', async ({ page }) => {
  await at(page, undefined, 'edge');
  // 2101 is heading for Glenview, which Metra says it's skipping
  await open(page, 'MD-N_MN2101_V1_A');
  await expect(stop(page, 'Northbrook').locator('.font-semibold')).toHaveText('Northbrook');
});

test('old links still open what they used to', async ({ page }) => {
  await at(page);
  await page.goto('/departures?stop=NBROOK');
  await expect(page.getByRole('heading', { name: 'Northbrook Station' })).toBeVisible();
  await page.goto('/train/BNSF_BN1299_V1_A?service_date=2026-11-27');
  await expect(page.getByRole('heading', { name: 'Chicago Union Station → Aurora' })).toBeVisible();
});

test.describe('The line diagram', () => {
  test('the train sits between the stop it made and the next one, and moves with the clock', async ({ page }) => {
    await at(page);
    await open(page, 'BNSF_BN1299_V1_A');
    // 22 minutes late: it left Western Avenue at 4:49, and Lisle is at 5:12
    const marker = page.locator('[data-train-at]');
    await expect(marker).toHaveCount(1);
    await expect(stops(page).getByRole('listitem').filter({ has: marker })).toContainText('Western Avenue');
    const before = Number(await marker.getAttribute('data-train-at'));
    expect(before).toBeCloseTo(11 / 23, 1);
    await expect(page.locator('main dl')).toContainText(/Next stop\s*Lisle.*22 min late.*11\s*min/);
    await page.clock.runFor(4 * 60_000);
    await expect(page.locator('main dl')).toContainText(/Next stop\s*Lisle.*7\s*min/);
    expect(Number(await marker.getAttribute('data-train-at'))).toBeGreaterThan(before + 0.1);
  });

  test('only a train on its way is drawn', async ({ page }) => {
    await at(page);
    for (const trip of ['BNSF_BN1303_V1_A', 'BNSF_BN1305_V1_A', 'BNSF_BN1297_V1_A']) {
      await open(page, trip);
      await expect(stops(page).getByRole('listitem')).toHaveCount(6);
      await expect(page.locator('[data-train-at]')).toHaveCount(0);
    }
  });

  test('a long way in, the stops behind are folded until asked for @phone', async ({ page }) => {
    await at(page);
    await open(page, 'BNSF_BN1200_V1_A');
    // Last leg of six stops: the one just made and the last one stay
    await expect(stops(page).getByRole('listitem')).toHaveCount(2);
    await expect(stop(page, 'Chicago Union Station')).toBeInViewport();
    await page.getByRole('button', { name: 'Show 4 earlier stops' }).click();
    await expect(stops(page).getByRole('listitem')).toHaveCount(6);
    await page.getByRole('button', { name: 'Hide 4 earlier stops' }).click();
    await expect(stops(page).getByRole('listitem')).toHaveCount(2);
  });

  test('scrolled down, the bar still says which train, where to and what’s next @phone', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 560 });
    await at(page);
    await open(page, 'BNSF_BN1299_V1_A');
    const slim = page.getByRole('region', { name: 'Train' }).getByText('to Aurora', { exact: true });
    await expect(slim).toHaveCSS('opacity', '0');
    await stop(page, 'Aurora').scrollIntoViewIfNeeded();
    await expect(slim).toHaveCSS('opacity', '1');
    await expect(slim).toBeInViewport();
    await expect(page.getByText('Train 1299')).toBeInViewport();
  });
});

test.describe('A train getting in', () => {
  // 1200 is due at 5:21, six minutes late. Metra takes back its prediction at the last stop as the train reaches it
  const arrive = async (page: Page, minutes: number) => {
    const now = FRIDAY_5PM + minutes * 60_000;
    await switchTo('arrived', now);
    await page.clock.pauseAt(now);
    await page.clock.runFor(35_000);
  };

  test('watched until it’s in, it has arrived, as late as Metra last said @phone', async ({ page }) => {
    await at(page, FRIDAY_5PM + 26 * 60_000);
    await open(page, 'BNSF_BN1200_V1_A');
    const main = page.locator('main dl');
    await expect(main).toContainText(/Arriving\s*Chicago Union Station\s*6 min late|6 min late\s*1\s*min/);
    const due = await stop(page, 'Chicago Union Station').innerText();
    const refreshed = page.waitForResponse(/BNSF_BN1200_V1_A/);
    await arrive(page, 28);
    await refreshed;
    await expect(main).toContainText(/Arrived\s*Chicago Union Station\s*6 min late/);
    expect(await stop(page, 'Chicago Union Station').innerText()).toBe(due);
    // The stops it folded away stay so
    await expect(stops(page).getByRole('listitem')).toHaveCount(2);
  });

  test('opened once it’s in, it’s only said when it was due', async ({ page }) => {
    await at(page, FRIDAY_5PM + 28 * 60_000, 'arrived');
    await open(page, 'BNSF_BN1200_V1_A');
    await expect(page.locator('main dl')).toContainText(/Was due\s*Chicago Union Station\s*Scheduled/);
    await expect(stops(page).getByRole('listitem')).toHaveCount(6);
  });
});
