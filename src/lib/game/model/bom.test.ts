import { describe, expect, it } from 'vitest';
import { bomCycles, explode, leaves, whereUsed, type BomEntry } from './bom';
import { DEFAULT_MODEL, DEFAULT_SOURCES } from './default';
import { load } from './load';

const BOM: BomEntry[] = [
  {
    product: 'frame',
    parts: [
      { item: 'plate', qty: 2 },
      { item: 'bolt', qty: 4 },
    ],
  },
  { product: 'plate', makes: 2, parts: [{ item: 'ingot', qty: 1 }] },
  { product: 'ingot', parts: [{ item: 'ore', qty: 2, scrap: 0.2 }] },
];

describe('Component Tree', () => {
  it('explodes multi-level with makes and scrap; opaque and Void items stay leaves', () => {
    const t = explode(BOM, 'frame', 10, { opaque: (id) => id === 'bolt' });
    const l = leaves(t);
    expect(l.get('bolt')).toBe(40);
    expect(l.get('ore')).toBeCloseTo(25); // 20 plate = 10 runs -> 10 ingot -> 20 ore / 0.8
    expect(t.children.find((c) => c.item === 'bolt')!.leaf).toBe('opaque');
    expect(explode(BOM, 'ingot', 1, { fromVoid: (id) => id === 'ore' }).children[0].leaf).toBe(
      'void',
    );
  });
  it('where-used goes bottom-up', () => {
    const w = whereUsed(BOM, 'ingot');
    expect(w.children.map((c) => c.item)).toEqual(['plate']);
    expect(w.children[0].qty).toBe(2);
    expect(w.children[0].children[0].item).toBe('frame');
  });
  it('detects cycles once and the validator rejects them', () => {
    const cyc: BomEntry[] = [...BOM, { product: 'ore', parts: [{ item: 'frame', qty: 1 }] }];
    expect(bomCycles(cyc)).toHaveLength(1);
    expect(explode(cyc, 'frame').children[0].children[0].children[0].children[0].leaf).toBe(
      'cycle',
    );
    const r = load(
      DEFAULT_SOURCES.map((s) =>
        s.name === 'parts.yaml'
          ? { ...s, text: s.text + '  - { product: ore, parts: [ { item: frame, qty: 1 } ] }\n' }
          : s,
      ),
    );
    expect(r.issues.map((i) => i.msg).join()).toMatch(/BOM cycle/);
  });
  it('the bundled model has a Component Tree with an opaque, Void-sourced part', () => {
    expect(DEFAULT_MODEL.bom.length).toBeGreaterThan(0);
    expect(DEFAULT_MODEL.cargo.find((c) => c.id === 'rivet')?.opaque).toBe(true);
    expect(DEFAULT_MODEL.void.some((v) => v.items.includes('rivet'))).toBe(true);
  });
});
