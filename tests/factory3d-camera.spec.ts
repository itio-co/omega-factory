import { expect, test, type Page } from '@playwright/test';

// Owner ruling 2026-12-13: no animation for camera zoom or rotate view; camera changes snap instantly.
test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000);

type Pose = number[];
type F = { __f3d: { cam: () => number[]; damping: () => boolean } };
const cam = (page: Page) => page.evaluate(() => (window as unknown as F).__f3d.cam());
const damping = (page: Page) => page.evaluate(() => (window as unknown as F).__f3d.damping());
const near = (a: Pose, b: Pose, eps = 1e-3) => a.every((v, i) => Math.abs(v - b[i]) < eps);
/** The pose after the next rendered frame. */
const nextFrame = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number[]>((res) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => res((window as unknown as F).__f3d.cam())),
        ),
      ),
  );

async function start(page: Page) {
  await page.route('**/config.json', (route) =>
    route.fulfill({ json: { features: { factory3d: true } } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Enter the factory' }).click();
  await page.getByTestId('scenario-none').click();
  await page.getByTestId('scenario-start').click();
  await expect(page.getByTestId('factory3d').locator('canvas')).toBeVisible({ timeout: 45_000 });
  await page.waitForFunction(() => !!(window as unknown as { __f3d?: unknown }).__f3d);
  await page.waitForTimeout(2500);
}

test('camera changes (reset view, focus from the Tree) land on the next frame; no damping', async ({
  page,
}) => {
  await start(page);
  const fitted = await cam(page);
  expect(await damping(page)).toBe(false);

  // Orbit by dragging on the canvas, then let go: no inertia, the pose stays put.
  const box = (await page.getByTestId('factory3d').locator('canvas').boundingBox())!;
  // Start on open floor at the lower left, away from stations and labels.
  const cx = box.x + box.width * 0.2,
    cy = box.y + box.height * 0.62;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(cx + i * 12, cy + i * 3);
  await page.mouse.up();
  const released = await nextFrame(page);
  await page.waitForTimeout(700);
  expect(near(await cam(page), released)).toBe(true);
  expect(near(released, fitted, 0.05)).toBe(false);

  // Reset view: the fitted pose is reached on the next frame and does not move afterwards.
  await page.getByRole('button', { name: 'Reset view' }).click();
  const afterFit = await nextFrame(page);
  expect(near(afterFit, fitted)).toBe(true);
  await page.waitForTimeout(1200);
  expect(near(await cam(page), fitted)).toBe(true);

  // Focus a station from the Tree: the camera is at its final pose on the next frame.
  await page.getByRole('button', { name: 'Tree view' }).click();
  const tree = page.locator('.tree.open');
  await expect(tree).toBeVisible();
  await tree
    .getByRole('treeitem')
    .filter({ hasText: /Unload Port/ })
    .first()
    .click();
  const focused = await nextFrame(page);
  await page.waitForTimeout(1200);
  expect(near(await cam(page), focused)).toBe(true);
});
