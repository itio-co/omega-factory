import { describe, expect, it } from 'vitest';
import {
  LEVELS,
  MAX_ALT,
  MIN_ALT,
  altOf,
  bandPos,
  distOf,
  levelAt,
  levelIn,
  levelOut,
  nearestLevel,
  snapAlt,
} from '../../demo/levels';

describe('zoom levels', () => {
  it('has six levels with strictly decreasing bands and snap altitudes', () => {
    expect(LEVELS.map((l) => l.id)).toEqual([1, 2, 3, 4, 5, 6]);
    for (let i = 1; i < LEVELS.length; i++) {
      expect(LEVELS[i].snap).toBeLessThan(LEVELS[i - 1].snap);
      expect(LEVELS[i].max).toBeLessThan(LEVELS[i - 1].max);
    }
  });
  it('picks the level from the altitude', () => {
    expect(levelAt(2.5)).toBe(1);
    expect(levelAt(1.2)).toBe(2);
    expect(levelAt(0.5)).toBe(3);
    expect(levelAt(0.1)).toBe(4);
    expect(levelAt(0.05)).toBe(5);
    expect(levelAt(0.01)).toBe(6);
    expect(levelAt(MIN_ALT)).toBe(6);
  });
  it('every snap altitude sits inside its own band and is its own nearest level', () => {
    for (const l of LEVELS) {
      expect(levelAt(l.snap)).toBe(l.id);
      expect(nearestLevel(l.snap)).toBe(l.id);
    }
  });
  it('snaps a free pinch to the nearest level (in log altitude)', () => {
    expect(nearestLevel(2.7)).toBe(1);
    expect(nearestLevel(1.3)).toBe(2);
    expect(nearestLevel(0.3)).toBe(3);
    expect(nearestLevel(0.16)).toBe(4);
    expect(nearestLevel(0.05)).toBe(5);
    expect(nearestLevel(0.012)).toBe(6);
    expect(nearestLevel(0.001)).toBe(6);
    // midpoint in log space between level 3 (0.38) and 4 (0.13) is about 0.222
    expect(nearestLevel(0.24)).toBe(3);
    expect(nearestLevel(0.2)).toBe(4);
  });
  it('steps one level in or out and stops at the ends', () => {
    expect(levelIn(1)).toBe(2);
    expect(levelIn(6)).toBe(6);
    expect(levelOut(1)).toBe(1);
    expect(levelOut(6)).toBe(5);
  });
  it('converts between camera distance and altitude', () => {
    expect(altOf(distOf(0.4, 10), 10)).toBeCloseTo(0.4);
    expect(distOf(snapAlt(1), 10)).toBeLessThan(10 * (1 + MAX_ALT));
  });
  it('band position runs 0..1 and falls with altitude', () => {
    expect(bandPos(1.3)).toBeLessThan(bandPos(0.97));
    for (const a of [2.7, 1.3, 0.5, 0.1, 0.05, 0.01]) {
      const p = bandPos(a);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
    }
  });
});
