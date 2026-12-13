import { expect, test } from '@playwright/test';

// The bottom tab row on a narrow phone: every tab fits, or the row shows a › button that brings the rest in.
test.setTimeout(120_000);
const SLOW = { timeout: 45_000 };
test.use({ hasTouch: true, viewport: { width: 360, height: 800 } });

test('tab row at 360: Stations is reachable and never cut without a hint', async ({ page }) => {
  await page.route('**/config.json', (r) => r.fulfill({ json: { features: { factory3d: true } } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Enter the factory' }).click();
  await page.getByTestId('scenario-circuits-balanced').click();
  await page.getByTestId('scenario-start').click();
  await expect(page.getByTestId('factory3d').locator('canvas')).toBeVisible(SLOW);
  const row = page.getByTestId('scenario-chip-row').locator('.row');
  const inside = async (testid: string) => {
    const r = (await row.boundingBox())!;
    const b = (await page.getByTestId(testid).boundingBox())!;
    return b.x >= r.x - 0.5 && b.x + b.width <= r.x + r.width + 0.5;
  };
  // The bottom stack slides in first: measure once the row has its width.
  await expect.poll(async () => (await row.boundingBox())?.width ?? 0, SLOW).toBeGreaterThan(300);
  const tabs = ['flame-toggle', 'build-toggle', 'quests-chip', 'journey-toggle', 'table-toggle'];
  const more = page.getByTestId('tabs-more');
  for (const t of tabs) {
    if (await inside(t)) continue;
    // Cut off: the › hint is there, and it scrolls the tab into view.
    await expect(more).toBeVisible();
    await expect(async () => {
      if (await more.isVisible()) await more.click();
      expect(await inside(t)).toBe(true);
    }).toPass({ timeout: 10_000 });
  }
  // The Stations tab reads in full.
  await expect(page.getByTestId('table-toggle')).toHaveText('Stations');
  const st = page.getByTestId('table-toggle');
  expect(await st.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});
