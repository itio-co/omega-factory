/**
 * Origin and destination, Inner vs Outer. Flows store their actual endpoints (a producer/consumer node or a
 * Void endpoint); whether an end is inner or outer is DERIVED relative to the System being viewed, because
 * Systems nest: a flow can be inner to Thailand but outer to the receiving factory. YAML may override it.
 */
import { inBoundary, type Cat, type Mor, type Obj, type Side } from './category';
import type { SystemT } from './schema';

type Boundary = Pick<SystemT, 'boundary'>;
const sideOf = (sys: Boundary, o: Obj | undefined): Side =>
  o && o.type !== 'void' && inBoundary(sys, o) ? 'inner' : 'outer';

/** Inner/outer of both ends of a flow, relative to a System (explicit overrides win). */
export function sides(C: Cat, m: Mor, sys: Boundary): { origin: Side; destination: Side } {
  return {
    origin: m.origin ?? sideOf(sys, C.objects.get(m.from)),
    destination: m.destination ?? sideOf(sys, C.objects.get(m.to)),
  };
}
/** How a flow looks from inside a System: made in-house, imported, exported, passing through, or outside it. */
export type FlowClass = 'internal' | 'imported' | 'exported' | 'through' | 'external';
export function classify(C: Cat, m: Mor, sys: Boundary): FlowClass {
  const s = sides(C, m, sys);
  if (s.origin === 'inner' && s.destination === 'inner') return 'internal';
  if (s.origin === 'outer' && s.destination === 'inner') return 'imported';
  if (s.origin === 'inner' && s.destination === 'outer') return 'exported';
  return 'external';
}
/** Colour role for the board and map: in-house vs imported vs exported. */
export const COLOUR_ROLE: Record<FlowClass, string> = {
  internal: 'inhouse',
  imported: 'imported',
  exported: 'exported',
  through: 'through',
  external: 'muted',
};

/**
 * KPIs per item over the flows consumed inside the System: import dependency share = imported / all inflow
 * into inner consumers; local content = 1 - import share.
 */
export function importShare(
  C: Cat,
  sys: Boundary,
  keep: (m: Mor) => boolean = (m) => m.layer === 'flow' && m.root === 'matter',
) {
  const per = new Map<string, { imported: number; total: number }>();
  for (const m of C.mors) {
    if (!keep(m)) continue;
    const s = sides(C, m, sys);
    if (s.destination !== 'inner') continue;
    const e = per.get(m.cargo) ?? { imported: 0, total: 0 };
    e.total += m.rate;
    if (s.origin === 'outer') e.imported += m.rate;
    per.set(m.cargo, e);
  }
  const all = [...per.values()].reduce(
    (a, e) => ({ imported: a.imported + e.imported, total: a.total + e.total }),
    { imported: 0, total: 0 },
  );
  const share = (e: { imported: number; total: number }) => (e.total ? e.imported / e.total : 0);
  return {
    byItem: new Map(
      [...per].map(([k, e]) => [k, { importShare: share(e), localContent: 1 - share(e) }]),
    ),
    importShare: share(all),
    localContent: 1 - share(all),
  };
}

/** One hop of a provenance trace: the flow, and whether its origin is inner or outer to the System. */
export type Hop = { mor: string; from: string; to: string; cargo: string; origin: Side };
/**
 * Lot provenance: walk the flows back from an object to its sources (objects with no inflow, or the Void),
 * classifying each hop relative to the System. Returns every path, source first.
 */
export function traceBack(
  C: Cat,
  at: string,
  sys: Boundary,
  keep: (m: Mor) => boolean = (m) => m.layer === 'flow' && m.root === 'matter',
): Hop[][] {
  const out: Hop[][] = [];
  const walk = (id: string, path: Hop[], seen: Set<string>) => {
    const ins = C.mors.filter((m) => keep(m) && m.to === id && !seen.has(m.from));
    if (!ins.length) {
      if (path.length) out.push([...path].reverse());
      return;
    }
    for (const m of ins) {
      const hop: Hop = {
        mor: m.id,
        from: m.from,
        to: m.to,
        cargo: m.cargo,
        origin: sides(C, m, sys).origin,
      };
      walk(m.from, [...path, hop], new Set([...seen, id]));
    }
  };
  walk(at, [], new Set());
  return out;
}
