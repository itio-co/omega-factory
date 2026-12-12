import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCES } from './default';
import { load } from './load';
import { parseQty } from './physics';
import {
  bucket,
  integrate,
  littlesLaw,
  parseView,
  rateIn,
  rateOf,
  resolvedAt,
  secondsOf,
  viewKey,
} from './time';

describe('space-time: rates are the invariant', () => {
  it('converts rates across time scales', () => {
    expect(rateIn('1 kg/s', 't', 'month')).toBeCloseTo(2629.746, 3);
    expect(rateIn('3.6 t/h', 'kg', 's')).toBeCloseTo(1);
    expect(rateIn(parseQty('1 MW'), 'MWh', 'h')).toBeCloseTo(1); // power is energy per time already
    expect(() => rateIn('1 kg/s', 'm3', 'h')).toThrow(/cannot express a mass rate in m3/);
    expect(rateOf(86400, 'day')).toBe(1);
    expect(secondsOf('shift')).toBe(28800);
  });
  it('aggregates by time quotient: quantities sum, rates average, stocks sample at the period end', () => {
    const s = [
      { t: 0, v: 2, dt: 30 },
      { t: 30, v: 4, dt: 30 },
      { t: 60, v: 10, dt: 60 },
    ];
    expect(bucket(s, 'quantity', 'min')).toEqual([
      { start: 0, v: 6 },
      { start: 60, v: 10 },
    ]);
    expect(bucket(s, 'rate', 'min')[0].v).toBe(3);
    expect(bucket(s, 'rate', 'h')[0].v).toBe((2 * 30 + 4 * 30 + 10 * 60) / 120);
    expect(bucket(s, 'stock', 'h')).toEqual([{ start: 0, v: 10 }]);
  });
  it('a stock is the integral of inflow minus outflow', () => {
    expect(integrate(10, [2, 2, 2], [1, 3, 0], 1)).toEqual([11, 10, 12]);
  });
  it("checks Little's law and solves for the missing term", () => {
    expect(littlesLaw({ throughput: 2, leadTime: 30 }).wip).toBe(60);
    expect(littlesLaw({ wip: 60, throughput: 2 }).leadTime).toBe(30);
    expect(littlesLaw({ wip: 60, throughput: 2, leadTime: 30 }).ok).toBe(true);
    expect(littlesLaw({ wip: 90, throughput: 2, leadTime: 30 }).ok).toBe(false);
  });
  it("the validator warns when a declared lead time breaks Little's law", () => {
    const src = DEFAULT_SOURCES.map((s) =>
      s.name === 'factory.yaml'
        ? {
            ...s,
            text: s.text.replace(
              '      container: warehouse\n',
              '      container: warehouse\n      leadTime: 1 s\n',
            ),
          }
        : s,
    );
    const r = load(src);
    expect(r.issues.map((i) => i.msg).join()).toMatch(/Little's law/);
  });
  it('fast dynamics are averaged at coarser views', () => {
    expect(resolvedAt('s', 'month')).toBe(false);
    expect(resolvedAt('month', 'day')).toBe(true);
  });
  it('addresses a view by space level x time level', () => {
    const v = parseView('country:THA x month');
    expect(v).toEqual({ space: 'country:THA', time: 'month' });
    expect(viewKey(v)).toBe('country:THA x month');
    expect(parseView('world × year @12').at).toBe(12);
  });
});
