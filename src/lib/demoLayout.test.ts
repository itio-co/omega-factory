import { describe, expect, it } from 'vitest';
import { crossings, MACHINES, ROUTES, SECTIONS, validateLayout } from '../../demo/layout';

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
    expect(crossings(ROUTES[1].pts).length).toBeGreaterThan(0);
  });
});
