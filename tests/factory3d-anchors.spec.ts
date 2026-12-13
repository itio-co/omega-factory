import { expect, test, type Page } from '@playwright/test';

// Ports and belt anchors (owner, round 3): belts start at an output port and end at an input port; while
// drawing, releasing on the floor drops an anchor; on a built belt anchors are dragged to move and tapped to
// remove; they are saved with the belt and come back after a reload.
test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);
const SLOW = { timeout: 45_000 };
type Pt = { x: number; y: number };
type Belt = { fromPort: string; toPort: string; anchors: [number, number][]; pts: number[][] };

async function start(page: Page) {
  await page.route('**/config.json', (r) => r.fulfill({ json: { features: { factory3d: true } } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Enter the factory' }).click();
  await page.getByTestId('scenario-circuits-balanced').click();
  await page.getByTestId('scenario-start').click();
  await expect(page.getByTestId('factory3d').locator('canvas')).toBeVisible(SLOW);
  await page.waitForFunction(() => '__f3d' in window, undefined, SLOW);
  await page.waitForTimeout(1500);
}

test.use({ hasTouch: true, viewport: { width: 473, height: 1024 } });
test('ports on stations; a belt with two anchors: draw, move, remove, save and reload', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page);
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
  const tap = async (a: Pt) => {
    await touch('touchStart', a);
    await touch('touchEnd');
    await page.waitForTimeout(500);
  };
  const f3d = <T>(fn: string, ...a: unknown[]) =>
    page.evaluate(([f, args]) => (window as any).__f3d[f as string](...(args as unknown[])), [
      fn,
      a,
    ] as const) as Promise<T>;
  const at = (x: number, z: number) => f3d<Pt>('at', x, z);

  // Every station shows its ports: the circuit assemblers take three inputs and give one output.
  const ports = await f3d<{ id: string; dir: string }[]>('ports', 'circuit');
  expect(ports.filter((p) => p.dir === 'in').length).toBe(3);
  expect(ports.filter((p) => p.dir === 'out').length).toBe(1);
  // The model belts sit on ports.
  expect(await f3d<Belt>('belt', 'cable>circuit')).toMatchObject({
    fromPort: 'out',
    toPort: 'in-a',
  });

  // Remove the cable belt, then draw it again through two anchors.
  await page.getByTestId('build-toggle').click();
  await expect(page.getByTestId('palette-belt')).toBeVisible();
  await page.waitForTimeout(800);
  const bar = page.getByTestId('ghost-bar');
  // The ghost state, not the bar (drawn a frame later): a second tap on a selected belt edits it.
  const picked = () =>
    f3d<{ replace: string | null } | null>('beltGhost').then((g) => g?.replace ?? null);
  await expect(async () => {
    if ((await picked()) === 'cable>circuit') return;
    await tap(await f3d<Pt>('beltPick', 'cable>circuit'));
    await expect.poll(picked, { timeout: 3000 }).toBe('cable>circuit');
  }).toPass({ timeout: 30000 });
  await expect(bar).toBeVisible();
  await page.getByTestId('ghost-remove').dispatchEvent('click');
  await expect.poll(() => f3d<string[]>('belts')).not.toContain('cable>circuit');

  const icon = (await page.getByTestId('palette-belt').boundingBox())!;
  await tap({ x: icon.x + icon.width / 2, y: icon.y + icon.height / 2 });
  // From the cable assemblers to the floor: released there, an anchor drops.
  await drag(await f3d<Pt>('station', 'cable'), await at(2, 3));
  await expect
    .poll(() => f3d<{ anchors: number[][] }>('beltGhost').then((g) => g.anchors))
    .toEqual([[2, 3]]);
  // On from the anchor to a second floor point, then onto the circuit assemblers.
  await drag(await at(1.5, 2), await at(0, -4));
  await drag(await at(0.5, -3.5), await f3d<Pt>('station', 'circuit'));
  const g = await f3d<{ to: string; anchors: number[][]; why: string | null; toPort: string }>(
    'beltGhost',
  );
  expect(g).toMatchObject({
    to: 'circuit',
    why: null,
    anchors: [
      [2, 3],
      [0, -4],
    ],
  });
  // Snapped to a free input near the finger (in-b carries the iron plates).
  expect(['in-a', 'in-c']).toContain(g.toPort);
  // The ghost never shows a rate.
  await expect(page.getByTestId('belt-rate-cable-circuit')).toHaveCount(0);
  await page.getByTestId('ghost-accept').click();
  await expect.poll(() => f3d<string[]>('belts')).toContain('cable>circuit');
  const built = await f3d<Belt>('belt', 'cable>circuit');
  expect(built).toMatchObject({
    fromPort: 'out',
    toPort: g.toPort,
    anchors: [
      [2, 3],
      [0, -4],
    ],
  });
  await expect(page.getByTestId('belt-rate-cable-circuit')).toHaveText('720/min');

  // Edit it: drag the first anchor one cell south, tap the second to remove it, Accept.
  // The ghost state, not the bar (drawn a frame later): a second tap on a selected belt edits it.
  await expect(async () => {
    if ((await picked()) === 'cable>circuit') return;
    await tap(await f3d<Pt>('beltPick', 'cable>circuit'));
    await expect.poll(picked, { timeout: 3000 }).toBe('cable>circuit');
  }).toPass({ timeout: 30000 });
  await expect(bar).toBeVisible();
  await drag(await at(2, 3), await at(2, 4));
  await tap(await at(0, -4));
  await expect
    .poll(() => f3d<{ anchors: number[][] }>('beltGhost').then((x) => x.anchors))
    .toEqual([[2, 4]]);
  await page.getByTestId('ghost-accept').click();
  await expect
    .poll(() => f3d<Belt>('belt', 'cable>circuit').then((b) => b.anchors))
    .toEqual([[2, 4]]);

  // Saved with the belt: a reload brings it back on the same ports through the same anchor.
  await page.reload();
  const enter = page.getByRole('button', { name: 'Enter the factory' });
  await expect(enter.or(page.getByTestId('scenario-start'))).toBeVisible(SLOW);
  if (await enter.isVisible()) await enter.click();
  await page.getByTestId('scenario-circuits-balanced').click();
  await page.getByTestId('scenario-start').click();
  await page.waitForFunction(() => '__f3d' in window, undefined, SLOW);
  await expect
    .poll(() => f3d<Belt | null>('belt', 'cable>circuit'), SLOW)
    .toMatchObject({ fromPort: 'out', toPort: g.toPort, anchors: [[2, 4]] });
  expect(errors).toEqual([]);
});
