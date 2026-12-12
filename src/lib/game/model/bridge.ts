/**
 * Bridge from the running game engine (src/lib/game) to the model: the live factory as a category, with each
 * building's (M, E, I) bundle, and the model's physical rules run over it. Used only behind the factory3d flag.
 * This is Game Logic: it reads engine ground truth (read-only) and is never an Information flow. The I channel
 * it derives is the in-game data the goods carry (type, spec), which in-world actors only learn when it reaches them.
 */
import { CATALOG, RECIPES, RESOURCES, outputResource } from '../catalog';
import { routeFlowRate } from '../flow';
import type { Game, Kind, Resource } from '../types';
import { quotient, totals, type Cat, type Mor, type Obj } from './category';
import { bundleClass, deriveBundle, processIssues, type Bundle, type Phase } from './physics';

/** Physical spec of the engine's resources: phase and unit mass (kg per counted unit). */
export const ENGINE_ITEMS: Record<Resource, { phase: Phase; unitMass: number }> = {
  ore: { phase: 'solid-bulk', unitMass: 25 },
  ingot: { phase: 'solid-discrete', unitMass: 20 },
  gear: { phase: 'solid-discrete', unitMass: 36 },
  plate: { phase: 'solid-discrete', unitMass: 38 },
  wire: { phase: 'solid-discrete', unitMass: 19.5 },
  frame: { phase: 'solid-discrete', unitMass: 74 },
};
/** Power each building draws while working, kW (the E-input of its bundle). */
export const ENGINE_POWER_KW: Record<Kind, number> = {
  supplier: 0,
  customer: 0,
  import: 15,
  export: 15,
  storage: 5,
  warehouse: 20,
  smelter: 900,
  assembler: 120,
  press: 400,
  wiremill: 150,
  fabricator: 250,
};
/** Waste per recipe run is whatever mass does not reach the product (slag, scrap); it must not be negative. */
export function recipeBundle(kind: Kind): { in: Bundle; out: Bundle } | null {
  const r = RECIPES[kind];
  if (!r) return null;
  const inKg = r.amount * ENGINE_ITEMS[r.input].unitMass;
  const outKg = ENGINE_ITEMS[r.output].unitMass;
  const info = (c: string) => ({ id: c, phase: ENGINE_ITEMS[c as Resource]?.phase });
  const seconds = (r.steps * 250) / 1000;
  const inB = deriveBundle(
    {
      M: [{ cargo: r.input, q: inKg }],
      E: [{ cargo: 'power', q: ENGINE_POWER_KW[kind] * 1000 * seconds }],
      I: [],
    },
    info,
  );
  const waste = inKg - outKg;
  const outB = deriveBundle(
    {
      M: [
        { cargo: r.output, q: outKg },
        ...(waste > 0 ? [{ cargo: kind + '-waste', q: waste, waste: true }] : []),
      ],
      E: [{ cargo: 'heat', q: ENGINE_POWER_KW[kind] * 1000 * seconds * 0.9 }],
      I: [],
    },
    info,
  );
  return { in: inB, out: outB };
}

export type GameIssue = { msg: string; node?: string; level: 'error' | 'warning' };

/** The live factory as a category: buildings are objects, connections are matter flows at their measured rate. */
export function gameCategory(game: Readonly<Game>): Cat {
  const objects = new Map<string, Obj>();
  for (const n of game.definition.nodes) {
    const c = CATALOG[n.kind];
    const res = outputResource(n);
    objects.set(n.id, {
      id: n.id,
      kind: 'component',
      name: c.name,
      path: ['game', 'plane:' + c.plane, 'cat:' + c.category, n.id],
      type: n.kind,
      stage:
        res === 'ore'
          ? 'raw'
          : res === 'frame' || res === 'gear' || res === 'wire'
            ? 'finished'
            : 'wip',
    });
  }
  const mors: Mor[] = game.definition.connections.map((c) => {
    const from = game.definition.nodes.find((n) => n.id === c.from);
    const cargo = (from && outputResource(from)) || 'ore';
    return {
      id: c.id,
      from: c.from,
      to: c.to,
      kind: ENGINE_ITEMS[cargo].phase === 'solid-bulk' ? 'raw' : 'wip',
      root: 'matter',
      cargo,
      rate: routeFlowRate(game, c.id),
      layer: 'flow',
    };
  });
  return { objects, mors };
}

/** Physical rules over the live factory: recipes conserve mass, bundles nest, fan-in/out is well typed. */
export function gameIssues(game: Readonly<Game>): GameIssue[] {
  const out: GameIssue[] = [];
  const kinds = new Set(game.definition.nodes.map((n) => n.kind));
  for (const k of kinds) {
    const b = recipeBundle(k);
    if (!b) continue;
    for (const msg of processIssues({ in: b.in, out: b.out, efficiency: 1 }))
      out.push({ msg: CATALOG[k].name + ': ' + msg, level: 'error' });
    const wasteKg = b.out.M.filter((x) => x.waste).reduce((s, x) => s + x.q, 0);
    if (wasteKg < 0)
      out.push({ msg: CATALOG[k].name + ': makes matter from nothing', level: 'error' });
    for (const side of [b.in, b.out]) {
      const c = bundleClass(side);
      if (typeof c === 'object')
        out.push({ msg: CATALOG[k].name + ': ' + c.error, level: 'error' });
    }
  }
  // fan-in: different types into one building need an assembler recipe; the engine's recipes take one type
  for (const n of game.definition.nodes) {
    const ins = game.definition.connections.filter((c) => c.to === n.id);
    const types = new Set(
      ins.map((c) => {
        const f = game.definition.nodes.find((x) => x.id === c.from);
        return f ? outputResource(f) : null;
      }),
    );
    types.delete(null);
    if (types.size > 1)
      out.push({
        msg:
          CATALOG[n.kind].name +
          ' takes ' +
          [...types].map((t) => RESOURCES[t!].name).join(' and ') +
          '; only an assembler mixes types',
        node: n.id,
        level: 'warning',
      });
  }
  return out;
}

/** Totals per flow kind and the factory collapsed by plane (world / interior), for summaries. */
export function gameSummary(game: Readonly<Game>) {
  const C = gameCategory(game);
  const q = quotient(C, (o) => o.path[1]);
  return { C, totals: totals(C.mors), planes: q };
}
