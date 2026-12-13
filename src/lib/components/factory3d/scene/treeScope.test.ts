import { describe, expect, it } from 'vitest';
import { DEFAULT_MODEL } from '../../../game/model/default';
import { EMPTY_SCOPE } from '../../../game/model/scope';
import type { TreeNode } from './hierarchy';
import { demoTree } from './treeData';
import { scopeTree, systemsIn } from './treeScope';

const kinds = (n: TreeNode, out = new Set<string>()) => {
  out.add(n.kind);
  n.children.forEach((c) => kinds(c, out));
  return out;
};
const m = DEFAULT_MODEL;
const floor = { kind: 'floor' as const, site: 'f1' };

describe('the Tree shows only the current view', () => {
  it('Floor Plan: only that plan (sections and stations), no World or Place rows', () => {
    const t = scopeTree(demoTree(), 'place', floor, m, EMPTY_SCOPE);
    expect(t.kind).toBe('factory');
    const k = kinds(t);
    for (const up of ['world', 'continent', 'country', 'region', 'city', 'site'])
      expect(k.has(up)).toBe(false);
    expect(k.has('component')).toBe(true);
  });
  it('Place View: starts at that Place and nothing above it', () => {
    const t = scopeTree(demoTree(), 'place', { kind: 'place', site: 'f1' }, m, EMPTY_SCOPE);
    expect(t.kind).toBe('site');
    expect(t.ref).toBe('f1');
    const k = kinds(t);
    for (const up of ['world', 'continent', 'country']) expect(k.has(up)).toBe(false);
  });
  it('World map: the world, cut off below the Places', () => {
    const t = scopeTree(demoTree(), 'place', { kind: 'world' }, m, EMPTY_SCOPE);
    const k = kinds(t);
    expect(k.has('site')).toBe(true);
    expect(k.has('component')).toBe(false);
    expect(k.has('section')).toBe(false);
  });
  it('the Scope filter is intersected with the view', () => {
    const none = { ...EMPTY_SCOPE, places: ['nowhere'] };
    expect(scopeTree(demoTree(), 'place', floor, m, none).children).toHaveLength(0);
    expect(scopeTree(demoTree(), 'place', { kind: 'world' }, m, none).children).toHaveLength(0);
    const f1 = { ...EMPTY_SCOPE, places: ['f1'] };
    expect(scopeTree(demoTree(), 'place', floor, m, f1).children.length).toBeGreaterThan(0);
  });
  it('systems offered in a view lie wholly inside it', () => {
    const world = systemsIn(m, { kind: 'world' }, EMPTY_SCOPE);
    const inFloor = systemsIn(m, floor, EMPTY_SCOPE);
    expect(inFloor.length).toBeLessThanOrEqual(world.length);
    for (const s of inFloor) expect(world.map((x) => x.id)).toContain(s.id);
    expect(systemsIn(m, floor, { ...EMPTY_SCOPE, places: ['nowhere'] })).toHaveLength(0);
  });
});
