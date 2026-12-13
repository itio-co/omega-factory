/**
 * Scope and Scenario (decision 64). One Scope object is shared by every view (map, routes, board / Floor Plan, Tree,
 * Yamazumi, Flame). Everything outside it collapses into a single Outer node with aggregate in/out rates, so totals
 * stay consistent. A Scenario is a named YAML object: a scope, optional overrides, an optional view and metric.
 * Generic rules only; the filters and scenarios themselves are content.
 */
import { parse, stringify } from 'yaml';
import type { z } from 'zod';
import { inBoundary, type Mor, type Obj } from './category';
import type { Model } from './load';
import { withCount } from './names';
import { Scenario as ScenarioSchema, ScopeDef } from './schema';

export type Scope = z.infer<typeof ScopeDef>;
export type ScenarioT = z.infer<typeof ScenarioSchema>;
export const EMPTY_SCOPE: Scope = {};

/** The place (site) an object belongs to: a board component 'f1/sm' belongs to 'f1'. */
export const siteOf = (id: string) => id.split('/')[0];

/** Is an object in scope? Hubs, externals and the Void are outside as soon as a place or System filter is set. */
export function inScope(m: Pick<Model, 'systems' | 'C'>, s: Scope, o: Obj): boolean {
  const placeBound = !!s.places?.length || !!s.system || !!s.tags?.length;
  if (placeBound && (o.kind === 'hub' || o.kind === 'external')) return false;
  if (s.places?.length && !s.places.includes(siteOf(o.id))) return false;
  if (s.system) {
    const sys = m.systems.find((x) => x.id === s.system);
    if (!sys || !inBoundary(sys, o)) return false;
  }
  if (s.tags?.length) {
    const tags = o.tags ?? m.C.objects.get(siteOf(o.id))?.tags ?? [];
    if (!s.tags.some((t) => tags.includes(t))) return false;
  }
  return true;
}
export const isEmptyScope = (s: Scope) =>
  !s.places?.length &&
  !s.system &&
  !s.products?.length &&
  !s.kinds?.length &&
  !s.tags?.length &&
  !s.window;

export type ScopeView = {
  inside: Set<string>;
  /** Flows with both ends inside and passing the product and flow-type filters. */
  internal: Mor[];
  /** Rate per cargo entering the scope from the Outer node, and leaving it to the Outer node. */
  inbound: Map<string, number>;
  outbound: Map<string, number>;
  /** Rate not shown: flows that fail the product or flow-type filter, or lie wholly outside. */
  excluded: Map<string, number>;
  /** Rate per cargo over every flow of the model (for the conservation check). */
  total: Map<string, number>;
};
const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

/** Partition the model by the scope: what is inside, and the aggregate flows to and from the Outer node. */
export function scopeView(m: Pick<Model, 'systems' | 'C'>, s: Scope): ScopeView {
  const inside = new Set<string>();
  for (const o of m.C.objects.values()) if (inScope(m, s, o)) inside.add(o.id);
  const v: ScopeView = {
    inside,
    internal: [],
    inbound: new Map(),
    outbound: new Map(),
    excluded: new Map(),
    total: new Map(),
  };
  for (const f of m.C.mors) {
    if (f.layer !== 'flow') continue;
    add(v.total, f.cargo, f.rate);
    const passes =
      (!s.products?.length || s.products.includes(f.cargo)) &&
      (!s.kinds?.length || s.kinds.includes(f.root));
    const a = inside.has(f.from),
      b = inside.has(f.to);
    if (!passes || (!a && !b)) add(v.excluded, f.cargo, f.rate);
    else if (a && b) v.internal.push(f);
    else if (b) add(v.inbound, f.cargo, f.rate);
    else add(v.outbound, f.cargo, f.rate);
  }
  return v;
}
const sum = (m: Map<string, number>) => [...m.values()].reduce((x, y) => x + y, 0);
/** Internal + inbound + outbound + excluded equals the total, per cargo and overall. */
export function scopeBalance(v: ScopeView) {
  const per = new Map<string, number>();
  for (const f of v.internal) add(per, f.cargo, f.rate);
  for (const mp of [v.inbound, v.outbound, v.excluded]) for (const [k, x] of mp) add(per, k, x);
  return { perCargo: per, sum: sum(per), total: sum(v.total) };
}

// ---------- Scenarios ----------
export function scenarioToYaml(sc: ScenarioT): string {
  return stringify({ scenarios: [sc] });
}
/** Parse a Scenario from YAML (a scenarios list, a single scenario, or a bare scope). Throws a readable error. */
export function parseScenario(text: string): ScenarioT {
  const doc = parse(text) as Record<string, unknown> | null;
  const raw = (doc?.scenarios as unknown[] | undefined)?.[0] ?? doc;
  const r = ScenarioSchema.safeParse(raw);
  if (!r.success)
    throw new Error(r.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join('; '));
  return r.data;
}
/** A copy of the board with the Scenario's overrides applied (the what-if); the model itself is not touched. */
export function applyOverrides(m: Model, sc: ScenarioT): Model {
  if (!sc.overrides?.length) return m;
  const components = m.factory.components.map((c) => {
    const o = sc.overrides!.filter((x) => x.component === c.id);
    if (!o.length) return c;
    const next = { ...c, ...Object.fromEntries(o.map((x) => [x.field, x.value])) };
    return next.count !== undefined ? { ...next, name: withCount(next.name, next.count) } : next;
  });
  return { ...m, factory: { ...m.factory, components } } as Model;
}
