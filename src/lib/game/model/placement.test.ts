import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCES } from './default';
import { buildFlame } from './flame';
import { goalProgress } from './goals';
import { layoutIssues } from './layoutRules';
import { load } from './load';
import { applyOverrides } from './scope';
import { steadyState } from './line';
import {
  addStation,
  canPlace,
  editOverrides,
  GHOST_ID,
  layoutWith,
  moveStation,
  nearestFree,
  normEdits,
  placeStation,
  rotated,
  tryPending,
  withoutAdded,
  withPending,
  type Edits,
} from './placement';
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
    const lay = layoutWith(m, starved, { moves: { cable: [-1, 3] } });
    expect(lay.machines.find((x) => x.id === 'cable')!.cell).toEqual([-1, 3]);
    expect(lay.machines.find((x) => x.id === 'cable')!.name).toBe('Cable assemblers (2)');
    expect(errors(lay)).toEqual([]);
  });
});

describe('placing a new station (ghost, Accept, Reject)', () => {
  const L = layoutWith(m, starved);
  const base = (id: string) =>
    applyOverrides(m, starved).factory.components.find((c) => c.id === id)?.count;
  it('a free tile takes one more cable assembler, wired like its type', () => {
    const r = addStation(L, 'cable', 'cable~1', [-1, 3], 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const n = r.layout.machines.find((x) => x.id === 'cable~1')!;
    expect(n.section).toBe('assembly');
    expect(n.name).toBe('Cable assemblers (+1)');
    expect(r.layout.routes.some((b) => b.from === 'copper-furnace' && b.to === 'cable~1')).toBe(
      true,
    );
    expect(r.layout.routes.some((b) => b.from === 'cable~1' && b.to === 'circuit')).toBe(true);
    expect(errors(r.layout)).toEqual([]);
  });
  it('refuses a tile taken by another station or off the floor, and the wall ports', () => {
    expect(tryPending(L, { kind: 'new', type: 'cable', cell: [3, -1], rot: 0 })).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/Occupied by Circuit/),
    });
    expect(tryPending(L, { kind: 'new', type: 'cable', cell: [-30, 0], rot: 0 })).toMatchObject({
      ok: false,
      reason: 'Outside the floor planes',
    });
    expect(addStation(L, 'in', 'in~1', [-1, 3], 0).ok).toBe(false);
    expect(tryPending(L, { kind: 'new', type: 'cable', cell: [-1, 3], rot: 1 }).ok).toBe(true);
    expect(GHOST_ID).toBe('ghost');
  });
  it('Accept adds it to the edits: 160 -> 240 a minute and the quest completes', () => {
    const e = withPending(normEdits({}), { kind: 'new', type: 'cable', cell: [-1, 3], rot: 1 });
    expect(e.added).toEqual([{ id: 'cable~1', type: 'cable', cell: [-1, 3], rot: 1 }]);
    const ov = editOverrides(e, base);
    expect(ov).toEqual([{ component: 'cable', field: 'count', value: 3 }]);
    const play = { ...starved, overrides: [...starved.overrides!, ...ov] };
    expect(steadyState(m, play).outputPerMinute).toBeCloseTo(240, 6);
    expect(
      goalProgress(starved.quests![0], { model: m, scenario: starved, overrides: ov }).complete,
    ).toBe(true);
    const lay = layoutWith(m, play, e);
    expect(lay.machines.find((x) => x.id === 'cable')!.name).toBe('Cable assemblers (2)');
    expect(lay.machines.find((x) => x.id === 'cable~1')!.rot).toBe(1);
    expect(lay.machines.find((x) => x.id === 'cable~1')!.rate).toBe('4/s');
    const names = lay.machines.map((x) => x.name);
    expect(new Set(names).size).toBe(names.length);
    expect(errors(lay)).toEqual([]);
    // A second one gets its own id; removing one takes it off again.
    const e2 = withPending(e, { kind: 'new', type: 'cable', cell: [-1, -5], rot: 0 });
    expect(e2.added!.map((a) => a.id)).toEqual(['cable~1', 'cable~2']);
    expect(withoutAdded(e2, 'cable~1').added!.map((a) => a.id)).toEqual(['cable~2']);
  });
  it('Reject leaves the edits as they were (nothing is written before Accept)', () => {
    const e: Edits = normEdits({ counts: { cable: 2 } });
    const before = JSON.stringify(e);
    tryPending(L, { kind: 'new', type: 'cable', cell: [-1, 3], rot: 0 });
    expect(JSON.stringify(e)).toBe(before);
  });
});

describe('turning a station', () => {
  it('an odd number of quarter turns swaps the footprint', () => {
    const gate = { ...m.layout.machines.find((x) => x.id === 'in')!, rot: 0 as const };
    expect(rotated(gate, 1).size).toEqual([gate.size[1], gate.size[0]]);
    expect(rotated(gate, 2).size).toEqual(gate.size);
    expect(rotated(rotated(gate, 1), 2).size).toEqual(gate.size);
  });
  it('move and turn are saved together, and a placed station can be moved again', () => {
    const r = placeStation(m.layout, 'cable', [-1, 3], 3);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.layout.machines.find((x) => x.id === 'cable')!.rot).toBe(3);
    let e = withPending(normEdits({}), { kind: 'move', id: 'cable', cell: [-1, 3], rot: 2 });
    expect(e.moves).toEqual({ cable: [-1, 3] });
    expect(e.rots).toEqual({ cable: 2 });
    const lay = layoutWith(m, starved, e);
    expect(lay.machines.find((x) => x.id === 'cable')).toMatchObject({ cell: [-1, 3], rot: 2 });
    e = withPending(e, { kind: 'new', type: 'circuit', cell: [3, 3], rot: 0 });
    e = withPending(e, { kind: 'move', id: 'circuit~1', cell: [3, -5], rot: 1 });
    expect(e.added).toEqual([{ id: 'circuit~1', type: 'circuit', cell: [3, -5], rot: 1 }]);
  });
  it('old saves without turns or placed stations still load', () => {
    expect(normEdits({ counts: { cable: 3 }, moves: {} } as Edits)).toEqual({
      counts: { cable: 3 },
      moves: {},
      rots: {},
      added: [],
      belts: [],
      cut: [],
    });
  });
});
