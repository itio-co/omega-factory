import { expect, test } from '@playwright/test';

// Starting a game Scenario calls show() twice (on mount, then when the Scenario opens its Floor Plan). A stale
// call that resumed late used to swap in an empty #stage, so phones showed the HUD over a blank scene.
test.describe.configure({ mode: 'serial' });
test.use({
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
  viewport: { width: 473, height: 1024 },
  actionTimeout: 60_000,
});

test('a game Scenario always draws its scene on a phone (repeated starts)', async ({ page }) => {
  test.setTimeout(600_000);
  // Phone-speed CPU: the two show() calls overlap the way they do on a real phone.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.route('**/config.json', (r) => r.fulfill({ json: { features: { factory3d: true } } }));
  for (let i = 0; i < 5; i++) {
    await page.goto('/');
    // After the first start the app may open straight on the Scenarios page.
    const enter = page.getByRole('button', { name: 'Enter the factory' });
    await expect(enter.or(page.getByTestId('scenario-start'))).toBeVisible();
    if (await enter.isVisible()) await enter.click();
    await page.getByTestId('scenario-circuits-cable-starved').click();
    await page.getByTestId('scenario-start').click();
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const s = document.querySelector('#stage');
            return (
              !!s?.isConnected &&
              !!s.querySelector('canvas') &&
              s.querySelectorAll('.labels .tag').length > 0
            );
          }),
        { timeout: 90_000, message: 'load ' + (i + 1) + ': the scene is drawn in the live #stage' },
      )
      .toBe(true);
    await expect(page.locator('#stage')).toHaveCount(1);
  }
});
