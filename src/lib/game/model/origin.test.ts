import { describe, expect, it } from 'vitest';
import type { Cat, Mor, Obj } from './category';
import { DEFAULT_MODEL } from './default';
import { classify, importShare, sides, traceBack } from './origin';

const obj = (id: string, path: string[], type?: string): Obj => ({
  id,
  kind: type === 'void' ? 'external' : 'site',
  name: id,
  path: [...path, id],
  type,
});
const mor = (
  id: string,
  from: string,
  to: string,
  cargo: string,
  rate: number,
  extra: Partial<Mor> = {},
): Mor => ({
  id,
  from,
  to,
  kind: 'raw',
  root: 'matter',
  cargo,
  rate,
  layer: 'flow',
  ...extra,
});
// Thailand holds a supplier and factory A; Australia holds a mine; the Void sells bolts.
const TH = ['world', 'cont:Asia', 'country:THA'];
const C: Cat = {
  objects: new Map(
    [
      obj('site:th-supplier', TH),
      obj('site:fa', TH),
      obj('site:au-mine', ['world', 'cont:Oceania', 'country:AUS']),
      obj('void:shop', [], 'void'),
    ].map((o) => [o.id, o]),
  ),
  mors: [
    mor('m1', 'site:th-supplier', 'site:fa', 'ingot', 3),
    mor('m2', 'site:au-mine', 'site:th-supplier', 'ore', 6),
    mor('m3', 'void:shop', 'site:fa', 'bolt', 1),
  ],
};
const thailand = { boundary: ['country:THA'] };
const factoryA = { boundary: ['site:fa'] };

describe('inner vs outer, relative to the System', () => {
  it('the same flow is inner to Thailand but outer-origin to the receiving factory', () => {
    const m1 = C.mors[0];
    expect(sides(C, m1, thailand)).toEqual({ origin: 'inner', destination: 'inner' });
    expect(sides(C, m1, factoryA)).toEqual({ origin: 'outer', destination: 'inner' });
    expect(classify(C, m1, thailand)).toBe('internal');
    expect(classify(C, m1, factoryA)).toBe('imported');
    expect(classify(C, C.mors[1], factoryA)).toBe('external');
    expect(classify(C, C.mors[1], thailand)).toBe('imported');
  });
  it('the Void is always outer', () => {
    expect(sides(C, C.mors[2], thailand).origin).toBe('outer');
    expect(sides(C, C.mors[2], { boundary: ['world'] }).origin).toBe('outer');
  });
  it('an explicit override wins', () => {
    const m = { ...C.mors[0], origin: 'inner' as const };
    expect(sides(C, m, factoryA).origin).toBe('inner');
  });
  it('computes import dependency and local content per System', () => {
    const th = importShare(C, thailand);
    // into Thailand's consumers: ingot 3 (inner), ore 6 (outer), bolt 1 (outer) -> 7 / 10 imported
    expect(th.importShare).toBeCloseTo(0.7);
    expect(th.byItem.get('ingot')!.localContent).toBe(1);
    const fa = importShare(C, factoryA);
    expect(fa.importShare).toBe(1);
    expect(fa.localContent).toBe(0);
  });
  it('traces lot provenance back to its sources, hop by hop', () => {
    const paths = traceBack(C, 'site:fa', thailand);
    expect(paths.map((p) => p.map((h) => h.from))).toEqual([
      ['site:au-mine', 'site:th-supplier'],
      ['void:shop'],
    ]);
    expect(paths[0].map((h) => h.origin)).toEqual(['outer', 'inner']);
  });
  it('works on the bundled model: factory flows are inner to the factory System, the supplier is outer', () => {
    const C2 = DEFAULT_MODEL.C;
    const fac = DEFAULT_MODEL.systems.find((s) => s.id === 'factory-a')!;
    const kinds = C2.mors
      .filter((m) => m.layer === 'flow' && m.root === 'matter')
      .map((m) => classify(C2, m, fac));
    expect(kinds).toContain('internal');
    expect(kinds).toContain('imported');
  });
});
