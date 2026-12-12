import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCES } from './default';
import { buildFlame, findFlame, layoutFlame } from './flame';
import { load } from './load';
import { applyOverrides, parseScenario, scenarioToYaml, scopeBalance, scopeView } from './scope';
import v8 from '../packs/v8-line.yaml?raw';

const V8 = DEFAULT_SOURCES.filter((s) => s.name !== 'factory.yaml')
  .map((s) =>
    s.name === 'world.yaml' ? { ...s, text: s.text.replace('f1/sm', 'f1/cellpack') } : s,
  )
  .concat({ name: 'v8-line.yaml', text: v8 });
const m = load(V8).model!;
const stations = (t: ReturnType<typeof buildFlame>) =>
  layoutFlame(t).filter((r) => r.level === 'station');

describe('Scope', () => {
  it('everything outside collapses into Outer and the totals stay consistent (conservation)', () => {
    for (const scope of [
      {},
      { places: ['f1'] },
      { places: ['nowhere'] },
      { kinds: ['matter' as const] },
      { products: ['frame'] },
      { system: m.systems[0]?.id },
    ]) {
      const b = scopeBalance(scopeView(m, scope));
      expect(b.sum).toBeCloseTo(b.total, 9);
    }
    const v = scopeView(m, { places: ['f1'] });
    expect(v.inside.has('f1')).toBe(true);
    expect([...v.inbound.values(), ...v.outbound.values()].some((x) => x > 0)).toBe(true);
  });
  it('product and flow-type filters drop flows into the excluded aggregate', () => {
    const all = scopeBalance(scopeView(m, {})).total;
    const only = scopeView(m, { kinds: ['energy'] });
    expect(only.internal.every((f) => f.root === 'energy')).toBe(true);
    expect(scopeBalance(only).total).toBeCloseTo(all, 9);
  });
});

describe('Scenario', () => {
  it('is YAML: a scope plus optional overrides, view and metric, and it round-trips', () => {
    const sc = m.scenarios.find((s) => s.id === 'v8-fast-frontdrive')!;
    expect(sc.overrides).toHaveLength(1);
    expect(parseScenario(scenarioToYaml(sc))).toEqual(sc);
    expect(() => parseScenario('id: x\nscope: { places: 3 }')).toThrow();
  });
  it('overrides are a what-if: the base model is untouched', () => {
    const what = applyOverrides(
      m,
      m.scenarios.find((s) => s.id === 'v8-fast-frontdrive')!,
    );
    expect(what.factory.components.find((c) => c.id === 'frontdrive')!.leadTime).toBe('12 s');
    expect(m.factory.components.find((c) => c.id === 'frontdrive')!.leadTime).toBeUndefined();
  });
});

describe('Scenario validation', () => {
  const msgs = (f: (t: string) => string) =>
    load(V8.map((s) => (s.name === 'v8-line.yaml' ? { ...s, text: f(s.text) } : s)))
      .issues.filter((i) => i.level === 'error')
      .map((i) => i.msg);
  it('accepts the shipped scenarios', () => expect(msgs((t) => t)).toEqual([]));
  it('rejects scenarios that point at nothing', () => {
    const got = msgs((t) =>
      t
        .replace('component: frontdrive', 'component: ghost')
        .replace(
          'scope: { places: [ f1 ] }, view: flame, metric: leadTime }',
          'scope: { places: [ mars ] }, view: flame, metric: nope }',
        ),
    );
    expect(got.join('|')).toMatch(/unknown component ghost/);
    expect(got.join('|')).toMatch(/place mars is not a site/);
    expect(got.join('|')).toMatch(/unknown metric nope/);
  });
});

describe('Flame Profiling', () => {
  const time = m.metrics.find((x) => x.default)!;
  it('metrics are YAML content with a default (lead time)', () => {
    expect(time.id).toBe('leadTime');
    expect(m.metrics.map((x) => x.source).sort()).toEqual([
      'cost',
      'energy',
      'time',
      'utilization',
      'wip',
    ]);
  });
  it('the V8 line shows Front drive as the widest station bar for lead time', () => {
    const flame = buildFlame(m, time.source);
    const st = stations(flame).sort((a, b) => b.value - a.value);
    expect(st[0].name).toBe('Front drive');
    expect(st).toHaveLength(7);
    expect(flame.value).toBeCloseTo(
      st.reduce((s, r) => s + r.value, 0),
      9,
    );
  });
  it('hierarchy levels nest world, place, building, line, station, task', () => {
    const levels = new Set(layoutFlame(buildFlame(m, 'time')).map((r) => r.level));
    for (const l of ['world', 'place', 'building', 'line', 'station', 'task'])
      expect(levels.has(l as never)).toBe(true);
  });
  it('respects the Scope: out-of-scope bars collapse into Outer and the total is unchanged', () => {
    const base = buildFlame(m, 'time');
    const scoped = buildFlame(m, 'time', { places: ['nowhere'] });
    expect(scoped.value).toBeCloseTo(base.value, 9);
    expect(scoped.children.map((c) => c.level)).toEqual(['outer']);
    const bySystem = buildFlame(m, 'time', { tags: ['none'] });
    expect(bySystem.value).toBeCloseTo(base.value, 9);
  });
  it('a zoomed bar fills the width; the chart mode puts time on x', () => {
    const flame = buildFlame(m, 'time');
    const line = findFlame(flame, 'line:line')!;
    const r = layoutFlame(line);
    expect(r[0].x0).toBe(0);
    expect(r[0].x1).toBeCloseTo(1, 9);
    const chart = layoutFlame(flame, 'chart').filter((x) => x.level === 'station');
    expect(chart[1].x0).toBeCloseTo(chart[0].x1, 9);
  });
  it('energy, cost and WIP aggregate with the same generic code', () => {
    for (const s of ['energy', 'cost', 'wip'] as const)
      expect(buildFlame(m, s).value).toBeGreaterThanOrEqual(0);
    expect(buildFlame(m, 'energy').value).toBeGreaterThan(0);
    expect(buildFlame(m, 'wip').value).toBeGreaterThan(0);
  });
  it('a Scenario override changes the result (what-if)', () => {
    const what = applyOverrides(
      m,
      m.scenarios.find((s) => s.id === 'v8-fast-frontdrive')!,
    );
    expect(buildFlame(what, 'time').value).toBeLessThan(buildFlame(m, 'time').value);
    expect(
      stations(buildFlame(what, 'time')).find((r) => r.name === 'Front drive')!.value,
    ).toBeCloseTo(12, 9);
  });
});
