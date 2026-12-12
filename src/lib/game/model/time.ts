/**
 * Space-Time: systems are viewed at different time scales; the flow rate is the invariant.
 * Flows are stored as rates (quantity / time, dimensioned), stocks are integrals of inflow minus outflow, and a
 * view is addressed by (space level x time level), e.g. Thailand x month.
 */
import { DimError, parseQty, UNITS, type Qty } from './physics';

export const TIME_LEVELS = [
  { id: 's', name: 'Second', seconds: 1 },
  { id: 'min', name: 'Minute', seconds: 60 },
  { id: 'h', name: 'Hour', seconds: 3600 },
  { id: 'shift', name: 'Shift', seconds: 8 * 3600 },
  { id: 'day', name: 'Day', seconds: 86400 },
  { id: 'month', name: 'Month', seconds: 30.436875 * 86400 },
  { id: 'year', name: 'Year', seconds: 365.2425 * 86400 },
] as const;
export type TimeLevel = (typeof TIME_LEVELS)[number]['id'];
export const TIME_LEVEL_IDS = TIME_LEVELS.map((l) => l.id) as [TimeLevel, ...TimeLevel[]];
export const secondsOf = (l: TimeLevel) => TIME_LEVELS.find((x) => x.id === l)!.seconds;

/** A rate in SI per second (from parseQty, e.g. "3.6 t/h") expressed per another unit and period: kg/s -> t/month. */
export function rateIn(rate: Qty | string, unit: string, per: TimeLevel): number {
  const q0 = typeof rate === 'string' ? parseQty(rate) : rate;
  // power is already energy per time
  const q: Qty = q0.dim === 'power' && !q0.per ? { v: q0.v, dim: 'energy', per: 'time' } : q0;
  if (q.per !== 'time') throw new DimError('not a rate: ' + q.dim);
  const u = UNITS[unit];
  if (!u) throw new DimError('unknown unit "' + unit + '"');
  if (u[0] !== q.dim) throw new DimError('cannot express a ' + q.dim + ' rate in ' + unit);
  return (q.v * secondsOf(per)) / u[1];
}
/** The SI rate (per second) of an amount over a period. */
export const rateOf = (amountSI: number, per: TimeLevel) => amountSI / secondsOf(per);

/** How a series aggregates under the time quotient: quantities sum, rates average (time-weighted), stocks sample at the period end. */
export type Aggregation = 'quantity' | 'rate' | 'stock';
export type Sample = { t: number; v: number; dt?: number };
/** Collapse samples (t in seconds, from 0) into buckets of one time level. */
export function bucket(
  samples: Sample[],
  how: Aggregation,
  level: TimeLevel,
): { start: number; v: number }[] {
  const size = secondsOf(level);
  const out = new Map<number, { sum: number; w: number; last: number; lastT: number }>();
  for (const s of samples) {
    const k = Math.floor(s.t / size);
    const b = out.get(k) ?? { sum: 0, w: 0, last: 0, lastT: -Infinity };
    const w = s.dt ?? 1;
    b.sum += how === 'rate' ? s.v * w : s.v;
    b.w += w;
    if (s.t >= b.lastT) {
      b.last = s.v;
      b.lastT = s.t;
    }
    out.set(k, b);
  }
  return [...out.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([k, b]) => ({
      start: k * size,
      v: how === 'quantity' ? b.sum : how === 'rate' ? b.sum / b.w : b.last,
    }));
}
/** A stock is the integral of inflow minus outflow (rates per second, step dt seconds). */
export function integrate(
  initial: number,
  inflow: number[],
  outflow: number[],
  dt: number,
): number[] {
  const out: number[] = [];
  let s = initial;
  for (let i = 0; i < Math.max(inflow.length, outflow.length); i++) {
    s += ((inflow[i] ?? 0) - (outflow[i] ?? 0)) * dt;
    out.push(s);
  }
  return out;
}
/** Little's law: WIP = throughput x lead time (consistent units: items, items/s, s). */
export function littlesLaw(x: { wip?: number; throughput?: number; leadTime?: number }) {
  const { wip, throughput, leadTime } = x;
  if (wip === undefined && throughput !== undefined && leadTime !== undefined)
    return { wip: throughput * leadTime, throughput, leadTime, ok: true };
  if (leadTime === undefined && wip !== undefined && throughput)
    return { wip, throughput, leadTime: wip / throughput, ok: true };
  if (throughput === undefined && wip !== undefined && leadTime)
    return { wip, throughput: wip / leadTime, leadTime, ok: true };
  if (wip === undefined || throughput === undefined || leadTime === undefined)
    throw new Error("Little's law needs two of wip, throughput, lead time");
  const want = throughput * leadTime;
  return { wip, throughput, leadTime, ok: Math.abs(wip - want) <= 0.1 * Math.max(1, want) };
}
/** Typical characteristic time scale per process kind; finer dynamics are averaged into rates when viewed coarser. */
export const TYPICAL_SCALE: Record<string, TimeLevel> = {
  belt: 's',
  machine: 'min',
  plant: 'shift',
  shipping: 'day',
  market: 'month',
};
/** Is a process with characteristic scale 'own' resolved (shown as dynamics) at view level 'view', or averaged into a rate? */
export const resolvedAt = (own: TimeLevel, view: TimeLevel) => secondsOf(view) <= secondsOf(own);

/** A view coordinate: (space level x time level), e.g. { space: 'country:THA', time: 'month' }. */
export type ViewCoord = { space: string; time: TimeLevel; at?: number };
export const viewKey = (v: ViewCoord) =>
  v.space + ' x ' + v.time + (v.at !== undefined ? ' @' + v.at : '');
export function parseView(s: string): ViewCoord {
  const m = /^(.+?)\s*[x×]\s*([a-z]+)(?:\s*@(\d+(?:\.\d+)?))?$/.exec(s.trim());
  if (!m || !(TIME_LEVEL_IDS as string[]).includes(m[2])) throw new Error('bad view "' + s + '"');
  return { space: m[1], time: m[2] as TimeLevel, ...(m[3] ? { at: parseFloat(m[3]) } : {}) };
}
