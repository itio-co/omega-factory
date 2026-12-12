import { describe, expect, it } from 'vitest';
import { DEFAULT_MODEL as m } from '../../game/model/default';
import { groupingTree } from './scene/groupings';
import type { TreeNode } from './scene/hierarchy';
import { parseNav } from './nav';

const leaves = (n: TreeNode): TreeNode[] => (n.children.length ? n.children.flatMap(leaves) : [n]);
const find = (n: TreeNode, p: (x: TreeNode) => boolean): TreeNode | undefined =>
  p(n) ? n : n.children.map((c) => find(c, p)).find(Boolean);

describe('Tree View groupings', () => {
  it.each(['stage', 'role', 'mode'] as const)('%s lists every category object once', (g) => {
    const l = leaves(groupingTree(g, null, m));
    expect(l).toHaveLength(m.C.objects.size);
    expect(new Set(l.map((x) => x.id)).size).toBe(l.length);
  });
  it('group names come from the packs', () => {
    const raw = m.kinds.get('raw')!.name;
    expect(groupingTree('stage', null, m).children.map((c) => c.name)).toContain(raw);
  });
  it('inner / outer is relative to the chosen System, Void endpoints marked', () => {
    const t = groupingTree('origin', m.systems[0].id, m);
    const inner = t.children.find((c) => c.id === 'grp:inner')!;
    const outer = t.children.find((c) => c.id === 'grp:outer')!;
    expect(inner.children.length).toBeGreaterThan(0);
    expect(inner.children.length + outer.children.length).toBe(m.C.objects.size);
    expect(outer.children.some((c) => c.tone === 'void')).toBe(true);
  });
  it('Component Tree shows opaque parts as leaves and where-used upward', () => {
    const made = groupingTree('bom', null, m);
    const rivet = find(made, (n) => n.type === 'rivet')!;
    expect(rivet.tone).toBe('opaque');
    expect(rivet.name).toMatch(/×4/);
    const used = groupingTree('used', null, m);
    const ingot = used.children.find((n) => n.type === 'ingot')!;
    expect(find(ingot, (n) => n.type === 'frame')).toBeTruthy();
  });
});

describe('in-app navigation', () => {
  it('turns scene page links into view changes', () => {
    const b = parseNav('./index.html?from=place&site=f1&focus=cmp:sm')!;
    expect(b.mode).toBe('floor');
    expect(parseNav('./place.html?site=f1')!.mode).toBe('place');
    expect(b.params.get('focus')).toBe('cmp:sm');
    expect(parseNav('./world.html')!.mode).toBe('world');
    expect(parseNav('https://x.dev/a/world.html?focus=site:f1')!.params.get('focus')).toBe(
      'site:f1',
    );
    expect(parseNav('./other.html')).toBeNull();
  });
});
