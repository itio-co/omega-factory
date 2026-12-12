import { describe, expect, it } from 'vitest';
import { createGame } from '../engine';
import { RECIPES } from '../catalog';
import type { Kind } from '../types';
import { ENGINE_ITEMS, gameCategory, gameIssues, gameSummary, recipeBundle } from './bridge';
import { bundleClass, infoView } from './physics';

describe('engine bridge', () => {
  it('every engine recipe conserves mass with its slag/scrap and carries all three channels', () => {
    for (const k of Object.keys(RECIPES) as Kind[]) {
      const b = recipeBundle(k)!;
      const inKg = b.in.M.reduce((s, x) => s + x.q, 0);
      const outKg = b.out.M.reduce((s, x) => s + x.q, 0);
      expect(outKg).toBeCloseTo(inKg);
      expect(b.out.M.find((x) => x.waste)?.q ?? 0).toBeGreaterThanOrEqual(0);
      expect(bundleClass(b.in)).toBe('MEI');
      expect(bundleClass(b.out)).toBe('MEI');
      expect(infoView(b.in).M).toEqual([]);
    }
  });
  it('a product never weighs more than what it is made of', () => {
    for (const r of Object.values(RECIPES))
      expect(ENGINE_ITEMS[r!.output].unitMass).toBeLessThanOrEqual(
        r!.amount * ENGINE_ITEMS[r!.input].unitMass,
      );
  });
  it('the starting factory is a category whose flows follow its connections', () => {
    const g = createGame();
    const C = gameCategory(g);
    expect(C.objects.size).toBe(g.definition.nodes.length);
    expect(C.mors.length).toBe(g.definition.connections.length);
    expect(C.mors.every((m) => m.root === 'matter')).toBe(true);
    expect(gameIssues(g).filter((i) => i.level === 'error')).toEqual([]);
    expect(gameSummary(g).planes.groups.size).toBeGreaterThan(0);
  });
  it('warns when two different resources fan into a single-input building', () => {
    const g = createGame();
    const node = (id: string, kind: Kind) => ({
      id,
      kind,
      resource: 'ore' as const,
      enabled: true,
      level: 1,
    });
    g.definition.nodes = [node('a', 'supplier'), node('b', 'smelter'), node('c', 'press')];
    g.definition.connections = [
      { id: 'x', from: 'a', to: 'c' },
      { id: 'y', from: 'b', to: 'c' },
    ];
    const fan = gameIssues(g).filter((i) => i.node === 'c');
    expect(fan[0].msg).toMatch(/takes Iron ore and Iron ingot; only an assembler mixes types/);
    expect(gameCategory(g).mors.map((m) => m.cargo)).toEqual(['ore', 'ingot']);
  });
});
