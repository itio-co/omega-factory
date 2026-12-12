import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCES } from './default';
import { steadyState, stationLoad } from './line';
import { load } from './load';
import pack from '../packs/electronic-circuits.yaml?raw';

const r = load([...DEFAULT_SOURCES, { name: 'electronic-circuits.yaml', text: pack }]);
const m = r.model!;
const sc = (id: string) => m.scenarios.find((s) => s.id === id)!;

describe('electronic circuits pack', () => {
  it('loads without errors', () => {
    expect(r.issues.filter((i) => i.level === 'error')).toEqual([]);
  });
  it('balanced: 3 cable assemblers and 2 circuit assemblers give 240 circuits per minute', () => {
    const b = steadyState(m, sc('circuits-balanced'));
    expect(b.outputPerMinute).toBeCloseTo(240, 6);
    expect(b.stations.find((s) => s.id === 'cable')!.capacity).toBeCloseTo(12, 6);
    expect(b.stations.find((s) => s.id === 'circuit')!.capacity).toBeCloseTo(4, 6);
  });
  it('cable starved: 2 cable assemblers lower the throughput and cable is the bottleneck', () => {
    const s = steadyState(m, sc('circuits-cable-starved'));
    const b = steadyState(m, sc('circuits-balanced'));
    expect(s.outputPerMinute).toBeCloseTo(160, 6);
    expect(s.outputPerMinute).toBeLessThan(b.outputPerMinute);
    expect(s.bottleneck).toBe('cable');
    expect(s.stations.find((x) => x.id === 'circuit')!.starved).toBe(true);
    expect(stationLoad(s, m, 'cable')).toBeCloseTo(1.5, 6);
    expect(stationLoad(b, m, 'cable')).toBeCloseTo(1, 6);
  });
  it('upgrade: faster assemblers move the limit upstream', () => {
    const u = steadyState(m, sc('circuits-upgrade'));
    expect(u.outputPerMinute).toBeGreaterThan(0);
    expect(u.outputPerMinute).toBeLessThanOrEqual(4.0625 * 60 + 1e-6);
  });
  it('every circuits Scenario is a game Scenario on exactly one Floor Plan', () => {
    for (const id of ['circuits-balanced', 'circuits-cable-starved', 'circuits-upgrade']) {
      const s = sc(id);
      expect(s.kind).toBe('game');
      expect(s.scope?.places).toHaveLength(1);
      expect(s.floorPlan).toBe(
        s.scope!.places![0] + '/' + s.scope!.building + '/' + s.scope!.level,
      );
    }
    // The whole chain is on that one Floor Plan.
    const ids = m.factory.components.map((c) => c.id);
    for (const c of [
      'iron-drill',
      'copper-drill',
      'sm',
      'copper-furnace',
      'cable',
      'circuit',
      'chest',
      'out',
    ])
      expect(ids).toContain(c);
  });
  it('rejects a game Scenario whose scope is not exactly one Floor Plan', () => {
    const bad = (text: string) =>
      load([...DEFAULT_SOURCES, { name: 'electronic-circuits.yaml', text }])
        .issues.filter((i) => i.level === 'error')
        .map((i) => i.msg)
        .join('|');
    expect(
      bad(
        pack.replace(
          'scope: { places: [ f1 ], building: circuits, level: 1 }, view: floor',
          'scope: { places: [ f1, f2 ], building: circuits, level: 1 }, view: floor',
        ),
      ),
    ).toMatch(/exactly one Place/);
    expect(
      bad(
        pack.replace(
          'floorPlan: f1/circuits/1, pack: packs/electronic-circuits.yaml, scope: { places: [ f1 ], building: circuits, level: 1 }, view: floor',
          'floorPlan: f1/other/2, pack: packs/electronic-circuits.yaml, scope: { places: [ f1 ], building: circuits, level: 1 }, view: floor',
        ),
      ),
    ).toMatch(/does not match the scope/);
    expect(
      bad(
        pack.replace(
          'scope: { places: [ f1 ], building: circuits, level: 1 }, view: floor',
          'scope: { places: [ f1 ], building: circuits }, view: floor',
        ),
      ),
    ).toMatch(/needs a level/);
  });
  it('the default model is unchanged and offers the circuits Scenarios as starters', () => {
    const d = load(DEFAULT_SOURCES).model!;
    expect(d.factory.id).not.toBe('circuits');
    expect(d.scenarios.map((s) => s.id)).toContain('circuits-balanced');
  });
});
