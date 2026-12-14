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
// Every selector's first element in one read: its box, or null when it is missing or not rendered (no size,
// display: none, visibility: hidden), the same rule as Playwright's isVisible.
const boxes = (page: Page, sels: string[]) =>
  page.evaluate(
    (ss) =>
      ss.map((s) => {
        const e = document.querySelector(s);
        if (!e) return null;
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') return null;
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      }),
    sels,
  ) as Promise<(Box | null)[]>;
const hit = (a: Box, b: Box) =>
  a.x < b.x + b.width - 0.5 &&
  b.x < a.x + a.width - 0.5 &&
  a.y < b.y + b.height - 0.5 &&
  b.y < a.y + a.height - 0.5;
async function expectApart(page: Page, sels: string[], must: string[]) {
  // The required elements are on screen (a bounded wait, the expect timeout, with a clear message).
  for (const s of must)
    await expect(page.locator(s).first(), s + ' must be on screen').toBeVisible();
  // Then the layout has settled: a panel can be mid-transition right after an interaction, so two reads in a
  // row must agree before the boxes are compared.
  let last = '';
  await expect
    .poll(
      async () => {
        const cur = JSON.stringify(await boxes(page, sels));
        const same = cur === last;
        last = cur;
        return same;
      },
      { message: 'the layout settles' },
    )
    .toBe(true);
  const bs = JSON.parse(last) as (Box | null)[];
  const found: [string, Box][] = [];
  sels.forEach((s, k) => {
    const b = bs[k];
    if (b) found.push([s, b]);
    else expect(must, s + ' must be on screen').not.toContain(s);
  });
  for (let i = 0; i < found.length; i++)
    for (let j = i + 1; j < found.length; j++)
      expect(hit(found[i][1], found[j][1]), found[i][0] + ' overlaps ' + found[j][0]).toBe(false);
}
const CHROME = [
  '[data-testid=time-menu]',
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
      // A game Scenario has no dock (more map); Free play keeps it (below).
      await expect(page.getByTestId('dock')).toHaveCount(0);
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
      // The drawer slides out; tap the scene only once it no longer covers it.
      await expect(page.locator('.tree')).not.toBeInViewport();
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

test('the time bar is one button: open it, pick a scale or a speed, it closes and the label follows', async ({
  page,
}) => {
  const errors = await start(page, 'circuits-cable-starved');
  const btn = page.getByTestId('time-menu');
  await expect(btn).toHaveText(/day\s·\s1×/);
  await expect(page.getByTestId('time-pop')).toHaveCount(0);
  await btn.click();
  await expect(page.getByTestId('time-pop')).toBeVisible();
  await expectApart(
    page,
    ['[data-testid=time-pop]', ...CHROME.slice(1)],
    ['[data-testid=time-pop]'],
  );
  await page.getByTitle('Hour', { exact: true }).click();
  await expect(page.getByTestId('time-pop')).toHaveCount(0);
  await expect(btn).toHaveText(/h\s·\s1×/);
  await btn.click();
  await page.getByTestId('time-pop').getByRole('button', { name: '2× speed' }).click();
  await expect(btn).toHaveText(/h\s·\s2×/);
  await btn.click();
  await expect(page.getByTestId('time-save')).toBeVisible();
  // A tap outside closes it.
  await page.getByTestId('scenario-chip-row').getByTestId('views-menu').click();
  await expect(page.getByTestId('time-pop')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test.describe('Build: drag an icon onto the floor, a ghost, then Accept or Reject (touch)', () => {
  test.use({ hasTouch: true });
  for (const vp of [
    { width: 360, height: 800 },
    { width: 473, height: 1024 },
  ])
    test(
      'place, turn, refuse, reject and accept at ' + vp.width + 'x' + vp.height,
      async ({ page }) => {
        const errors = await start(page, 'circuits-cable-starved', vp);
        const cdp = await page.context().newCDPSession(page);
        type Pt = { x: number; y: number };
        const touch = (type: string, p?: Pt) =>
          cdp.send('Input.dispatchTouchEvent', {
            type: type as 'touchStart',
            touchPoints: p ? [{ x: p.x, y: p.y }] : [],
          });
        const drag = async (a: Pt, b: Pt) => {
          await touch('touchStart', a);
          for (let i = 1; i <= 10; i++)
            await touch('touchMove', {
              x: a.x + ((b.x - a.x) * i) / 10,
              y: a.y + ((b.y - a.y) * i) / 10,
            });
          await touch('touchEnd');
          await page.waitForTimeout(400);
        };
        const tap = async (a: Pt) => {
          await touch('touchStart', a);
          await touch('touchEnd');
          await page.waitForTimeout(400);
        };
        const f3d = <T>(fn: string, ...a: unknown[]) =>
          page.evaluate(([f, args]) => (window as any).__f3d[f as string](...(args as unknown[])), [
            fn,
            a,
          ] as const) as Promise<T>;
        type G = {
          kind: string;
          cell: [number, number];
          rot: number;
          why: string | null;
          at: Pt;
        } | null;
        const bar = page.getByTestId('ghost-bar');
        const centre = async (id: string) => {
          const b = (await page.getByTestId(id).boundingBox())!;
          return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        };
        // The game Scenario has no dock: the quest is on the Scenario chip.
        await expect(page.getByTestId('dock')).toHaveCount(0);
        await page.getByTestId('quests-chip').click();
        await expect(page.getByTestId('quest-circuits-starved-restore')).toContainText('○');
        await page.getByRole('button', { name: 'Close Quests' }).click();
        // Palette: a strip of icons above the time button, not over the map; the Flame closes.
        await page.getByTestId('build-toggle').click();
        await expect(page.getByTestId('build-palette')).toBeVisible();
        await expect(page.getByTestId('flame')).toHaveCount(0);
        await expect(page.getByTestId('palette-count-cable')).toHaveText('2');
        await expectApart(
          page,
          [...CHROME, '[data-testid=build-palette]'],
          ['[data-testid=time-menu]', '[data-testid=build-palette]'],
        );
        const before = await f3d<string[]>('ids');
        // Drag the cable assembler icon onto a free tile: a green ghost, Accept on.
        await drag(await centre('palette-cable'), await f3d<Pt>('cell', 0, 4));
        let g = await f3d<G>('ghost');
        expect(g?.kind).toBe('new');
        await expect(bar).toHaveAttribute('data-state', 'valid');
        await expect(page.getByTestId('ghost-accept')).toBeEnabled();
        // Turn it: the button, then R.
        const r0 = g!.rot;
        await page.getByTestId('ghost-rotate').click();
        expect((await f3d<G>('ghost'))!.rot).toBe((r0 + 1) % 4);
        await page.keyboard.press('r');
        expect((await f3d<G>('ghost'))!.rot).toBe((r0 + 2) % 4);
        // Onto another station: red, Accept off, with the reason.
        g = await f3d<G>('ghost');
        await drag(g!.at, await f3d<Pt>('station', 'circuit'));
        await expect(bar).toHaveAttribute('data-state', 'invalid');
        await expect(page.getByTestId('ghost-accept')).toBeDisabled();
        await expect(page.getByTestId('ghost-why')).toContainText('Occupied');
        // Reject: nothing changed.
        await page.getByTestId('ghost-reject').click();
        expect(await f3d<G>('ghost')).toBeNull();
        expect(await f3d<string[]>('ids')).toEqual(before);
        await expect(page.getByTestId('palette-count-cable')).toHaveText('2');
        // Again, and Accept: a new station; 160 -> 240 a minute; the quest completes.
        await drag(await centre('palette-cable'), await f3d<Pt>('cell', 0, 4));
        await expect(bar).toHaveAttribute('data-state', 'valid');
        await page.getByTestId('ghost-accept').click();
        await expect.poll(() => f3d<string[]>('ids')).toContain('cable~1');
        await expect(page.getByTestId('palette-count-cable')).toHaveText('3');
        await expect(
          page.locator('.labels .tag', { hasText: 'Cable assemblers (+1)' }),
        ).toHaveCount(1);
        await page.getByTestId('quests-chip').click();
        const quest = page.getByTestId('quest-circuits-starved-restore');
        await expect(quest).toContainText('✓');
        await expect(quest).not.toContainText('/ 240');
        await page.getByRole('button', { name: 'Close Quests' }).click();
        // Move an existing station, then Reject: it is back where it was.
        await page.getByTestId('build-toggle').click();
        const cell = await f3d<[number, number]>('cellOf', 'circuit');
        await tap(await f3d<Pt>('station', 'circuit'));
        g = await f3d<G>('ghost');
        expect(g?.kind).toBe('move');
        await drag(g!.at, await f3d<Pt>('cell', 4, -4));
        expect((await f3d<G>('ghost'))!.cell).not.toEqual(cell);
        await page.getByTestId('ghost-reject').click();
        expect(await f3d<[number, number]>('cellOf', 'circuit')).toEqual(cell);
        // Reset my changes takes the placed station off again.
        await page.getByTestId('build-reset').click();
        await expect(page.getByTestId('palette-count-cable')).toHaveText('2');
        await expect.poll(() => f3d<string[]>('ids')).not.toContain('cable~1');
        expect(errors).toEqual([]);
      },
    );
});

test('Free play keeps the dock, Place View and World map; a game Scenario hides them', async ({
  page,
}) => {
  await start(page, 'none');
  const scene = page.getByTestId('factory3d');
  await expect(page.getByTestId('dock')).toBeVisible();
  await expect(scene.getByRole('link', { name: 'World map' })).toBeVisible();
  await expect(scene.getByRole('link', { name: 'Place View', exact: true })).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.getByTestId('scenario-chip').click();
  await page.getByTestId('scenario-circuits-balanced').click();
  await page.getByTestId('scenario-start').click();
  await expect(scene.locator('canvas')).toBeVisible(SLOW);
  await expect(scene.getByRole('link', { name: 'Floor plan' })).toBeVisible();
  await expect(page.getByTestId('dock')).toHaveCount(0);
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
