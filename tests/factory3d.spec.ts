import { expect, test, type Page } from '@playwright/test';

// The 3D views are heavy (software WebGL in CI), so run them one at a time.
test.describe.configure({ mode: 'serial' });
test.setTimeout(90_000);
// The first open lazy-loads the three.js chunks (dev server transforms them on demand).
const SLOW = { timeout: 45_000 };

async function enter(page: Page, features: Record<string, boolean>) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/config.json', (route) => route.fulfill({ json: { features } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Enter the factory' }).click();
  return errors;
}

test('factory3d off: the old shell is unchanged', async ({ page }) => {
  await enter(page, { factory3d: false });
  await expect(page.getByRole('button', { name: 'Save factory' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toContainText('Factory');
  await expect(page.getByTestId('factory3d')).toHaveCount(0);
  await expect(page.getByTestId('model-checks')).toHaveCount(0);
});

test('factory3d on: the 3D board is the main page, wired to the running game', async ({ page }) => {
  const errors = await enter(page, { factory3d: true, wishes: true });
  const scene = page.getByTestId('factory3d');
  await expect(scene).toHaveAttribute('data-mode', 'floor', SLOW);
  await expect(scene.locator('canvas')).toBeVisible(SLOW);
  // HUD numbers come from the engine, not the demo constants.
  await expect(scene.locator('.hud-stats')).not.toContainText('1,240');
  // The old shell's features stay reachable from the dock.
  const dock = page.getByTestId('dock');
  await expect(dock.getByRole('button', { name: 'Make a Wish' })).toBeVisible();
  await dock.getByRole('button', { name: 'Open quest board' }).click();
  await expect(page.locator('.panel-backdrop')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.panel-backdrop')).toHaveCount(0);
  await dock.getByRole('button', { name: '2× speed' }).click();
  await expect(dock.getByRole('button', { name: '2× speed' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Model checks' }).click();
  await expect(page.getByTestId('model-checks')).toContainText('All rules hold');
  expect(errors).toEqual([]);
});

test('switch to the World map; chips, time bar and Tree groupings are shared', async ({ page }) => {
  const errors = await enter(page, { factory3d: true });
  const scene = page.getByTestId('factory3d');
  await expect(scene.locator('canvas')).toBeVisible(SLOW);
  await scene.getByRole('link', { name: 'World map' }).click();
  await expect(scene).toHaveAttribute('data-mode', 'world');
  await expect(scene.locator('canvas')).toBeVisible(SLOW);

  for (const k of ['matter', 'energy', 'information'])
    await expect(page.getByTestId('flow-' + k)).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('flow-energy').click();
  await expect(page.getByTestId('flow-energy')).toHaveAttribute('aria-pressed', 'false');

  await page.getByTitle('Hour', { exact: true }).click();
  await expect(page.getByTestId('view-coord')).toContainText('x h');

  await scene.getByRole('button', { name: 'Tree view' }).click();
  const tree = scene.locator('.tree');
  await expect(tree).toHaveClass(/open/);
  await tree.getByLabel('Group by').selectOption('origin');
  await expect(tree.getByRole('treeitem', { name: /Inner/ }).first()).toBeVisible();
  await tree.getByLabel('Group by').selectOption('bom');
  await expect(tree.getByRole('treeitem', { name: /Frame/ }).first()).toBeVisible();

  // World map -> Place View (site plot) -> Floor Plan View, in place; the shared controls stay.
  await scene.getByRole('link', { name: 'Place View', exact: true }).click();
  await expect(scene).toHaveAttribute('data-mode', 'place');
  await expect(page.getByTestId('place-view')).toContainText('First Light');
  await expect(page.getByTestId('flow-matter')).toBeVisible();
  await expect(page.getByTestId('view-coord')).toContainText('site:f1');
  await page.getByRole('button', { name: 'Open Floor Plan' }).click();
  await expect(scene).toHaveAttribute('data-mode', 'floor');
  await expect(scene.locator('canvas')).toBeVisible(SLOW);
  await scene.getByRole('link', { name: 'Back to the Place View' }).click();
  await expect(scene).toHaveAttribute('data-mode', 'place');
  await page.getByRole('button', { name: 'World map' }).click();
  await expect(scene).toHaveAttribute('data-mode', 'world');
  expect(errors).toEqual([]);
});

test('movers show only at slow time; routes remain otherwise', async ({ page }) => {
  const errors = await enter(page, { factory3d: true });
  const scene = page.getByTestId('factory3d');
  await expect(scene).toHaveAttribute('data-mode', 'floor', SLOW);
  await expect(scene.locator('canvas')).toBeVisible(SLOW);
  // Default time level is the day: routes only.
  await expect(scene).toHaveAttribute('data-movers', 'off');
  await page.getByTitle('Second', { exact: true }).click();
  await expect(scene).toHaveAttribute('data-movers', 'on');
  await page.getByTitle('Day', { exact: true }).click();
  await expect(scene).toHaveAttribute('data-movers', 'off');
  expect(errors).toEqual([]);
});

test('Scenario picker: saved scopes drive the shared chips; Flame view; save your own', async ({
  page,
}) => {
  const errors = await enter(page, { factory3d: true });
  const scene = page.getByTestId('factory3d');
  await expect(scene.locator('canvas')).toBeVisible(SLOW);
  const bar = page.getByTestId('scopebar');
  await bar.getByLabel('Scenario', { exact: true }).selectOption({ label: 'Matter flows' });
  await expect(page.getByTestId('flow-matter')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('flow-energy')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('flow-information')).toHaveAttribute('aria-pressed', 'false');
  // A place filter shows the Outer aggregate for everything else.
  await bar.getByLabel('Place').selectOption('f1');
  await expect(page.getByTestId('outer')).toContainText('Outer:');
  await bar.getByTestId('flame-toggle').click();
  await expect(page.getByTestId('flame')).toBeVisible();
  await bar.getByRole('button', { name: 'Save as…' }).click();
  await bar.getByLabel('Scenario name').fill('My view');
  await bar.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(bar.getByLabel('Scenario', { exact: true })).toHaveValue('mine-my-view');
  await bar.getByLabel('Scenario', { exact: true }).selectOption('');
  await expect(page.getByTestId('flow-energy')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('circuits game Scenario: loads its pack and opens its one Floor Plan', async ({ page }) => {
  const errors = await enter(page, { factory3d: true });
  const scene = page.getByTestId('factory3d');
  await expect(scene.locator('canvas')).toBeVisible(SLOW);
  const pick = page.getByTestId('scopebar').getByLabel('Scenario', { exact: true });
  await pick.selectOption({ label: 'Circuits: balanced (3:2)' });
  await expect(scene).toHaveAttribute('data-mode', 'floor');
  await expect(scene.locator('canvas')).toBeVisible(SLOW);
  await expect(page.getByTestId('flame')).toBeVisible();
  await expect(page.getByTestId('flame')).toContainText('Utilization');
  await pick.selectOption({ label: 'Circuits: cable starved (2 cable assemblers)' });
  await expect(scene).toHaveAttribute('data-mode', 'floor');
  await expect(page.getByTestId('flame')).toContainText('What-if');
  expect(errors).toEqual([]);
});
