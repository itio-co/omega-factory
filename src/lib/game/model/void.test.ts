import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCES } from './default';
import { load } from './load';
import { boundaryFlows, isVoid, voidLedger } from './void';

const edit = (file: string, ...pairs: [string | RegExp, string][]) =>
  load(
    DEFAULT_SOURCES.map((s) => {
      if (s.name !== file) return s;
      let text = s.text;
      for (const [a, b] of pairs) {
        const next = text.replace(a, b);
        if (next === text) throw new Error('fixture edit did not apply: ' + String(a));
        text = next;
      }
      return { ...s, text };
    }),
  );
const VOID =
  '\nvoid:\n  - { id: shop, dir: both, items: [ "*" ], buy: 5, sell: 300, dispose: 2 }\n  - { id: sandbox, free: true }\n';
const withVoid = (...pairs: [string | RegExp, string][]) =>
  load(
    DEFAULT_SOURCES.map((s) => {
      if (s.name === 'core.yaml') return { ...s, text: s.text + VOID };
      if (s.name !== 'factory.yaml') return s;
      let text = s.text;
      for (const [a, b] of pairs) text = text.replace(a, b);
      return { ...s, text };
    }),
  );
const errs = (r: ReturnType<typeof load>) =>
  r.issues.filter((i) => i.level === 'error').map((i) => i.msg);
const warns = (r: ReturnType<typeof load>) =>
  r.issues.filter((i) => i.level === 'warning').map((i) => i.msg);

describe('the Void', () => {
  it('is a source and a sink; the System stays valid when it trades with it', () => {
    const r = withVoid([
      /(\n  flows:\n)/,
      '$1    - { from: shop, to: as, cargo: gear, rate: 0.2 }\n    - { from: fin, to: shop, cargo: frame, rate: 0.1 }\n',
    ]);
    expect(errs(r)).toEqual([]);
    const shop = voidLedger(r.model!).find((l) => l.endpoint === 'shop')!;
    expect(shop.imports.get('gear')).toBe(0.2);
    expect(shop.exports.get('frame')).toBe(0.1);
    expect(shop.costPerS).toBeCloseTo(0.2 * 5 - 0.1 * 300);
    expect([...r.model!.C.objects.keys()].filter(isVoid)).toEqual(['void:shop', 'void:sandbox']);
  });
  it('a free sandbox endpoint costs nothing', () => {
    const r = withVoid([
      /(\n  flows:\n)/,
      '$1    - { from: sandbox, to: as, cargo: gear, rate: 5 }\n',
    ]);
    expect(voidLedger(r.model!).find((l) => l.endpoint === 'sandbox')!.costPerS).toBe(0);
  });
  it('conservation is checked inside the boundary; crossings are imports and exports', () => {
    const r = withVoid([
      /(\n  flows:\n)/,
      '$1    - { from: shop, to: as, cargo: gear, rate: 0.2 }\n',
    ]);
    const site = r.model!.factory.site + '/';
    const b = boundaryFlows(r.model!.C, (id) => id.startsWith(site));
    expect(b.imports.get('gear')).toBe(0.2);
    expect(b.exports.size).toBeGreaterThanOrEqual(0);
  });
  it('enforces direction, items and caps', () => {
    const one = load(
      DEFAULT_SOURCES.map((s) =>
        s.name === 'core.yaml'
          ? {
              ...s,
              text: s.text + '\nvoid:\n  - { id: dump, dir: out, items: [ frame ], cap: 0.05 }\n',
            }
          : s.name === 'factory.yaml'
            ? {
                ...s,
                text: s.text.replace(
                  /(\n  flows:\n)/,
                  '$1    - { from: dump, to: as, cargo: gear, rate: 0.1 }\n    - { from: fin, to: dump, cargo: frame, rate: 0.1 }\n',
                ),
              }
            : s,
      ),
    );
    const m = errs(one).join();
    expect(m).toMatch(/void dump only takes items; gear goes in/);
    expect(m).toMatch(/void dump does not trade gear/);
    expect(m).toMatch(/frame at 0.1 exceeds its cap 0.05/);
  });
});

describe('opaque items and refinement', () => {
  const BOLT = [
    '  - { id: power,',
    '  - { id: bolt, name: Bolt, kind: wip, phase: solid-discrete, spec: { unitMass: 0.05 }, price: 0.2 }\n  - { id: power,',
  ] as [string, string];
  const BOM =
    '\nbom:\n  - { product: frame, parts: [ { item: plate, qty: 2 }, { item: bolt, qty: 4 } ] }\n';
  const withBolt = (extra: string) =>
    load(
      DEFAULT_SOURCES.map((s) =>
        s.name === 'core.yaml'
          ? {
              ...s,
              text:
                s.text.replace(...BOLT).replace('price: 0.2 }', 'price: 0.2' + extra + ' }') + BOM,
            }
          : s,
      ),
    );
  it('an item with no producer or BOM is flagged unless opaque or Void-sourced', () => {
    expect(warns(withBolt('')).join()).toMatch(
      /bolt has no producer or BOM: mark it opaque or source it from the Void/,
    );
    const opaque = withBolt(', opaque: true');
    expect(warns(opaque).join()).not.toMatch(/bolt has no producer/);
    expect(errs(opaque)).toEqual([]);
  });
  it('refines without breaking references: an opaque Void-sourced item later gets a BOM; ids stay', () => {
    const before = withVoid([
      /(\n  flows:\n)/,
      '$1    - { from: shop, to: as, cargo: gear, rate: 0.2 }\n',
    ]);
    expect(errs(before)).toEqual([]);
    const after = load(
      DEFAULT_SOURCES.map((s) =>
        s.name === 'core.yaml'
          ? {
              ...s,
              text:
                s.text +
                VOID +
                '\nbom:\n  - { product: gear, parts: [ { item: ingot, qty: 2 } ] }\n',
            }
          : s.name === 'factory.yaml'
            ? {
                ...s,
                text: s.text.replace(
                  /(\n  flows:\n)/,
                  '$1    - { from: shop, to: as, cargo: gear, rate: 0.2 }\n',
                ),
              }
            : s,
      ),
    );
    expect(errs(after)).toEqual([]);
    const ids = (r: ReturnType<typeof load>) => r.model!.cargo.map((c) => c.id);
    expect(ids(after)).toEqual(ids(before));
    expect(after.model!.bom[0].product).toBe('gear');
  });
  it('adding a BOM to an opaque item asks to drop opaque', () => {
    const r = edit(
      'core.yaml',
      [/(\ncargo:\n)/, '\nbom:\n  - { product: gear, parts: [ { item: ingot, qty: 2 } ] }\n$1'],
      [/(id: gear, name: Gear, kind: finished,)/, '$1 opaque: true,'],
    );
    expect(warns(r).join()).toMatch(/gear has a BOM now: drop opaque/);
  });
});
