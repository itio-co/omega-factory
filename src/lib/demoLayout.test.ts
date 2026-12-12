import { describe, expect, it } from 'vitest';
import {
  FLOW,
  MACHINES,
  ROUTES,
  SECTIONS,
  STOCKS,
  StockSim,
  crossings,
  stackLevels,
  validateLayout,
} from '../../demo/layout';

describe('3D board demo floor layout', () => {
  it('has no rule violations', () => {
    expect(validateLayout()).toEqual([]);
  });
  it('has several separate grid planes and exactly two wall gates', () => {
    expect(SECTIONS.length).toBeGreaterThanOrEqual(3);
    expect(MACHINES.filter((m) => m.section === null).map((m) => m.id)).toEqual(['in', 'out']);
  });
  it('sends everything in through the inlet and out through the outlet', () => {
    for (const r of ROUTES) {
      const touchesGate = (id: string) => id === 'in' || id === 'out';
      if (r.from === 'in') expect(r.pts[0]).toEqual([-8, 0]);
      if (r.to === 'out') expect(r.pts.at(-1)).toEqual([8, 0]);
      expect(touchesGate(r.to) ? r.to === 'out' : true).toBe(true);
      expect(touchesGate(r.from) ? r.from === 'in' : true).toBe(true);
    }
  });
  it('crosses between planes through the corridors', () => {
    expect(ROUTES.some((r) => crossings(r.pts).length > 0)).toBe(true);
  });
  it('names the gates by their physical form: Unload Port (inlet) and Load Port (outlet)', () => {
    const [inlet, outlet] = ['in', 'out'].map((id) => MACHINES.find((m) => m.id === id)!);
    expect(inlet.name).toBe('Unload Port');
    expect(inlet.gate).toBe('inlet');
    expect(outlet.name).toBe('Load Port');
    expect(outlet.gate).toBe('outlet');
    // No separate dock objects: ports are the gates themselves.
    expect(MACHINES.filter((m) => /port/i.test(m.name)).map((m) => m.id)).toEqual(['in', 'out']);
  });
  it('flows unload port -> raw storage -> machines -> finished storage -> load port', () => {
    expect(FLOW).toEqual(['in', 'raw', 'sm', 'wip', 'pr', 'as', 'fin', 'out']);
    for (let i = 0; i + 1 < FLOW.length; i++)
      expect(ROUTES.some((r) => r.from === FLOW[i] && r.to === FLOW[i + 1])).toBe(true);
    expect(ROUTES).toHaveLength(FLOW.length - 1);
  });
  it('has raw, WIP and finished storage snapped inside their planes', () => {
    expect(STOCKS.map((s) => s.id)).toEqual(['raw', 'wip', 'fin']);
    for (const st of STOCKS) {
      const m = MACHINES.find((x) => x.id === st.id)!;
      expect(m.section).not.toBeNull();
      expect(m.cell.every(Number.isInteger)).toBe(true);
    }
  });
});

describe('storage stock', () => {
  it('fills crate stacks slot by slot and level by level', () => {
    const st = STOCKS[0];
    expect(stackLevels(0, st)).toEqual([0, 0, 0, 0]);
    expect(stackLevels(st.cap, st)).toEqual([3, 3, 3, 3]);
    const half = stackLevels(st.cap / 2, st);
    expect(half[0]).toBe(3);
    expect(half[1]).toBe(3);
    expect(half[2]).toBe(0);
    expect(stackLevels(1, st)[0]).toBe(1);
  });
  it('rises and falls over time and stays within capacity', () => {
    const sim = new StockSim();
    const seen = new Map(STOCKS.map((s) => [s.id, new Set<number>()]));
    for (let i = 0; i < 60 * 240; i++) {
      sim.step(1 / 60);
      for (const s of STOCKS) {
        const q = sim.get(s.id);
        expect(q).toBeGreaterThanOrEqual(0);
        expect(q).toBeLessThanOrEqual(s.cap);
        seen.get(s.id)!.add(Math.floor(q));
      }
    }
    for (const s of STOCKS) expect(seen.get(s.id)!.size).toBeGreaterThan(3);
    // Each store both rises and falls: check the finished store drains while shipping.
    const a = new StockSim();
    let rose = false,
      fell = false,
      prev = a.get('fin');
    for (let i = 0; i < 60 * 120; i++) {
      a.step(1 / 60);
      const q = a.get('fin');
      if (q > prev + 1e-9) rose = true;
      if (q < prev - 1e-9) fell = true;
      prev = q;
    }
    expect(rose && fell).toBe(true);
  });
});
