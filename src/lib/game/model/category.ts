/**
 * The model as a small category, without a library.
 *  - Objects: the finest things that send or receive flows (sites, board components, hubs, externals).
 *  - Morphisms: typed flows (flow kind under one of the three roots, cargo, rate); transport legs are
 *    morphisms too and compose into routes. Identity morphisms have rate 0.
 *  - A partition (grouping) maps each object to one group. quotient() is the functor that collapses each
 *    group to one object: internal flows become hidden self-loops, parallel flows merge (summed rate per kind,
 *    union of modes). Totals per kind are preserved, so every zoom tier and every view agrees.
 *  - A System is a boundary (Space subtrees) with declared interfaces and a scope; views are projections
 *    of a system, never of the whole model.
 */
import type { RootKind, SystemT } from './schema';

export type Obj = {
  id: string;
  kind: 'site' | 'component' | 'hub' | 'external';
  name: string;
  /** Space path, root first, ending with this object's own tree id. */
  path: string[];
  type?: string;
  tags?: string[];
  stage?: 'raw' | 'wip' | 'finished' | 'energy' | 'info' | 'transport';
  mode?: string;
};
export type Mor = {
  id: string;
  from: string;
  to: string;
  kind: string;
  root: RootKind;
  cargo: string;
  rate: number;
  layer: 'flow' | 'transport';
  mode?: string;
  route?: string;
  /** Explicit Inner/Outer override from YAML; normally derived relative to the System being viewed. */
  origin?: Side;
  destination?: Side;
};
export type Side = 'inner' | 'outer';
export type Cat = { objects: Map<string, Obj>; mors: Mor[] };
export type KindInfo = {
  id: string;
  parent: string | null;
  root: RootKind;
  unit: string;
  conservation: string;
  name: string;
};

export const identity = (o: string): Mor => ({
  id: 'id:' + o,
  from: o,
  to: o,
  kind: 'id',
  root: 'matter',
  cargo: '',
  rate: 0,
  layer: 'flow',
});
export const isIdentity = (m: Mor) => m.kind === 'id';

/** Chain morphisms end to start. Throws when they do not meet. Identities are absorbed. */
export function compose(parts: Mor[]): { from: string; to: string; parts: Mor[] } {
  const real = parts.filter((m) => !isIdentity(m));
  if (!parts.length) throw new Error('nothing to compose');
  for (let i = 1; i < parts.length; i++)
    if (parts[i - 1].to !== parts[i].from)
      throw new Error('morphisms do not meet: ' + parts[i - 1].to + ' / ' + parts[i].from);
  return { from: parts[0].from, to: parts[parts.length - 1].to, parts: real };
}

export type Arrow = {
  from: string;
  to: string;
  kind: string;
  root: RootKind;
  rate: number;
  count: number;
  modes: string[];
  mors: string[];
};
export type Quotient = {
  groups: Map<string, string[]>;
  arrows: Arrow[];
  /** Rate per kind that stays inside one group (collapsed to a self-loop, hidden). */
  loops: Map<string, number>;
};

/** The quotient functor on objects and morphisms (flow layer by default). */
export function quotient(
  C: Cat,
  part: (o: Obj) => string,
  keep: (m: Mor) => boolean = (m) => m.layer === 'flow',
): Quotient {
  const groups = new Map<string, string[]>();
  const g = new Map<string, string>();
  for (const o of C.objects.values()) {
    const k = part(o);
    g.set(o.id, k);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(o.id);
  }
  const arrows = new Map<string, Arrow>();
  const loops = new Map<string, number>();
  for (const m of C.mors) {
    if (!keep(m) || isIdentity(m)) continue;
    const a = g.get(m.from),
      b = g.get(m.to);
    if (a === undefined || b === undefined) continue;
    if (a === b) {
      loops.set(m.kind, (loops.get(m.kind) ?? 0) + m.rate);
      continue;
    }
    const key = a + '|' + b + '|' + m.kind;
    let ar = arrows.get(key);
    if (!ar)
      arrows.set(
        key,
        (ar = {
          from: a,
          to: b,
          kind: m.kind,
          root: m.root,
          rate: 0,
          count: 0,
          modes: [],
          mors: [],
        }),
      );
    ar.rate += m.rate;
    ar.count++;
    ar.mors.push(m.id);
    if (m.mode && !ar.modes.includes(m.mode)) ar.modes.push(m.mode);
  }
  return { groups, arrows: [...arrows.values()], loops };
}
/** The functor on one morphism: its image between groups, or the identity of a group when internal. */
export function mapMor(part: (o: Obj) => string, C: Cat, m: Mor): Mor {
  const a = part(C.objects.get(m.from)!),
    b = part(C.objects.get(m.to)!);
  if (isIdentity(m) || a === b) return identity(a);
  return { ...m, from: a, to: b };
}
export const mapPath = (part: (o: Obj) => string, C: Cat, path: Mor[]) =>
  path.map((m) => mapMor(part, C, m));

/** Totals per kind: everything that moves, inside or across groups. */
export function totals(mors: Iterable<{ kind: string; rate: number }>) {
  const t = new Map<string, number>();
  for (const m of mors) if (m.kind !== 'id') t.set(m.kind, (t.get(m.kind) ?? 0) + m.rate);
  return t;
}

// ---- partitions (Tree View groupings and zoom tiers) ----
/** Group at a Space depth (1 = continent ... ); objects shallower than that stay themselves. */
export const byTier = (depth: number) => (o: Obj) => o.path[Math.min(depth, o.path.length - 1)];
export const byStage = (o: Obj) => 'stage:' + (o.stage ?? 'other');
export const byMode = (o: Obj) => 'mode:' + (o.mode ?? 'site');
export const byRole = (o: Obj) =>
  'role:' +
  (o.kind === 'hub'
    ? 'distribute'
    : o.kind === 'external'
      ? 'infrastructure'
      : o.type === 'market'
        ? 'consume'
        : 'produce');

// ---- systems ----
export const inBoundary = (sys: Pick<SystemT, 'boundary'>, o: Obj) =>
  o.path.some((p) => sys.boundary.includes(p));
/** Is kind (a subtype id) inside one of the scope ids, by walking up the flow kind tree. */
export function kindWithin(kinds: Map<string, KindInfo>, kind: string, scope: string[]) {
  for (let k: string | null = kind; k; k = kinds.get(k)?.parent ?? null)
    if (scope.includes(k)) return true;
  return false;
}
export type SysIssue = { msg: string; mor?: string; level: 'error' | 'warning' };
/**
 * Every flow that crosses the boundary must pass a declared interface on the inside end, in the right
 * direction, with its kind allowed by the interface. (The factory's Unload/Load Port rule is this rule.)
 */
export function systemIssues(sys: SystemT, C: Cat, kinds: Map<string, KindInfo>): SysIssue[] {
  const out: SysIssue[] = [];
  for (const it of sys.interfaces) {
    const o = C.objects.get(it.at);
    if (!o) out.push({ msg: sys.id + ': interface at unknown object ' + it.at, level: 'error' });
    else if (!inBoundary(sys, o))
      out.push({
        msg: sys.id + ': interface ' + it.at + ' is outside the boundary',
        level: 'error',
      });
  }
  for (const m of C.mors) {
    if (m.layer !== 'flow') continue;
    const a = C.objects.get(m.from),
      b = C.objects.get(m.to);
    if (!a || !b) continue;
    const ia = inBoundary(sys, a),
      ib = inBoundary(sys, b);
    if (ia === ib) continue;
    // a Void endpoint is itself the interface: it is everything outside the boundary
    if (a.type === 'void' || b.type === 'void') continue;
    const inside = ia ? a : b;
    const dir = ia ? 'out' : 'in';
    const ok = sys.interfaces.some(
      (it) =>
        it.at === inside.id &&
        (it.dir === dir || it.dir === 'both') &&
        kindWithin(kinds, m.kind, it.kinds),
    );
    if (!ok)
      out.push({
        msg:
          sys.id +
          ': ' +
          m.cargo +
          ' flow ' +
          m.from +
          ' -> ' +
          m.to +
          ' crosses the boundary without a declared ' +
          dir +
          ' interface at ' +
          inside.id,
        mor: m.id,
        level: 'error',
      });
  }
  return out;
}
/** From a parent system, a child system is one black box: only its interfaces show. */
export const collapseSystem = (C: Cat, child: SystemT) =>
  quotient(C, (o) => (inBoundary(child, o) ? 'sys:' + child.id : o.id));

export type Projection = {
  system: SystemT;
  objects: Obj[];
  /** Outside ends of in-scope flows that cross an interface (drawn dim). */
  stubs: Obj[];
  mors: Mor[];
  /** The same, collapsed to the system's granularity. */
  q: Quotient;
};
const GRAN_DEPTH: Record<string, number> = {
  continent: 1,
  country: 2,
  region: 3,
  city: 4,
  site: 5,
  section: 7,
  component: 9,
};
/** What a view of this system may show: objects inside, in-scope flows, interface stubs. */
export function project(C: Cat, sys: SystemT, kinds: Map<string, KindInfo>): Projection {
  const inside = [...C.objects.values()].filter((o) => inBoundary(sys, o));
  const ids = new Set(inside.map((o) => o.id));
  const typeOk = (o: Obj) =>
    !sys.scope.types || sys.scope.types.includes(o.kind) || sys.scope.types.includes(o.type ?? '');
  const objects = inside.filter(typeOk);
  const oks = new Set(objects.map((o) => o.id));
  const mors = C.mors.filter(
    (m) =>
      kindWithin(kinds, m.kind, sys.scope.flowKinds) &&
      (oks.has(m.from) || oks.has(m.to)) &&
      (ids.has(m.from) || ids.has(m.to)),
  );
  const stubIds = new Set<string>();
  for (const m of mors) for (const e of [m.from, m.to]) if (!ids.has(e)) stubIds.add(e);
  const stubs = [...stubIds].map((s) => C.objects.get(s)!).filter(Boolean);
  const depth = GRAN_DEPTH[sys.granularity] ?? 5;
  const sub: Cat = { objects: new Map([...objects, ...stubs].map((o) => [o.id, o])), mors };
  return {
    system: sys,
    objects,
    stubs,
    mors,
    q: quotient(sub, byTier(depth), (m) => m.layer === 'flow'),
  };
}
