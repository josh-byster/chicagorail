/** The L beside Metra: its boards, its trips and its trains, from where they are when CTA says, else the timetable */
import { at, expect, test } from './support.ts';

const BELMONT = '41320';

test.describe('The L @phone', () => {
  test('a station shows where each line goes and how long until its next trains', async ({ page }) => {
    await at(page);
    await page.goto(`/?from=${BELMONT}`);
    const board = page.getByRole('region', { name: 'Departures' });
    await expect(board.getByRole('heading', { name: 'Belmont Station' })).toBeVisible();
    const rows = board.getByRole('list', { name: 'Destination' }).getByRole('listitem');
    // One Brown Line train, there and back: for the Loop at 5:10 and for Kimball at 5:40
    await expect(rows).toHaveText([/Kimball.*Brown Line.*(39|40) min/, /Loop.*Brown Line.*(9|10) min/, /95th\/Dan Ryan.*Red Line.*(14|15) min/, /Howard.*Red Line.*(29|30) min/]);
    // Nothing on it is live, and it doesn't say so
    await expect(board.getByText('Scheduled', { exact: true })).toBeVisible();
    await expect(board.getByText('Live', { exact: true })).toHaveCount(0);
    await expect(board.getByText('1 alert')).toBeVisible();
  });

  test('a train that goes out and back opens with every stop, and no claim about where it is', async ({ page }) => {
    await at(page);
    await page.goto(`/?from=${BELMONT}`);
    await page.getByRole('button', { name: /Loop/ }).click();
    const train = page.getByRole('region', { name: 'Train' });
    await expect(train.getByRole('heading', { name: 'Kimball → Loop and back' })).toBeVisible();
    await expect(train.getByRole('listitem')).toHaveCount(5);
    await expect(train.getByText('CTA L · scheduled times')).toBeVisible();
    await expect(train.getByText('Next stop')).toHaveCount(0);
  });

  test('a train CTA is tracking counts down to when it’s really coming, and opens where it is', async ({ page }) => {
    await at(page, undefined, 'l');
    await page.goto(`/?from=${BELMONT}`);
    const board = page.getByRole('region', { name: 'Departures' });
    await expect(board.getByText('Live', { exact: true })).toBeVisible();
    const rows = board.getByRole('list', { name: 'Destination' }).getByRole('listitem');
    // Two minutes behind, and still so when it comes back for Kimball
    await expect(rows).toHaveText([/Kimball.*(41|42) min/, /Loop.*(11|12) min/, /95th\/Dan Ryan.*(14|15) min/, /Howard.*(29|30) min/]);
    await expect(rows.nth(1).getByRole('img', { name: 'Live' })).toBeVisible();
    await expect(rows.nth(2).getByRole('img', { name: 'Live' })).toHaveCount(0);

    await rows.nth(1).getByRole('button').click();
    const train = page.getByRole('region', { name: 'Train' });
    await expect(train.getByText('CTA L · live times')).toBeVisible();
    await expect(train.locator('dl')).toContainText(/Next stop.*Belmont.*Last stop.*Kimball/);
    // Which trip it's making is worked out, so how late it is isn't known
    await expect(train.getByText(/late|early|on time/i)).toHaveCount(0);
  });

  test('another day is a timetable, with a train that calls twice listed twice', async ({ page }) => {
    await at(page);
    await page.goto(`/?from=${BELMONT}&date=2026-11-28`);
    const rows = page.getByRole('list', { name: 'Destination' }).getByRole('listitem');
    await expect(rows).toHaveCount(4);
    await expect(rows.first()).toContainText('5:10 PM');
  });

  test('stations are found by name, told apart from Metra’s', async ({ page }) => {
    await at(page);
    await page.goto('/?view=station');
    await page.getByRole('combobox').fill('howard');
    await page.getByRole('option', { name: /Howard.*L · Red/ }).click();
    await expect(page.getByRole('heading', { name: 'Howard Station' })).toBeVisible();
  });

  test('a trip between two L stations', async ({ page }) => {
    await at(page);
    await page.goto(`/?from=${BELMONT}&to=40900`);
    await expect(page.getByText('5:30 PM').first()).toBeVisible();
    await expect(page.getByText('5:45 PM').first()).toBeVisible();
  });

  test('the start page has CTA’s alerts beside Metra’s', async ({ page }) => {
    await at(page);
    await page.goto('/');
    await page.locator('summary', { hasText: 'L alerts' }).click();
    await expect(page.getByText('Elevator at Argyle Temporarily Out-of-Service')).toBeVisible();
  });
});
