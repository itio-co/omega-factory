import { expect, test, type Page } from '@playwright/test';

// Belts in Build (owner, 2026-12-13): drag a belt from a station output to a station input, Accept or Reject;
// tap a belt to remove it. Flow-rate labels on every built belt, never on the ghost.
test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);
const SLOW = { timeout: 45_000 };

async function start(page: Page, id: string, size: { width: number; height: number }) {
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

for (const vp of [
  { width: 360, height: 800 },
  { width: 473, height: 1024 },
])
  test.describe('belts at ' + vp.width + 'x' + vp.height, () => {
    test.use({ hasTouch: true, viewport: vp });
    test('drag a belt, Accept, rate labels; remove a belt and the output drops', async ({
      page,
    }) => {
      const errors = await start(page, 'circuits-balanced', vp);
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
      const centre = async (id: string) => {
        const b = (await page.getByTestId(id).boundingBox())!;
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      };
      // Rate labels on the belts.
      await expect(page.getByTestId('belt-rate-cable-circuit')).toHaveText('720/min');
      await expect(page.getByTestId('belt-rate-circuit-chest')).toHaveText('240/min');

      await page.getByTestId('build-toggle').click();
      await expect(page.getByTestId('palette-belt')).toBeVisible();

      // Remove the cable belt: tap it, Remove. The circuit assemblers starve, output 0.
      await page.waitForTimeout(800);
      // Under load a tap can land before Build has settled; tap again until the belt is selected.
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
      expect(await f3d<{ replace: string | null } | null>('beltGhost')).toMatchObject({
        replace: 'cable>circuit',
      });
      await page.getByTestId('ghost-remove').dispatchEvent('click');
      await expect.poll(() => f3d<string[]>('belts')).not.toContain('cable>circuit');
      await expect(page.getByTestId('belt-rate-circuit-chest')).toHaveText('0/min');

      // Draw it again: the Belt icon, drag from the cable assemblers to the circuit assemblers, Accept.
      const icon = await centre('palette-belt');
      await touch('touchStart', icon);
      await touch('touchEnd');
      await page.waitForTimeout(300);
      await drag(await f3d<Pt>('station', 'cable'), await f3d<Pt>('station', 'circuit'));
      const bg = await f3d<{ from: string; to: string; why: string | null } | null>('beltGhost');
      expect(bg).toMatchObject({ from: 'cable', to: 'circuit', why: null });
      await expect(page.getByTestId('ghost-bar')).toHaveAttribute('data-state', 'valid');
      await expect(page.getByTestId('ghost-why')).toBeEmpty();
      await expect(bar).not.toContainText('Expected');
      await expect(page.getByTestId('belt-rate-cable-circuit')).toHaveCount(0);
      await page.getByTestId('ghost-accept').click();
      await expect.poll(() => f3d<string[]>('belts')).toContain('cable>circuit');
      await expect(page.getByTestId('belt-rate-cable-circuit')).toHaveText('720/min');
      await expect(page.getByTestId('belt-rate-circuit-chest')).toHaveText('240/min');

      // An invalid belt: iron drills make iron ore, the chest takes circuits. Red, Accept off.
      await touch('touchStart', await centre('palette-belt'));
      await touch('touchEnd');
      await page.waitForTimeout(300);
      await drag(await f3d<Pt>('station', 'iron-drill'), await f3d<Pt>('station', 'chest'));
      await expect(page.getByTestId('ghost-bar')).toHaveAttribute('data-state', 'invalid');
      await expect(page.getByTestId('ghost-accept')).toBeDisabled();
      await page.getByTestId('ghost-reject').click();
      expect(await f3d<unknown>('beltGhost')).toBeNull();
      expect(errors).toEqual([]);
    });
  });
