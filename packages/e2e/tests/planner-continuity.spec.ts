import { FRIDAY_5PM } from '../src/scenarios.ts';
import { at, expect, test } from './support.ts';

test.describe('Planner continuity @phone', () => {
  test('Union Station stays legible while the station request is pending', async ({ page }) => {
    await at(page);
    let release = () => {};
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/v1/stops/CUS', async route => {
      await held;
      await route.continue();
    });
    try {
      await page.goto('/?from=CUS&to=NBROOK');
      const origin = page.getByRole('button', { name: /^From / }).getByText('Chicago Union Station');
      await expect(origin).toBeVisible();
      expect(await origin.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    } finally {
      release();
    }
  });

  test('narrow screens keep the station name and each time intact', async ({ page }) => {
    await at(page);
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto('/?from=CUS&to=NBROOK');
    await expect(page.getByRole('group', { name: 'Next train' })).toBeVisible();
    const origin = page.getByRole('button', { name: /^From / }).getByText('Chicago Union Station');
    expect(await origin.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    // Both on one line, and clear of the wait
    const [leaves, arrives, wait] = await Promise.all(
      [/^5:50$/, /^6:\d\d PM$/, /^\d+$/].map((text) => page.getByRole('group', { name: 'Next train' }).getByRole('img', { name: text }).boundingBox())
    );
    expect(arrives!.y).toBe(leaves!.y);
    expect(arrives!.x + arrives!.width).toBeLessThan(wait!.x);
  });

  test('switching back to cached results never fades them to blank', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    const first = page.getByText('MD-N 2101');
    await expect(first).toBeVisible();
    await page.getByRole('button', { name: 'Tomorrow' }).click();
    await expect(first).toHaveCount(0);
    await page.getByRole('button', { name: 'Today' }).click();
    await expect(first).toBeVisible();
    const results = page.getByRole('region', { name: /Trains from/ });
    expect(await results.evaluate(el => el.getAnimations().some(animation =>
      (animation.effect as KeyframeEffect).getKeyframes().some(frame => frame.opacity === '0')
    ))).toBe(false);
  });

  test('Escape leaves the filtered picker without rendering the full list again', async ({ page }) => {
    await at(page);
    await page.goto('/?view=trip');
    const input = page.getByRole('combobox');
    await input.fill('northb');
    await expect(page.getByRole('option')).toHaveCount(1);
    await input.evaluate(el => {
      const observer = new MutationObserver(() => {
        if (el.isConnected && document.querySelectorAll('[role="option"]').length > 1) {
          document.body.dataset.listFlashed = 'true';
        }
        if (!el.isConnected) observer.disconnect();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    await input.press('Escape');
    await expect(page.getByRole('heading', { name: 'Plan a trip' })).toBeVisible();
    await expect(page.locator('body')).not.toHaveAttribute('data-list-flashed', 'true');
  });

  test('a stale line filter offers a way back to available trips', async ({ page }) => {
    await at(page);
    await page.goto('/?from=NBROOK&to=DEERFIELD&route=BNSF');
    await page.getByRole('button', { name: 'Show all lines' }).click();
    await expect(page.getByText('MD-N 2101')).toBeVisible();
    await expect(page).not.toHaveURL(/route=/);
  });
});

test('Union Station only shows connection status for a slow lookup @phone', async ({ page }) => {
  await at(page);
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/v1/stops/CUS/reachable**', async route => {
    await held;
    await route.continue();
  });
  try {
    await page.goto('/');
    await page.getByRole('button', { name: /^Plan a trip|From choose station/i }).click();
    await page.getByRole('combobox').fill('union');
    await page.clock.pauseAt(FRIDAY_5PM + 60_000);
    await page.getByRole('option', { name: /^Chicago Union Station/ }).click();
    await expect(page.getByRole('combobox', { name: /From Chicago Union Station/ })).toBeFocused();
    const status = page.getByText('Checking direct connections…');
    await page.clock.fastForward(350);
    await expect(status).toHaveCount(0);
    await page.clock.fastForward(100);
    await expect(status).toBeVisible();
  } finally {
    release();
    await page.clock.resume();
  }
  await expect(page.getByRole('group', { name: 'Direct connections' })).toBeVisible();
  await expect(page.getByText('Checking direct connections…')).toHaveCount(0);
});

test('a trip keeps one input focused and can clear a search in place @phone', async ({ page }) => {
  await at(page);
  await page.goto('/?view=trip');
  const input = page.getByRole('combobox');
  await input.fill('union');
  await input.evaluate(el => el.setAttribute('data-original', 'yes'));
  await page.getByRole('option', { name: /^Chicago Union Station/ }).click();
  await expect(input).toHaveAttribute('placeholder', 'Choose destination');
  await expect(input).toHaveAttribute('data-original', 'yes');
  await expect(input).toBeFocused();
  await input.fill('north');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await expect(page.getByRole('group', { name: 'Direct connections' })).toBeVisible();
});

test('a slow failed trip can be retried without losing either station', async ({ page }) => {
  await at(page);
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/v1/trips?**', async route => {
    await held;
    await route.fulfill({ status: 503, json: { title: 'Schedule unavailable' } });
  });
  try {
    await page.goto('/?from=NBROOK&to=DEERFIELD');
    await expect(page.getByText('Finding trains…')).toBeVisible();
  } finally {
    release();
  }
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  await page.unroute('**/v1/trips?**');
  await retry.click();
  await expect(page.getByText('MD-N 2101')).toBeVisible();
  await expect(page).toHaveURL(/from=NBROOK&to=DEERFIELD/);
});
