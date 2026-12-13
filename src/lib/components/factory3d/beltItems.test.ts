import { describe, expect, it } from 'vitest';
import {
  BUSY_GAP,
  ITEM_PITCH,
  MAX_BELT_SPEED,
  beltSpeed,
  itemBudget,
  itemDistances,
  itemGap,
  queueLength,
  shapeOf,
} from './beltItems';

describe('items on belts', () => {
  it('spacing follows the rate: density rises with items per second (square root, like belt width)', () => {
    expect(itemGap(6, 6)).toBe(BUSY_GAP);
    expect(itemGap(1.5, 6)).toBeCloseTo(BUSY_GAP * 2);
    expect(itemGap(3, 6)).toBeGreaterThan(itemGap(6, 6));
    expect(itemGap(1, 6)).toBeGreaterThan(itemGap(3, 6));
    // density (items per unit) at a quarter of the rate is half
    expect(1 / itemGap(1, 8) / (1 / itemGap(4, 8))).toBeCloseTo(0.5);
  });
  it('a starved belt shows no items', () => {
    expect(itemGap(0, 6)).toBe(Infinity);
    expect(itemDistances(5, itemGap(0, 6), 1.3, 0, new Float32Array(32))).toBe(0);
  });
  it('speed rises with the sim speed but is capped, so ×8 stays readable', () => {
    expect(beltSpeed(2)).toBeCloseTo(beltSpeed(1) * 2);
    expect(beltSpeed(8)).toBe(MAX_BELT_SPEED);
    expect(beltSpeed(0)).toBe(0);
  });
  it('items slide with the belt, keep their gap, and stay on it', () => {
    const out = new Float32Array(64);
    const n0 = itemDistances(4, 1, 0.25, 0, out);
    const a = [...out.slice(0, n0)];
    expect(a).toEqual([0.25, 1.25, 2.25, 3.25]);
    const n1 = itemDistances(4, 1, 0.75, 0, out);
    expect([...out.slice(0, n1)]).toEqual([0.75, 1.75, 2.75, 3.75]);
    for (const d of out.slice(0, n1)) expect(d).toBeLessThan(4);
  });
  it('a backed-up belt ends in a touching queue at the input port', () => {
    const len = 5;
    const q = queueLength(len, true);
    expect(q).toBeGreaterThanOrEqual(2 * ITEM_PITCH);
    expect(queueLength(len, false)).toBe(0);
    const out = new Float32Array(itemBudget(len));
    const n = itemDistances(len, 1, 0.1, q, out);
    const queued = [...out.slice(0, n)].filter((d) => d >= len - q).sort((x, y) => x - y);
    expect(queued.length).toBe(Math.round(q / ITEM_PITCH));
    for (let i = 1; i < queued.length; i++)
      expect(queued[i] - queued[i - 1]).toBeCloseTo(ITEM_PITCH);
    expect(queued.at(-1)).toBeCloseTo(len - ITEM_PITCH / 2);
    // the budget holds a full queue
    expect(n).toBeLessThanOrEqual(itemBudget(len));
  });
  it('shape comes from the YAML, else from the phase', () => {
    expect(shapeOf({ shape: 'coil' })).toBe('coil');
    expect(shapeOf({ phase: 'solid-bulk' })).toBe('chunk');
    expect(shapeOf({ phase: 'solid-discrete' })).toBe('crate');
    expect(shapeOf(undefined)).toBe('crate');
  });
});
