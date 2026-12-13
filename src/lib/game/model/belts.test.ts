import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCES } from './default';
import { load } from './load';
import pack from '../packs/electronic-circuits.yaml?raw';
import { layoutWith, normEdits } from './placement';
import { beltItem, checkBelt, connectedLine } from './belts';

const r = load([...DEFAULT_SOURCES, { name: 'electronic-circuits.yaml', text: pack }]);
const m = r.model!;
const sc = (id: string) => m.scenarios.find((s) => s.id === id)!;
const balanced = sc('circuits-balanced');
const out = (e: Parameters<typeof layoutWith>[2]) =>
  connectedLine(m, balanced, layoutWith(m, balanced, e), true).outputPerMinute;

describe('belt edits', () => {
  it('old saves without belt edits load with no drawn or removed belts', () => {
    const e = normEdits({ counts: { cable: 3 }, moves: {} });
    expect(e.belts).toEqual([]);
    expect(e.cut).toEqual([]);
  });
  it('the untouched line keeps its throughput: 240/min balanced', () => {
    expect(out({})).toBeCloseTo(240, 6);
  });
  it('a removed belt starves its downstream and the output drops', () => {
    expect(out({ cut: ['cable>circuit'] })).toBeCloseTo(0, 6);
    expect(out({ cut: ['chest>out'] })).toBeCloseTo(0, 6);
    expect(out({ cut: ['sm>circuit'] })).toBeCloseTo(0, 6);
  });
  it('drawing the removed belt again restores the output', () => {
    expect(out({ cut: [], belts: [{ from: 'cable', to: 'circuit', res: 'cable' }] })).toBeCloseTo(
      240,
      6,
    );
  });
  it('checks a belt: matching item, existing link, unknown ends', () => {
    const L = layoutWith(m, balanced, {});
    expect(beltItem(L, m, 'cable', 'circuit')).toBe('cable');
    expect(beltItem(L, m, 'iron-drill', 'circuit')).toBeNull();
    expect(checkBelt(L, m, 'cable', 'circuit').why).toMatch(/already/);
    expect(
      checkBelt(layoutWith(m, balanced, { cut: ['cable>circuit'] }), m, 'cable', 'circuit').why,
    ).toBeNull();
    expect(checkBelt(L, m, 'iron-drill', 'circuit').why).toMatch(/No matching item/);
    expect(checkBelt(L, m, null, 'circuit').why).toMatch(/Start/);
    expect(checkBelt(L, m, 'cable', null).why).toMatch(/End/);
  });
  it('belt flows carry rates and capacities', () => {
    const line = connectedLine(m, balanced, layoutWith(m, balanced, {}), false);
    const b = line.belts.find((x) => x.from === 'cable' && x.to === 'circuit')!;
    expect(b.rate).toBeCloseTo(12, 6);
    expect(b.capacity).toBeGreaterThanOrEqual(b.rate - 1e-9);
  });
});
