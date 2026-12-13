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
  if (features.factory3d) {
    // The Scenario page is the single entry: start Free play to reach the game.
    await page.getByTestId('scenario-none').click();
    await page.getByTestId('scenario-start').click();
  }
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
  await expect(page.getByTestId('scenario-quests')).toBeVisible();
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

  await page.getByTestId('time-menu').click();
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

// Forklifts and other transport follow decision 61; conveyor items show on belts at every level (owner, round 4).
test('movers show only at slow time; belt items at every level', async ({ page }) => {
  const errors = await enter(page, { factory3d: true });
  const scene = page.getByTestId('factory3d');
  await expect(scene).toHaveAttribute('data-mode', 'floor', SLOW);
  await expect(scene.locator('canvas')).toBeVisible(SLOW);
  // Default time level is the day: forklift routes only, but belt items still flow.
  await expect(scene).toHaveAttribute('data-movers', 'off');
  await expect(scene).toHaveAttribute('data-belt-items', 'on', SLOW);
  await page.getByTestId('time-menu').click();
  await page.getByTitle('Second', { exact: true }).click();
  await expect(scene).toHaveAttribute('data-movers', 'on');
  await expect(scene).toHaveAttribute('data-belt-items', 'on');
  await page.getByTestId('time-menu').click();
  await page.getByTitle('Day', { exact: true }).click();
  await expect(scene).toHaveAttribute('data-movers', 'off');
  await expect(scene).toHaveAttribute('data-belt-items', 'on');
  expect(errors).toEqual([]);
});

async function startScenario(page: Page, id: string) {
  await page.getByTestId('scenario-' + id).click();
  await page.getByTestId('scenario-start').click();
}

test('Scenario picker: saved scopes drive the shared chips; Flame view; save your own', async ({
  page,
}) => {
  const errors = await enter(page, { factory3d: true });
  const scene = page.getByTestId('factory3d');
  await expect(scene.locator('canvas')).toBeVisible(SLOW);
  // Saved views are an in-game tool (Views menu), not an entry point.
  await page.getByTestId('views-menu').click();
  await page.getByTestId('views-list').getByRole('button', { name: 'Matter flows' }).click();
  await expect(page.getByTestId('flow-matter')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('flow-energy')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('flame-toggle').click();
  await expect(page.getByTestId('flame')).toBeVisible();
  await page.getByTestId('views-menu').click();
  await page.getByTestId('views-list').getByRole('button', { name: 'First Light only' }).click();
  await expect(page.getByTestId('flow-energy')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('circuits game Scenario: loads its pack and opens its one Floor Plan', async ({ page }) => {
  const errors = await enter(page, { factory3d: true });
  const scene = page.getByTestId('factory3d');
  await expect(scene.locator('canvas')).toBeVisible(SLOW);
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('scenario-chip').click();
  await expect(page.getByTestId('scenario-page')).toBeVisible();
  await startScenario(page, 'circuits-balanced');
  await expect(scene).toHaveAttribute('data-mode', 'floor');
  await expect(scene.locator('canvas')).toBeVisible(SLOW);
  await expect(page.getByTestId('flame')).toBeVisible();
  await expect(page.getByTestId('flame')).toContainText('Utilization');
  await expect(page.getByTestId('scenario-chip')).toContainText('Circuits: balanced');
  // The Quests dock button shows only the active Scenario's quests.
  await page.getByTestId('quests-chip').click();
  await expect(page.getByTestId('scenario-quests')).toContainText('Hold 240 circuits a minute');
  await page.getByRole('button', { name: 'Close Quests' }).click();
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('scenario-chip').click();
  await startScenario(page, 'circuits-cable-starved');
  await expect(scene).toHaveAttribute('data-mode', 'floor');
  await expect(page.getByTestId('flame')).toContainText('What-if');
  expect(errors).toEqual([]);
});

for (const vp of [
  { name: 'mobile', width: 360, height: 800 },
  { name: 'desktop', width: 1440, height: 900 },
])
  test(
    'Scenario page is the entry (' +
      vp.name +
      '); circuits-balanced enters its Floor Plan; the chip returns',
    async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/config.json', (route) =>
        route.fulfill({ json: { features: { factory3d: true } } }),
      );
      await page.goto('/');
      await page.getByRole('button', { name: 'Enter the factory' }).click();
      await expect(page.getByTestId('scenario-page')).toBeVisible();
      await expect(page.getByTestId('factory3d')).toHaveCount(0);
      await expect(page.getByTestId('quest-circuits-balanced-hold')).toBeVisible();
      await startScenario(page, 'circuits-balanced');
      const scene = page.getByTestId('factory3d');
      await expect(scene).toHaveAttribute('data-mode', 'floor', SLOW);
      await expect(scene.locator('canvas')).toBeVisible(SLOW);
      const chip = page.getByTestId('scenario-chip');
      await expect(chip).toBeVisible();
      await expect(chip).toContainText('Circuits: balanced');
      page.once('dialog', (d) => d.accept());
      await chip.click();
      await expect(page.getByTestId('scenario-page')).toBeVisible();
      expect(errors).toEqual([]);
    },
  );
