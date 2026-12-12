import { describe, expect, it } from 'vitest';
import { demoTree, demoTreeInput } from '../../demo/treeData';
import {
  filterIds,
  findNode,
  firstExisting,
  pathTo,
  walk,
  type TreeNode,
} from '../../demo/hierarchy';
import { MACHINES } from '../../demo/layout';
import { EDGE_ROUTES, hubById } from '../../demo/routes';

const tree = demoTree();
const all: TreeNode[] = [];
walk(tree, (n) => all.push(n));

describe('hierarchy builder', () => {
  it('nests World > Continent > Country > Region > City > Site > Factory > Section > Component', () => {
    expect(pathTo(tree, 'cmp:sm')).toEqual([
      'world',
      'cont:Asia',
      'country:THA',
      'region:THA:Central',
      'city:Bangkok',
      'site:f1',
      'fac:f1',
      'sec:smelting',
      'cmp:sm',
    ]);
    expect(findNode(tree, 'cmp:in')!.type).toBe('port');
    expect(findNode(tree, 'cmp:in')!.name).toBe('Unload Port');
    expect(findNode(tree, 'cmp:out')!.name).toBe('Load Port');
  });
  it('has unique ids', () => {
    const ids = all.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('lists every component exactly once, and every site exactly once', () => {
    for (const m of MACHINES) expect(all.filter((n) => n.id === 'cmp:' + m.id)).toHaveLength(1);
    for (const s of demoTreeInput().sites)
      expect(all.filter((n) => n.id === 'site:' + s.id)).toHaveLength(1);
  });
  it('counts leaves: sites in geography, components in factories', () => {
    expect(tree.count).toBe(demoTreeInput().sites.length);
    expect(findNode(tree, 'cont:Asia')!.count).toBe(2);
    expect(findNode(tree, 'cont:Europe')!.count).toBe(2);
    expect(findNode(tree, 'fac:f1')!.count).toBe(MACHINES.length);
    expect(findNode(tree, 'sec:smelting')!.count).toBe(
      MACHINES.filter((m) => m.section === 'smelting').length,
    );
    // a factory without a board shows its Things count
    expect(findNode(tree, 'fac:f2')!.count).toBe(4);
  });
  it('puts the Unload Port before the sections and the Load Port after them', () => {
    const kids = findNode(tree, 'fac:f1')!.children.map((c) => c.id);
    expect(kids[0]).toBe('cmp:in');
    expect(kids[kids.length - 1]).toBe('cmp:out');
  });
  it('groups routes by mode, route, leg and hub', () => {
    const routes = findNode(tree, 'routes')!;
    expect(routes.children.map((m) => m.id)).toEqual([
      'mode:road',
      'mode:sea',
      'mode:rail',
      'mode:air',
    ]);
    const sea = findNode(tree, 'mode:sea')!;
    expect(sea.count).toBe(sea.children.length);
    const leg = findNode(tree, 'leg:s1-f1:1')!;
    expect(leg.name).toBe('Port Hedland → Laem Chabang');
    expect(leg.children.map((h) => h.name)).toEqual(
      EDGE_ROUTES['s1-f1'].segs[1].hubs.map((h) => hubById(h).name),
    );
    // a multimodal route appears under each mode it uses
    expect(findNode(tree, 'route:s1-f1:rail')).toBeTruthy();
    expect(findNode(tree, 'route:s1-f1:sea')).toBeTruthy();
    expect(findNode(tree, 'route:s1-f1:road')).toBeTruthy();
  });
  it('finds the deepest existing candidate and filters by search', () => {
    expect(
      firstExisting(tree, ['region:THA:Bangkok Metropolis', 'city:Bangkok', 'country:THA']),
    ).toBe('city:Bangkok');
    expect(firstExisting(tree, ['nope'])).toBeNull();
    const keep = filterIds(tree, 'smelt')!;
    expect(keep.has('sec:smelting')).toBe(true);
    expect(keep.has('fac:f1')).toBe(true);
    expect(keep.has('world')).toBe(true);
    expect(keep.has('cmp:pr')).toBe(false);
    expect(filterIds(tree, '  ')).toBeNull();
  });
});
