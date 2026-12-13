/**
 * Steady-state line throughput (rates over lots, never individual items). Generic rules only: recipes come from
 * the BOM (makes, parts, madeAt), capacities from the components (count / cycleTime x makes per craft, or rate).
 * Each station runs at the lowest of its capacity, what its suppliers can deliver, and what its consumers take.
 */
import { parseQty } from './physics';
import type { Model } from './load';
import { applyOverrides, type ScenarioT } from './scope';

export type Station = {
  id: string;
  name: string;
  cargo: string;
  capacity: number;
  rate: number;
  utilization: number;
  starved: boolean;
};
export type LineResult = {
  stations: Station[];
  /** Output rate (per second) of the finished item at the sink. */
  output: number;
  outputPerMinute: number;
  bottleneck: string | null;
  /** Utilization of each board flow: rate carried / capacity of the supplying station (> 1 = overloaded). */
  flows: { from: string; to: string; cargo: string; rate: number; utilization: number }[];
};

const secs = (v: string | number | undefined) => {
  if (v === undefined) return 0;
  try {
    const q = parseQty(String(v));
    return q.dim === 'time' ? q.v : 0;
  } catch {
    return 0;
  }
};
const perSec = (r: string) => {
  const x = /^([0-9.]+)\s*\/\s*s$/.exec(r ?? '');
  return x ? parseFloat(x[1]) : 0;
};

/** The finished item: what the outlet takes in. */
export function finishedItem(m: Model) {
  return m.factory.components.find((c) => c.gate === 'outlet')?.input ?? null;
}

export function steadyState(m: Model, scenario?: ScenarioT): LineResult {
  const mm = scenario ? applyOverrides(m, scenario) : m;
  const bom = new Map(mm.bom.map((b) => [b.product, b]));
  const machines = mm.factory.components.filter(
    (c) =>
      (c.type === 'machine' && c.output && bom.has(c.output)) ||
      (c.type === 'machine' && c.output && c.input === null),
  );
  // Producers: machines whose output has a recipe, plus extractors (no input) that make a raw item.
  const st = new Map<
    string,
    Station & { inputs: { item: string; per: number }[]; count: number }
  >();
  for (const c of mm.factory.components) {
    if (c.type !== 'machine' || !c.output) continue;
    const recipe = bom.get(c.output);
    if (!recipe && c.input !== null) continue;
    const makes = recipe?.makes ?? 1;
    const cyc = secs(c.cycleTime);
    const capacity = cyc > 0 ? ((c.count ?? 1) / cyc) * makes : perSec(c.rate);
    const inputs = (recipe?.parts ?? []).map((p) => ({ item: p.item, per: p.qty / makes }));
    st.set(c.id, {
      id: c.id,
      name: c.name,
      cargo: c.output,
      capacity,
      rate: capacity,
      utilization: 0,
      starved: false,
      inputs,
      count: c.count ?? 1,
    });
  }
  void machines;
  const producersOf = (item: string) => [...st.values()].filter((s) => s.cargo === item);
  const consumersOf = (item: string) =>
    [...st.values()].filter((s) => s.inputs.some((i) => i.item === item));
  const supply = (item: string) => producersOf(item).reduce((s, p) => s + p.rate, 0);

  // Iterate: supply limits propagate downstream, demand limits propagate upstream.
  for (let it = 0; it < 200; it++) {
    let moved = 0;
    for (const s of st.values()) {
      let limit = s.capacity;
      for (const i of s.inputs) {
        const users = consumersOf(i.item);
        const demand = users.reduce(
          (a, u) => a + u.rate * u.inputs.find((x) => x.item === i.item)!.per,
          0,
        );
        const avail = supply(i.item);
        const share = demand > 0 ? Math.min(1, avail / demand) : 1;
        limit = Math.min(
          limit,
          (s.rate * s.inputs.find((x) => x.item === i.item)!.per * share) / i.per,
        );
      }
      // Demand limit: consumers of my output, unless the output is the finished item or nothing consumes it.
      const users = consumersOf(s.cargo);
      if (users.length) {
        const demand = users.reduce(
          (a, u) => a + u.rate * u.inputs.find((x) => x.item === s.cargo)!.per,
          0,
        );
        const mine = supply(s.cargo);
        const share = mine > 0 ? Math.min(1, demand / mine) : 1;
        limit = Math.min(limit, s.rate * share);
      }
      if (limit < s.rate - 1e-12) {
        moved = Math.max(moved, s.rate - limit);
        s.rate = Math.max(0, limit);
      }
    }
    if (moved < 1e-12) break;
  }
  const stations: Station[] = [...st.values()].map((s) => ({
    id: s.id,
    name: s.name,
    cargo: s.cargo,
    capacity: s.capacity,
    rate: s.rate,
    utilization: s.capacity > 0 ? s.rate / s.capacity : 0,
    starved: s.inputs.some(
      (i) =>
        supply(i.item) + 1e-9 <
        consumersOf(i.item).reduce(
          (a, u) => a + u.capacity * u.inputs.find((x) => x.item === i.item)!.per,
          0,
        ),
    ),
  }));
  const fin = finishedItem(mm);
  const output = fin ? supply(fin) : 0;
  // Bottleneck: a fully used station that limits the output, preferring one whose consumers are starved.
  const full = stations.filter((s) => s.utilization > 0.999);
  const bottleneck =
    full.find((s) => stations.some((o) => o.starved && o.id !== s.id))?.id ?? full[0]?.id ?? null;
  const flows = mm.factory.flows
    .filter((f) => st.has(f.from) || st.has(f.to))
    .map((f) => {
      const src = st.get(f.from);
      const rate = src ? src.rate : (st.get(f.to)?.rate ?? 0);
      const cap = src ? src.capacity : 0;
      return {
        from: f.from,
        to: f.to,
        cargo: f.cargo,
        rate,
        utilization: cap > 0 ? rate / cap : 0,
      };
    });
  return { stations, output, outputPerMinute: output * 60, bottleneck, flows };
}

/** Load of a station relative to what its consumers would take at full capacity: > 1 means it cannot keep up. */
export function stationLoad(r: LineResult, m: Model, id: string): number {
  const s = r.stations.find((x) => x.id === id);
  if (!s) return 0;
  const bom = new Map(m.bom.map((b) => [b.product, b]));
  let need = 0;
  for (const o of r.stations) {
    const recipe = bom.get(o.cargo);
    const part = recipe?.parts.find((p) => p.item === s.cargo);
    if (part && recipe) need += o.capacity * (part.qty / (recipe.makes ?? 1));
  }
  return need > 0 ? need / s.capacity : s.utilization;
}
