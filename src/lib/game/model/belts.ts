/**
 * Player belts (Information kept apart from the logic): belts the player drew or removed in Build, saved per
 * Scenario in the edits. Pure and generic. A belt carries one item from a station's output to a station's input;
 * the flow model reads the belts, so a station with no input belt for an item gets none of it.
 */
import type { Model } from './load';
import { isGate, portOf, portPoint, type Belt, type Layout, type Machine } from './layoutRules';
import { applyOverrides, type ScenarioT } from './scope';
import { routeBelt, routePorts, type Cell, type Edits } from './placement';
import { attach, compatible, isAOf, pickPort, portUse } from './ports';
import { steadyState, type LineResult } from './line';

export const beltKey = (from: string, to: string) => from + '>' + to;
/** A belt the player drew: output port, anchors in order, input port. */
export type PlayerBelt = NonNullable<Edits['belts']>[number];
/** Where a drawn belt attaches: wanted ports (kept when free), points to snap near, the anchors. */
export type BeltWant = {
  fromPort?: string;
  toPort?: string;
  nearFrom?: Cell;
  nearTo?: Cell;
  anchors?: Cell[];
};
/** A belt waiting for Accept or Reject: new, or an existing one dragged to other ends. */
export type BeltPending = { from: string | null; to: string | null; replace?: string };

const typeOf = (id: string) => id.split('~')[0];

/** The item a belt from a to b would carry, or null when b takes nothing a makes. */
export function beltItem(L: Layout, model: Model, from: string, to: string): string | null {
  const a = L.machines.find((m) => m.id === from);
  const b = L.machines.find((m) => m.id === to);
  if (!a || !b || a === b) return null;
  const item = a.output;
  if (!item) return null;
  // Known link of the model (also between groups): use its cargo when the source makes it.
  const known = model.layout.routes.find((r) => r.from === typeOf(from) && r.to === typeOf(to));
  if (known) return known.res;
  if (b.input === item) return item;
  const recipe = model.bom.find((x) => x.product === b.output);
  if (recipe?.parts.some((p) => p.item === item)) return item;
  return null;
}

/** Why a belt cannot go from a to b (null = it can), its ports and its routed points. */
export function checkBelt(
  L: Layout,
  model: Model,
  from: string | null,
  to: string | null,
  replace?: string,
  want: BeltWant = {},
): {
  why: string | null;
  pts: Cell[] | null;
  res: string | null;
  fromPort?: string;
  toPort?: string;
} {
  if (!from) return { why: 'Start on a station output', pts: null, res: null };
  if (!to) return { why: 'End on a station input', pts: null, res: null };
  if (from === to) return { why: 'A belt needs two stations', pts: null, res: null };
  const a = L.machines.find((m) => m.id === from);
  const b = L.machines.find((m) => m.id === to);
  if (!a || !b) return { why: 'Unknown station', pts: null, res: null };
  if (a.gate === 'outlet') return { why: a.name + ' has no output', pts: null, res: null };
  if (b.gate === 'inlet') return { why: b.name + ' has no input', pts: null, res: null };
  const res = beltItem(L, model, from, to);
  const exists = L.routes.some((r) => beltKey(r.from, r.to) === beltKey(from, to));
  if (exists && replace !== beltKey(from, to))
    return { why: 'A belt already links these stations', pts: null, res };
  if (!res)
    return {
      why: 'No matching item: ' + b.name + ' takes nothing ' + a.name + ' makes',
      pts: null,
      res,
    };
  if (!a.ports || !b.ports) {
    const pts = routeBelt(L, a, b);
    if (!pts) return { why: 'No belt path: blocked by stations or off the floor', pts: null, res };
    return { why: null, pts, res };
  }
  // The belt being redrawn frees its own ports.
  const others = L.routes.filter((r) => beltKey(r.from, r.to) !== replace);
  const isA = isAOf(model);
  const keep = (m: Machine, id: string | undefined, dir: 'in' | 'out') => {
    const p = portOf(m, id);
    return p && p.dir === dir && compatible(p, res, isA) && portUse(others, m.id, p.id) < p.belts
      ? p
      : null;
  };
  const pa =
    keep(a, want.fromPort, 'out') ??
    pickPort(others, a, 'out', res, want.nearFrom ?? want.nearTo ?? null, isA);
  if (!pa) return { why: 'No free output on ' + a.name, pts: null, res };
  const pb =
    keep(b, want.toPort, 'in') ??
    pickPort(others, b, 'in', res, want.nearTo ?? portPoint(a, pa), isA);
  if (!pb) return { why: 'No free input on ' + b.name + ' for ' + res, pts: null, res };
  const pts = routePorts(L, {
    from,
    to,
    res,
    pts: [],
    fromPort: pa.id,
    toPort: pb.id,
    anchors: want.anchors ?? [],
  });
  if (!pts)
    return {
      why: 'No belt path: blocked by stations or off the floor',
      pts: null,
      res,
      fromPort: pa.id,
      toPort: pb.id,
    };
  return { why: null, pts, res, fromPort: pa.id, toPort: pb.id };
}

/**
 * The layout with the player's belt edits: removed belts gone, drawn belts attached to their ports (a save
 * from before ports gets the nearest free compatible ones) and routed through their anchors.
 */
export function applyBeltEdits(L: Layout, model: Model, e: Partial<Edits>): Layout {
  const cut = new Set(e.cut ?? []);
  const isA = isAOf(model);
  let routes: Belt[] = L.routes.filter((r) => !cut.has(beltKey(r.from, r.to)));
  for (const pb of e.belts ?? []) {
    const a = L.machines.find((m) => m.id === pb.from);
    const b = L.machines.find((m) => m.id === pb.to);
    if (!a || !b) continue;
    if (routes.some((r) => r.from === pb.from && r.to === pb.to)) continue;
    const base: Belt = {
      from: pb.from,
      to: pb.to,
      res: pb.res,
      pts: [edgePoint(a), edgePoint(b)],
      ...(pb.fromPort ? { fromPort: pb.fromPort } : {}),
      ...(pb.toPort ? { toPort: pb.toPort } : {}),
      anchors: (pb.anchors ?? []).map((p) => [p[0], p[1]] as Cell),
    };
    const L1 = { ...L, routes };
    const nb =
      a.ports && b.ports
        ? attach(L1, routes, { ...base, pts: [] }, isA)
        : { ...base, pts: routeBelt(L1, a, b) ?? base.pts };
    routes = [...routes, nb.pts.length >= 2 ? nb : { ...nb, pts: base.pts }];
  }
  return { ...L, routes };
}
const edgePoint = (m: Machine): Cell => [m.cell[0] + m.size[0] / 2, m.cell[1] + m.size[1]];

export type BeltFlow = {
  from: string;
  to: string;
  res: string;
  /** Items per second actually carried. */
  rate: number;
  /** Items per second the belt can carry (its source's capacity share). */
  capacity: number;
};

/**
 * The line with the belts on the plan: supply only flows along belts. Each station of a group (the group
 * station and the stations the player placed) gets its share of the group's rate, and sends it only along its
 * own output belts. A station missing an input belt for an item it needs gets none of it.
 */
export function connectedLine(
  model: Model,
  scenario: ScenarioT | undefined,
  L: Layout,
  edited: boolean,
): LineResult & { belts: BeltFlow[] } {
  const base = steadyState(model, scenario);
  const mm = scenario ? applyOverrides(model, scenario) : model;
  const bom = new Map(mm.bom.map((b) => [b.product, b]));
  const stat = new Map(base.stations.map((s) => [s.id, s]));
  const machines = L.machines;
  const units = (m: Machine) => {
    const t = typeOf(m.id);
    const n = mm.factory.components.find((c) => c.id === t)?.count;
    const placed = machines.filter((x) => x.id !== t && typeOf(x.id) === t).length;
    if (n === undefined) return 1;
    return m.id === t ? Math.max(0, n - placed) : 1;
  };
  const groupUnits = (t: string) =>
    machines.filter((x) => typeOf(x.id) === t).reduce((a, m) => a + units(m), 0);
  // Needs of each station: recipe parts, or its declared input (storage, ports).
  const needs = (m: Machine): { item: string; per: number }[] => {
    const s = stat.get(typeOf(m.id));
    const recipe = m.output ? bom.get(m.output) : undefined;
    if (s && recipe)
      return recipe.parts.map((p) => ({ item: p.item, per: p.qty / (recipe.makes ?? 1) }));
    if (m.input && !s) return [{ item: m.input, per: 1 }];
    if (m.input && s && !recipe) return [{ item: m.input, per: 1 }];
    return [];
  };
  const capOf = (m: Machine) => {
    const s = stat.get(typeOf(m.id));
    if (!s) return Infinity;
    const g = groupUnits(typeOf(m.id));
    return g > 0 ? (s.capacity * units(m)) / g : 0;
  };
  const out = new Map<string, number>();
  const inflow = new Map<string, Map<string, number>>();
  const belts: BeltFlow[] = L.routes.map((r) => ({
    from: r.from,
    to: r.to,
    res: r.res,
    rate: 0,
    capacity: 0,
  }));
  for (const m of machines) out.set(m.id, capOf(m));
  for (let it = 0; it < 300; it++) {
    // Belts: each source shares its output over its output belts, by the consumers' need.
    inflow.clear();
    for (const b of belts) {
      const src = machines.find((m) => m.id === b.from);
      if (!src) continue;
      const produced =
        src.output === b.res || isGate(src) ? (out.get(src.id) ?? 0) : (out.get(src.id) ?? 0);
      const outs = belts.filter((x) => x.from === b.from && x.res === b.res);
      // Split by how many machines the receiving station stands for.
      const w = (x: BeltFlow) => {
        const d = machines.find((m) => m.id === x.to);
        return d ? Math.max(units(d), 1e-9) : 1;
      };
      const tot = outs.reduce((q, x) => q + w(x), 0);
      const share = tot > 0 ? (produced * w(b)) / tot : 0;
      b.rate = share;
      const g = groupUnits(typeOf(src.id));
      const s = stat.get(typeOf(src.id));
      b.capacity =
        s && g > 0 ? ((s.capacity * units(src)) / g) * (tot > 0 ? w(b) / tot : 1) : share;
      const m = inflow.get(b.to) ?? new Map<string, number>();
      m.set(b.res, (m.get(b.res) ?? 0) + share);
      inflow.set(b.to, m);
    }
    let moved = 0;
    for (const m of machines) {
      let limit = capOf(m);
      const got = inflow.get(m.id);
      for (const n of needs(m)) {
        const avail = got?.get(n.item) ?? 0;
        limit = Math.min(limit, n.per > 0 ? avail / n.per : limit);
      }
      // Keep the demand limit of the unconstrained line (consumers take what they take).
      const s = stat.get(typeOf(m.id));
      if (s && s.capacity > 0) limit = Math.min(limit, (capOf(m) * s.rate) / s.capacity);
      limit = Math.max(0, limit);
      const prev = out.get(m.id) ?? 0;
      if (Math.abs(prev - limit) > 1e-12) {
        moved = Math.max(moved, Math.abs(prev - limit));
        out.set(m.id, limit);
      }
    }
    if (moved < 1e-12) break;
  }
  void edited;
  for (const b of belts) {
    const src = machines.find((m) => m.id === b.from);
    if (src?.gate !== 'inlet') continue;
    const d = machines.find((m) => m.id === b.to);
    b.rate = d ? (out.get(d.id) ?? 0) : 0;
    const ds = d ? stat.get(typeOf(d.id)) : undefined;
    b.capacity =
      ds && d ? (ds.capacity * units(d)) / Math.max(groupUnits(typeOf(d.id)), 1e-9) : b.rate;
  }
  // Output: what reaches the outlet through its belts; without an outlet, the finished producers.
  const outlet = machines.find((m) => m.gate === 'outlet');
  let output = base.output;
  if (outlet) {
    const got = inflow.get(outlet.id);
    output = got ? [...got.values()].reduce((a, b) => a + b, 0) : 0;
  }
  const stations = base.stations.map((s) => {
    const ms = machines.filter((m) => typeOf(m.id) === s.id);
    const rate = ms.reduce((a, m) => a + (out.get(m.id) ?? 0), 0);
    return {
      ...s,
      rate,
      utilization: s.capacity > 0 ? rate / s.capacity : 0,
      starved: rate < s.rate - 1e-9 || s.starved,
    };
  });
  const flows = base.flows.map((f) => {
    const bs = belts.filter((b) => typeOf(b.from) === f.from && typeOf(b.to) === f.to);
    if (!bs.length && !L.routes.some((r) => typeOf(r.from) === f.from && typeOf(r.to) === f.to))
      return { ...f, rate: 0, utilization: 0 };
    const rate = bs.reduce((a, b) => a + b.rate, 0);
    return { ...f, rate };
  });
  return { ...base, stations, flows, output, outputPerMinute: output * 60, belts };
}
