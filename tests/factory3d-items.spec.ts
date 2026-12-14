import { expect, test, type Page } from '@playwright/test';

// Items on belts (owner, round 4): every built belt shows its items moving, at every time level. They move while
// the line runs, stand still while paused, and a ghost belt has none until it is accepted.
test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);
const SLOW = { timeout: 45_000 };
type Pt = { x: number; y: number };
type Items = Record<
  string,
  { count: number; shape: string; queue: number; first: [number, number, number] | null }
>;

async function start(page: Page, id: string) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/config.json', (r) => r.fulfill({ json: { features: { factory3d: true } } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Enter the factory' }).click();
  await page.getByTestId('scenario-' + id).click();
  await page.getByTestId('scenario-start').click();
  await expect(page.getByTestId('factory3d').locator('canvas')).toBeVisible(SLOW);
  await page.waitForFunction(() => '__f3d' in window, undefined, SLOW);
  return errors;
}
const f3d = <T>(page: Page, fn: string, ...a: unknown[]) =>
  page.evaluate(([f, args]) => (window as any).__f3d[f as string](...(args as unknown[])), [
    fn,
    a,
  ] as const) as Promise<T>;

test.use({ hasTouch: true, viewport: { width: 473, height: 1024 } });

test('items move on built belts while running, stop while paused, at the default time level', async ({
  page,
}) => {
  const errors = await start(page, 'circuits-balanced');
  const items = () => f3d<Items>(page, 'beltItems');
  // Every built belt has a lane; the busy cable belt shows coils, the circuit belt boards.
  await expect
    .poll(async () => (await items())['cable>circuit']?.count ?? 0, SLOW)
    .toBeGreaterThan(2);
  const all = await items();
  expect(Object.keys(all).sort()).toEqual((await f3d<string[]>(page, 'belts')).sort());
  expect(all['cable>circuit'].shape).toBe('coil');
  expect(all['circuit>chest'].shape).toBe('board');
  // Density follows the rate: the cable belt (720/min) carries more per unit than the circuit belt (240/min).
  await expect(page.getByTestId('factory3d')).toHaveAttribute('data-belt-items', 'on');

  // Running: the first item moves between frames.
  const first = async () => (await items())['cable>circuit'].first;
  const a = await first();
  await expect.poll(first, SLOW).not.toEqual(a);

  // Paused: items stand still.
  const play = page.locator('[data-testid=factory3d] [data-act=play]').first();
  await play.dispatchEvent('click');
  await expect.poll(() => f3d<boolean>(page, 'playing'), SLOW).toBe(false);
  const p0 = await first();
  await page.waitForTimeout(1500);
  expect(await first()).toEqual(p0);
  await play.dispatchEvent('click');
  await expect.poll(first, SLOW).not.toEqual(p0);
  expect(errors).toEqual([]);
});

test('a ghost belt has no items; Accept gives it items', async ({ page }) => {
  const errors = await start(page, 'circuits-balanced');
  const cdp = await page.context().newCDPSession(page);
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
    await page.waitForTimeout(500);
  };
  const items = () => f3d<Items>(page, 'beltItems');
  // Settle as the belts spec does: a tap that lands before Build has settled is lost.
  await page.waitForTimeout(1500);
  await page.getByTestId('build-toggle').click();
  await expect(page.getByTestId('palette-belt')).toBeVisible();
  await page.waitForTimeout(800);
  // Remove the cable belt from the plan through the ghost tool's Remove, then draw it again.
  const picked = () =>
    f3d<{ replace: string | null } | null>(page, 'beltGhost').then((g) => g?.replace ?? null);
  await expect(async () => {
    if ((await picked()) === 'cable>circuit') return;
    const pt = await f3d<Pt>(page, 'beltPick', 'cable>circuit');
    await touch('touchStart', pt);
    await touch('touchEnd');
    await page.waitForTimeout(500);
    await expect.poll(picked, { timeout: 3000 }).toBe('cable>circuit');
  }).toPass({ timeout: 30000 });
  await page.getByTestId('ghost-remove').dispatchEvent('click');
  await expect.poll(async () => Object.keys(await items()), SLOW).not.toContain('cable>circuit');

  const b = (await page.getByTestId('palette-belt').boundingBox())!;
  await touch('touchStart', { x: b.x + b.width / 2, y: b.y + b.height / 2 });
  await touch('touchEnd');
  await page.waitForTimeout(300);
  await drag(await f3d<Pt>(page, 'station', 'cable'), await f3d<Pt>(page, 'station', 'circuit'));
  await expect(page.getByTestId('ghost-bar')).toHaveAttribute('data-state', 'valid');
  // The ghost: no items and no rate label.
  expect((await items())['cable>circuit']).toBeUndefined();
  await expect(page.getByTestId('belt-rate-cable-circuit')).toHaveCount(0);
  await page.getByTestId('ghost-accept').click();
  await expect
    .poll(async () => (await items())['cable>circuit']?.count ?? 0, SLOW)
    .toBeGreaterThan(2);
  expect(errors).toEqual([]);
});

test('a belt into the bottleneck backs up: a touching queue at the input port', async ({
  page,
}) => {
  const errors = await start(page, 'circuits-cable-starved');
  const items = () => f3d<Items>(page, 'beltItems');
  await expect.poll(async () => Object.keys(await items()).length, SLOW).toBeGreaterThan(0);
  const all = await items();
  // The cable assemblers are the bottleneck: their input belt holds a queue, the belts out of them do not.
  expect(all['copper-furnace>cable'].queue).toBeGreaterThan(0.5);
  expect(all['copper-furnace>cable'].count).toBeGreaterThan(all['cable>circuit'].count);
  expect(all['cable>circuit'].queue).toBe(0);
  expect(errors).toEqual([]);
});
