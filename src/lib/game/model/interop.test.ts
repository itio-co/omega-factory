import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCES } from './default';
import { load } from './load';
import v8 from '../packs/v8-line.yaml?raw';

// The ERP in world.yaml controls the starting factory's smelter; point it at this line's first station.
const V8 = DEFAULT_SOURCES.filter((s) => s.name !== 'factory.yaml')
  .map((s) =>
    s.name === 'world.yaml' ? { ...s, text: s.text.replace('f1/sm', 'f1/cellpack') } : s,
  )
  .concat({ name: 'v8-line.yaml', text: v8 });
const errs = (r: ReturnType<typeof load>) =>
  r.issues.filter((i) => i.level === 'error').map((i) => i.msg);
const edit = (a: string | RegExp, b: string) =>
  load(V8.map((s) => (s.name === 'v8-line.yaml' ? { ...s, text: s.text.replace(a, b) } : s)));

describe('interop data (export only)', () => {
  it('the V8 line example pack loads and passes the validator', () => {
    const r = load(V8);
    expect(errs(r)).toEqual([]);
    const f = r.model!.factory;
    expect(f.components.filter((c) => c.interop).length).toBe(7);
    expect(f.paths.map((p) => p.kind)).toEqual(['conveyor', 'forklift', 'pedestrian']);
    expect(f.stage?.upAxis).toBe('Y');
  });
  it('interop needs an explicit stage (up axis and units)', () => {
    expect(errs(edit(/  stage:[^\n]*\n/, '')).join()).toMatch(/needs factory.stage/);
  });
  it('uids are unique', () => {
    expect(errs(edit('V8_alternator', 'V8_cellpack')).join()).toMatch(/duplicate interop uid/);
  });
  it('logic must use real cargo, components, a time and declared states', () => {
    expect(errs(edit('inputs: [ frame ]', 'inputs: [ nope ]')).join()).toMatch(
      /unknown cargo nope/,
    );
    expect(errs(edit('morphism: oilfill', 'morphism: ghost')).join()).toMatch(/not a component/);
    expect(errs(edit('cycleTime: 9 s', 'cycleTime: 9 kg')).join()).toMatch(
      /cycleTime must be a time/,
    );
    expect(errs(edit('to: fault, on: fault', 'to: broken, on: fault')).join()).toMatch(
      /not declared/,
    );
  });
  it('rejects unknown fields and paths outside the interior', () => {
    expect(errs(edit('collision: box', 'collision: cube')).length).toBeGreaterThan(0);
    expect(errs(edit('[ 15, -4 ]', '[ 99, -4 ]')).join()).toMatch(/leaves the factory interior/);
  });
  it('element tasks feed the Yamazumi chart: times are validated and an over-takt station is flagged', () => {
    const ok = load(V8);
    expect(ok.model!.factory.components.filter((c) => c.tasks?.length)).toHaveLength(7);
    // Front drive is the bottleneck of the example line, as in the screenshot that inspired it.
    expect(ok.issues.filter((i) => /over the takt/.test(i.msg)).map((i) => i.msg)).toEqual([
      'frontdrive: element tasks take 18 s, over the takt time (bottleneck)',
    ]);
    expect(
      edit('time: 6 s, ergo: high', 'time: 9 s, ergo: high')
        .issues.map((i) => i.msg)
        .join(),
    ).toMatch(/frontdrive: element tasks take 21 s, over the takt/);
    expect(
      errs(
        edit('id: fetch, kind: auxiliary, time: 2 s', 'id: fetch, kind: auxiliary, time: 2 kg'),
      ).join(),
    ).toMatch(/task fetch time must be a time/);
    expect(errs(edit('takt: 14 s', 'takt: 14 kg')).join()).toMatch(/takt must be a time/);
  });
  it('asset URIs are marked placeholders (not verified paths)', () => {
    expect(v8).not.toMatch(/omniverse:\/\/(?!PLACEHOLDER)/);
  });
  it('no engine or UI code hardcodes the V8 line (content stays in YAML)', () => {
    const SRC = import.meta.glob(
      [
        './*.ts',
        '!./*.test.ts',
        '../../components/factory3d/**/*.ts',
        '!../../components/factory3d/**/*.test.ts',
      ],
      { query: '?raw', import: 'default', eager: true },
    ) as Record<string, string>;
    const ids = load(V8)
      .model!.factory.components.map((c) => c.id)
      .filter((i) => i.length > 3 && i !== 'out');
    const hits = Object.entries(SRC).flatMap(([f, s]) =>
      ids.filter((i) => s.includes("'" + i + "'")).map((i) => f + ': ' + i),
    );
    expect(hits).toEqual([]);
  });
});
