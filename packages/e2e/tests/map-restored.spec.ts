/** The map after a phone takes the graphics card back from a page left in the background */
import { at, expect, test } from './support.ts';

test('the map is drawn again when the browser gives it back its graphics', async ({ page }) => {
  await at(page);
  await page.goto('/');
  const canvas = page.locator('.maplibregl-canvas');
  /** Lines and trains take far more bytes than bare ground */
  const drawn = async () => (await canvas.screenshot()).length;
  await expect(canvas).toBeVisible();
  // Until it has settled, whatever else is on the page
  let before = 0;
  await expect(async () => {
    const [once, again] = [await drawn(), await drawn()];
    expect(again).toBe(once);
    before = again;
  }).toPass();

  const lost = await canvas.evaluateHandle((element: HTMLCanvasElement) =>
    element.getContext('webgl2')!.getExtension('WEBGL_lose_context')!
  );
  await lost.evaluate((context) => context.loseContext());
  await expect.poll(drawn).toBeLessThan(before * 0.9);
  await lost.evaluate((context) => context.restoreContext());
  await expect.poll(drawn).toBeGreaterThan(before * 0.95);
});
