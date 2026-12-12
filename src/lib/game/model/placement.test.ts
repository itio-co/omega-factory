import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCES } from './default';
import { buildFlame } from './flame';
import { goalProgress } from './goals';
import { layoutIssues } from './layoutRules';
import { load } from './load';
import { applyOverrides } from './scope';
import { steadyState } from './line';
import { canPlace, editOverrides, layoutWith, moveStation, nearestFree } from './placement';
import { stripCount, withCount } from './names';
import pack from '../packs/electronic-circuits.yaml?raw';

const m = load([...DEFAULT_SOURCES, { name: 'electronic-circuits.yaml', text: pack }]).model!;
const sc = (id: string) => m.scenarios.find((s) => s.id === id)!;
const starved = sc('circuits-cable-starved');
const errors = (L: typeof m.layout) => layoutIssues(L).filter((i) => i.level === 'error');

describe('labels come from the count', () => {
  it('strips a stale number and adds the real count', () => {
    expect(stripCount('Cable assemblers (3)')).toBe('Cable assemblers');
    expect(withCount('Cable assemblers (3)', 2)).toBe('Cable assemblers (2)');
    expect(withCount('Power unit')).toBe('Power unit');
  });
  it('the cable-starved Scenario labels 2, the base model 3, with one label per station', () => {
    expect(m.layout.machines.find((x) => x.id === 'cable')!.name).toBe('Cable assemblers (3)');
    const L = layoutWith(m, starved);
    expect(L.machines.find((x) => x.id === 'cable')!.name).toBe('Cable assemblers (2)');
    expect(L.machines.find((x) => x.id === 'cable')!.rate).toBe('8/s');
    const names = L.machines.map((x) => x.name);
    expect(new Set(names).size).toBe(names.length);
    expect(applyOverrides(m, starved).factory.components.find((c) => c.id === 'cable')!.name).toBe(
      'Cable assemblers (2)',
    );
  });
});

describe('counts: add and remove machines in a group', () => {
  const play = (n: number) => ({
    ...starved,
    overrides: [...starved.overrides!, ...editOverrides({ counts: { cable: n }, moves: {} })],
  });
  it('adding one cable assembler lifts 160/min to 240/min and completes the quest', () => {
    expect(steadyState(m, starved).outputPerMinute).toBeCloseTo(160, 6);
    expect(steadyState(m, play(3)).outputPerMinute).toBeCloseTo(240, 6);
    const q = starved.quests![0];
    expect(goalProgress(q, { model: m, scenario: starved }).complete).toBe(false);
    expect(
      goalProgress(q, {
        model: m,
        scenario: starved,
        overrides: editOverrides({ counts: { cable: 3 }, moves: {} }),
      }).complete,
    ).toBe(true);
  });
  it('removing one lowers it again, and the Flame follows the count', () => {
    expect(steadyState(m, play(1)).outputPerMinute).toBeCloseTo(80, 6);
    const flame = (n: number) => buildFlame(applyOverrides(m, play(n)), 'utilization');
    expect(JSON.stringify(flame(3))).toContain('Cable assemblers (3)');
  });
});

describe('moving a station', () => {
  const L = m.layout;
  it('refuses overlaps, the walls and cells off the floor planes', () => {
    expect(canPlace(L, 'cable', [3, -1])).toMatch(/Occupied by/);
    expect(canPlace(L, 'cable', [-12, 0])).toBe('Outside the floor planes');
    expect(canPlace(L, 'cable', [-1.5, 0] as [number, number])).toBe('Off the grid');
    expect(canPlace(L, 'in', [-5, 0])).toBe('Ports stay in the wall');
    expect(canPlace(L, 'cable', [-1, -1])).toBeNull();
    const r = moveStation(L, 'cable', [3, -1]);
    expect(r.ok).toBe(false);
  });
  it('moves onto a free cell and the belts follow without breaking a rule', () => {
    const r = moveStation(L, 'cable', [-1, 3]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const c = r.layout.machines.find((x) => x.id === 'cable')!;
    expect(c.cell).toEqual([-1, 3]);
    expect(errors(r.layout)).toEqual([]);
    const belt = r.layout.routes.find((b) => b.from === 'copper-furnace' && b.to === 'cable')!;
    const last = belt.pts[belt.pts.length - 1];
    expect(last[0] >= -1 && last[0] <= 1 && last[1] >= 3 && last[1] <= 5).toBe(true);
    // the count and the throughput do not depend on where a station stands
    expect(steadyState(m, sc('circuits-balanced')).outputPerMinute).toBeCloseTo(240, 6);
  });
  it('moves stay inside their plane and keep belts off other stations', () => {
    for (const to of [
      [5, -6],
      [-1, -6],
      [-1, 4],
      [2, 5],
    ] as [number, number][]) {
      const r = moveStation(L, 'cable', to);
      if (r.ok) expect(errors(r.layout)).toEqual([]);
    }
    expect(nearestFree(L, 'cable', [3, -1])).not.toBeNull();
  });
  it('layoutWith applies the saved moves on top of the counts', () => {
    const lay = layoutWith(m, starved, { cable: [-1, 3] });
    expect(lay.machines.find((x) => x.id === 'cable')!.cell).toEqual([-1, 3]);
    expect(lay.machines.find((x) => x.id === 'cable')!.name).toBe('Cable assemblers (2)');
    expect(errors(lay)).toEqual([]);
  });
});
