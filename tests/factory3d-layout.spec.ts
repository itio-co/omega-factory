import { expect, test, type Page } from '@playwright/test';

// Layout, building and the view-scoped Tree of the 3D app (behind the factory3d flag, software WebGL: serial).
test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);
const SLOW = { timeout: 60_000 };

async function start(page: Page, id: string, size = { width: 473, height: 1024 }) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize(size);
  await page.route('**/config.json', (r) => r.fulfill({ json: { features: { factory3d: true } } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Enter the factory' }).click();
  await page.getByTestId('scenario-' + id).click();
  await page.getByTestId('scenario-start').click();
  await expect(page.getByTestId('factory3d').locator('canvas')).toBeVisible(SLOW);
  await page.waitForFunction(() => '__f3d' in window, undefined, SLOW);
  await page.waitForTimeout(1500);
  return errors;
}

type Box = { x: number; y: number; width: number; height: number };
async function box(page: Page, sel: string): Promise<Box | null> {
  const l = page.locator(sel).first();
  // Retry: a panel can be mid-transition right after an interaction.
  for (let i = 0; i < 10; i++) {
    if ((await l.count()) && (await l.isVisible())) {
      const b = await l.boundingBox({ timeout: 3000 }).catch(() => null);
      if (b) return b;
    }
    await page.waitForTimeout(500);
  }
  return null;
}
const hit = (a: Box, b: Box) =>
  a.x < b.x + b.width - 0.5 &&
  b.x < a.x + a.width - 0.5 &&
  a.y < b.y + b.height - 0.5 &&
  b.y < a.y + a.height - 0.5;
async function expectApart(page: Page, sels: string[], must: string[]) {
  const found: [string, Box][] = [];
  for (const s of sels) {
    const b = await box(page, s);
    if (b) found.push([s, b]);
    else expect(must, s + ' must be on screen').not.toContain(s);
  }
  for (let i = 0; i < found.length; i++)
    for (let j = i + 1; j < found.length; j++)
      expect(hit(found[i][1], found[j][1]), found[i][0] + ' overlaps ' + found[j][0]).toBe(false);
}
const CHROME = [
  '[data-testid=dock]',
  '.timebar',
  '.flowchips',
  '[data-testid=scenario-chip-row]',
  '[data-testid=model-checks]',
];
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 412, height: 915 },
  { width: 473, height: 1024 },
  { width: 800, height: 1280 },
];

for (const vp of VIEWPORTS)
  test(
    'nothing overlaps: dock, time bar, Flame, chips, Tree and sheet at ' +
      vp.width +
      'x' +
      vp.height,
    async ({ page }) => {
      const errors = await start(page, 'circuits-cable-starved', vp);
      const flame = '[data-testid=flame]';
      // Flame open (a game Scenario opens it) with the checks shown.
      await expect(page.getByTestId('flame')).toBeVisible();
      await page.getByRole('button', { name: 'Model checks' }).click();
      await expect(page.getByTestId('model-checks')).toBeVisible();
      await expectApart(page, [...CHROME, flame], [...CHROME, flame]);
      // Flame closed.
      await page.getByTestId('flame-toggle').click();
      await expect(page.getByTestId('flame')).toHaveCount(0);
      await expectApart(page, CHROME, CHROME);
      // The Tree: opaque, replaces the Flame (never both), and clear of everything else.
      await page.getByTestId('flame-toggle').click();
      await page.getByRole('button', { name: 'Tree view' }).click();
      await expect(page.locator('.tree.open')).toBeVisible();
      await expect(page.getByTestId('flame')).toHaveCount(0);
      const bg = await page.locator('.tree').evaluate((e) => getComputedStyle(e).backgroundColor);
      expect(bg).not.toMatch(/rgba\(.*,\s*0?\.\d+\)/);
      await expectApart(page, [...CHROME, '.tree.open'], [...CHROME, '.tree.open']);
      await page.locator('.tree.open').getByRole('button', { name: 'Close' }).click();
      // A station sheet also replaces the Flame and stays clear of the chrome.
      const at = await page.evaluate(() => (window as any).__f3d.station('cable'));
      await page.mouse.click(at.x, at.y);
      await expect(page.locator('.sheet.open')).toBeVisible();
      await expect(page.getByTestId('flame')).toHaveCount(0);
      await expectApart(page, [...CHROME, '.sheet.open'], [...CHROME, '.sheet.open']);
      // One label per station: no duplicate names, the real count, no stale one.
      const tags = await page.locator('.labels .tag').allTextContents();
      expect(tags.filter((t) => /Cable assemblers/.test(t)).length).toBe(1);
      expect(tags.join('|')).toContain('Cable assemblers (2)');
      expect(tags.join('|')).not.toContain('Cable assemblers (3)');
      expect(errors).toEqual([]);
    },
  );

test('the Flame lead time works for the circuits pack, with no "load" message', async ({
  page,
}) => {
  await start(page, 'circuits-balanced');
  await page.getByTestId('flame').getByLabel('Metric').selectOption({ label: 'Lead time' });
  await expect(page.getByTestId('flame-bar').first()).toBeVisible();
  await expect(page.getByTestId('flame')).not.toContainText('load v8-line');
});

test('add a cable assembler in the cable-starved Scenario: 160 -> 240 a minute, the quest completes', async ({
  page,
}) => {
  const errors = await start(page, 'circuits-cable-starved');
  await page.getByTestId('dock-quests').click();
  await expect(page.getByTestId('quest-circuits-starved-restore')).toContainText('○');
  await page.getByRole('button', { name: 'Close Quests' }).click();
  await page.getByTestId('build-toggle').click();
  await expect(page.getByTestId('build-count-cable')).toHaveText('2');
  await page.getByTestId('build-add-cable').click();
  await expect(page.getByTestId('build-count-cable')).toHaveText('3');
  // The label, the Quests and the Flame follow the count.
  await expect(page.locator('.labels .tag', { hasText: 'Cable assemblers (3)' })).toHaveCount(1);
  await page.getByTestId('dock-quests').click();
  await expect(page.getByTestId('quest-circuits-starved-restore')).toContainText('✓');
  await page.getByRole('button', { name: 'Close Quests' }).click();
  // Edits are saved with the Scenario and can be reset.
  await page.getByTestId('build-toggle').click();
  await page.getByTestId('build-remove-cable').click();
  await expect(page.getByTestId('build-count-cable')).toHaveText('2');
  await page.getByTestId('build-add-cable').click();
  await page.getByTestId('build-reset').click();
  await expect(page.getByTestId('build-count-cable')).toHaveText('2');
  expect(errors).toEqual([]);
});

test('tap a station, then drag it: it moves on the grid and stays inside the walls', async ({
  page,
}) => {
  const errors = await start(page, 'circuits-cable-starved');
  const f3d = (fn: string, ...a: unknown[]) =>
    page.evaluate(([f, args]) => (window as any).__f3d[f as string](...(args as unknown[])), [
      fn,
      a,
    ] as const);
  const before = (await f3d('cellOf', 'cable')) as [number, number];
  const at = (await f3d('station', 'cable')) as { x: number; y: number };
  await page.mouse.click(at.x, at.y);
  await expect(page.locator('.sheet.open')).toBeVisible();
  const to = (await f3d('cell', 0, 4)) as { x: number; y: number };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move((at.x + to.x) / 2, (at.y + to.y) / 2, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => ((await f3d('cellOf', 'cable')) as [number, number])[1])
    .toBeGreaterThan(before[1]);
  // Dropped outside the floor (the shipping area or beyond the wall): refused, the station stays.
  const now = (await f3d('cellOf', 'cable')) as [number, number];
  const at2 = (await f3d('station', 'cable')) as { x: number; y: number };
  const wall = (await f3d('cell', -30, 4)) as { x: number; y: number };
  await page.mouse.move(at2.x, at2.y);
  await page.mouse.down();
  await page.mouse.move(wall.x, wall.y, { steps: 10 });
  await page.mouse.up();
  expect(await f3d('cellOf', 'cable')).toEqual(now);
  expect(errors).toEqual([]);
});

test('Free play keeps the Place View and World map; a game Scenario hides them', async ({
  page,
}) => {
  await start(page, 'none');
  const scene = page.getByTestId('factory3d');
  await expect(scene.getByRole('link', { name: 'World map' })).toBeVisible();
  await expect(scene.getByRole('link', { name: 'Place View', exact: true })).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('scenario-chip').click();
  await page.getByTestId('scenario-circuits-balanced').click();
  await page.getByTestId('scenario-start').click();
  await expect(scene.locator('canvas')).toBeVisible(SLOW);
  await expect(scene.getByRole('link', { name: 'Floor plan' })).toBeVisible();
  await expect(scene.getByRole('link', { name: 'World map' })).toHaveCount(0);
  await expect(scene.getByRole('link', { name: 'Place View', exact: true })).toHaveCount(0);
});

test('the Tree shows only the Floor Plan: no World or Place rows, no other Place in the System list', async ({
  page,
}) => {
  await start(page, 'none');
  await page.getByRole('button', { name: 'Tree view' }).click();
  const tree = page.locator('.tree.open');
  await expect(tree).toBeVisible();
  await expect(tree.getByRole('treeitem').first()).toBeVisible();
  const rows = (await tree.getByRole('treeitem').allTextContents()).join('|');
  for (const out of ['Earth', 'World', 'Europe', 'Asia', 'Africa', 'Rotterdam'])
    expect(rows).not.toContain(out);
  const groups = await tree.getByLabel('Group by').locator('option').allTextContents();
  expect(groups.join('|')).toContain('Plan');
  expect(groups.join('|')).not.toContain('Place');
  // Every System offered lies wholly inside this plan.
  const sys = await tree.getByLabel('System').locator('option').allTextContents();
  expect(sys.join('|')).not.toMatch(/world/i);
  // Switching to the other groupings stays scoped as well.
  for (const g of ['origin', 'bom']) {
    await tree.getByLabel('Group by').selectOption(g);
    const t = (await tree.getByRole('treeitem').allTextContents()).join('|');
    expect(t).not.toMatch(/Rotterdam|Europe|Asia/);
  }
});
