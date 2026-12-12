/**
 * Placement of stations on a Floor Plan, pure and generic (no content): the player moves a station on the grid
 * and changes how many machines a station group holds. Positions are the only per-station state; machines of a
 * group are counted, never tracked one by one (a statistical group, decision 8). Edits are Scenario state
 * overrides on top of the model: the model itself is never touched.
 */
import type { Model } from './load';
import { isGate, layoutIssues, sectionRect, type Layout, type Machine } from './layoutRules';
import { applyOverrides, type ScenarioT } from './scope';
import { withCount } from './names';

export type Cell = [number, number];
/** The player's changes to one Scenario: absolute machine counts per group, and station cells. */
export type Edits = { counts: Record<string, number>; moves: Record<string, Cell> };
export const NO_EDITS: Edits = { counts: {}, moves: {} };
export const MAX_COUNT = 99;

/** The count edits as Scenario overrides (applied after the Scenario's own). */
export const editOverrides = (e: Edits): NonNullable<ScenarioT['overrides']> =>
  Object.entries(e.counts).map(([component, value]) => ({ component, field: 'count', value }));

const fp = (m: Pick<Machine, 'size'>, cell: Cell) => ({
  x0: cell[0],
  z0: cell[1],
  x1: cell[0] + m.size[0],
  z1: cell[1] + m.size[1],
});
type Rect = ReturnType<typeof fp>;
const hits = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
const strictlyIn = (x: number, z: number, r: Rect) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

/** Why a station cannot sit at a cell (null = it can): on the grid, wholly on one floor plane, no overlaps. */
export function canPlace(L: Layout, id: string, cell: Cell): string | null {
  const m = L.machines.find((x) => x.id === id);
  if (!m) return 'Unknown station';
  if (isGate(m)) return 'Ports stay in the wall';
  if (!cell.every(Number.isInteger)) return 'Off the grid';
  const f = fp(m, cell);
  const plane = L.sections.find((s) => {
    const r = sectionRect(s);
    return f.x0 >= r.x0 && f.x1 <= r.x1 && f.z0 >= r.z0 && f.z1 <= r.z1;
  });
  if (!plane) return 'Outside the floor planes';
  for (const o of L.machines)
    if (o.id !== id && !isGate(o) && hits(f, fp(o, o.cell))) return 'Occupied by ' + o.name;
  for (const [, x, z] of L.crates)
    if (hits(f, { x0: x, z0: z, x1: x + 1, z1: z + 1 })) return 'A crate is in the way';
  return null;
}

/** The nearest cell (anchor) at which a station could sit, or null. Used to snap a drag. */
export function nearestFree(L: Layout, id: string, want: Cell): Cell | null {
  let best: Cell | null = null,
    top = Infinity;
  const m = L.machines.find((x) => x.id === id);
  if (!m) return null;
  for (const s of L.sections) {
    const r = sectionRect(s);
    for (let x = r.x0; x + m.size[0] <= r.x1; x++)
      for (let z = r.z0; z + m.size[1] <= r.z1; z++) {
        const d = (x - want[0]) ** 2 + (z - want[1]) ** 2;
        if (d < top && canPlace(L, id, [x, z]) === null) {
          top = d;
          best = [x, z];
        }
      }
  }
  return best;
}

// ---------- belts follow: orthogonal re-routing on the half-cell lattice ----------
type Node = { k: number; c: number };
class Heap {
  private a: Node[] = [];
  push(n: Node) {
    const a = this.a;
    a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].c <= a[i].c) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): Node | undefined {
    const a = this.a;
    if (!a.length) return undefined;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1,
          r = l + 1;
        let s = i;
        if (l < a.length && a[l].c < a[s].c) s = l;
        if (r < a.length && a[r].c < a[s].c) s = r;
        if (s === i) break;
        [a[s], a[i]] = [a[i], a[s]];
        i = s;
      }
    }
    return top;
  }
  get size() {
    return this.a.length;
  }
}

/** Belt from station a to station b, orthogonal, on the half-cell lattice, around every solid footprint. */
export function routeBelt(L: Layout, a: Machine, b: Machine): Cell[] | null {
  const I = L.interior;
  const NX = (I.x1 - I.x0) * 2 + 1,
    NZ = (I.z1 - I.z0) * 2 + 1;
  const solids = L.machines.filter((m) => !isGate(m)).map((m) => fp(m, m.cell));
  const at = (ix: number, iz: number): Cell => [I.x0 + ix / 2, I.z0 + iz / 2];
  const gateKey = (m: Machine) =>
    isGate(m) ? (m.cell[0] - I.x0) * 2 * NZ + (m.cell[1] - I.z0) * 2 : -1;
  const aGate = gateKey(a),
    bGate = gateKey(b);
  const free = (ix: number, iz: number) => {
    if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ) return false;
    const key = ix * NZ + iz;
    if (key === aGate || key === bGate) return true;
    if (ix === 0 || iz === 0 || ix === NX - 1 || iz === NZ - 1) return false;
    const [x, z] = at(ix, iz);
    return !solids.some((r) => strictlyIn(x, z, r));
  };
  const edgeOk = (i1: number, j1: number, i2: number, j2: number) => {
    const x = I.x0 + (i1 + i2) / 4,
      z = I.z0 + (j1 + j2) / 4;
    return !solids.some((r) => strictlyIn(x, z, r));
  };
  const ends = (m: Machine): number[] => {
    if (isGate(m)) return [gateKey(m)];
    const f = fp(m, m.cell),
      out: number[] = [];
    for (let x = f.x0; x <= f.x1; x += 0.5)
      for (const z of [f.z0, f.z1])
        out.push(Math.round((x - I.x0) * 2) * NZ + Math.round((z - I.z0) * 2));
    for (let z = f.z0 + 0.5; z < f.z1; z += 0.5)
      for (const x of [f.x0, f.x1])
        out.push(Math.round((x - I.x0) * 2) * NZ + Math.round((z - I.z0) * 2));
    return out.filter((k) => free(Math.floor(k / NZ), k % NZ));
  };
  const src = ends(a),
    dst = new Set(ends(b));
  if (!src.length || !dst.size) return null;
  const D = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const S = NX * NZ * 5;
  const dist = new Float64Array(S).fill(Infinity);
  const prev = new Int32Array(S).fill(-1);
  const heap = new Heap();
  for (const k of src) {
    dist[k * 5 + 4] = 0;
    heap.push({ k: k * 5 + 4, c: 0 });
  }
  let goal = -1;
  while (heap.size) {
    const cur = heap.pop()!;
    if (cur.c > dist[cur.k]) continue;
    const node = Math.floor(cur.k / 5),
      dir = cur.k % 5;
    if (dst.has(node) && !src.includes(node) && dir !== 4) {
      goal = cur.k;
      break;
    }
    const ix = Math.floor(node / NZ),
      iz = node % NZ;
    for (let d = 0; d < 4; d++) {
      const nx = ix + D[d][0],
        nz = iz + D[d][1];
      if (!free(nx, nz) || !edgeOk(ix, iz, nx, nz)) continue;
      const c = cur.c + 0.5 + (dir !== 4 && dir !== d ? 2 : 0);
      const ns = (nx * NZ + nz) * 5 + d;
      if (c < dist[ns]) {
        dist[ns] = c;
        prev[ns] = cur.k;
        heap.push({ k: ns, c });
      }
    }
  }
  if (goal < 0) return null;
  const pts: Cell[] = [];
  for (let s = goal; s >= 0; s = prev[s]) {
    const node = Math.floor(s / 5);
    pts.push(at(Math.floor(node / NZ), node % NZ));
  }
  pts.reverse();
  // Drop the points in the middle of straight runs.
  return pts.filter((p, i) => {
    if (i === 0 || i === pts.length - 1) return true;
    const q = pts[i - 1],
      n = pts[i + 1];
    return !((q[0] === p[0] && p[0] === n[0]) || (q[1] === p[1] && p[1] === n[1]));
  });
}

const passesThrough = (pts: Cell[], r: Rect) => {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i],
      [bx, bz] = pts[i + 1];
    const n = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 4;
    for (let k = 0; k <= n; k++)
      if (strictlyIn(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, r)) return true;
  }
  return false;
};

export type MoveResult = { ok: true; layout: Layout } | { ok: false; reason: string };
/** Move a station to a cell: snapped to the grid, no overlaps, inside the walls; its belts are re-routed. */
export function moveStation(L: Layout, id: string, cell: Cell): MoveResult {
  const why = canPlace(L, id, cell);
  if (why) return { ok: false, reason: why };
  const m = L.machines.find((x) => x.id === id)!;
  const f = fp(m, cell);
  const plane = L.sections.find((s) => {
    const r = sectionRect(s);
    return f.x0 >= r.x0 && f.x1 <= r.x1 && f.z0 >= r.z0 && f.z1 <= r.z1;
  })!;
  const L2: Layout = {
    ...L,
    machines: L.machines.map((x) =>
      x.id === id ? { ...x, cell: [cell[0], cell[1]], section: plane.id } : x,
    ),
  };
  const byId = (i: string) => L2.machines.find((x) => x.id === i)!;
  const routes = [];
  for (const r of L2.routes) {
    const touches = r.from === id || r.to === id;
    if (!touches && !passesThrough(r.pts, f)) {
      routes.push(r);
      continue;
    }
    const pts = routeBelt(L2, byId(r.from), byId(r.to));
    if (!pts)
      return { ok: false, reason: 'No belt path to ' + byId(r.from === id ? r.to : r.from).name };
    routes.push({ ...r, pts });
  }
  const L3 = { ...L2, routes };
  const before = new Set(
    layoutIssues(L)
      .filter((i) => i.level === 'error')
      .map((i) => i.msg),
  );
  const bad = layoutIssues(L3).find((i) => i.level === 'error' && !before.has(i.msg));
  return bad ? { ok: false, reason: bad.msg } : { ok: true, layout: L3 };
}

const scaleRate = (rate: string, from: number, to: number) => {
  const x = /^([0-9.]+)\s*\/\s*s$/.exec(rate);
  return x && from > 0 ? Math.round(parseFloat(x[1]) * (to / from) * 1e4) / 1e4 + '/s' : rate;
};

/** The Floor Plan the player sees: the model's layout with the effective counts in labels and the moves applied. */
export function layoutWith(
  model: Model,
  scenario: ScenarioT | undefined,
  moves: Record<string, Cell> = {},
): Layout {
  const eff = scenario ? applyOverrides(model, scenario) : model;
  let L: Layout = {
    ...model.layout,
    machines: model.layout.machines.map((m) => {
      const c = eff.factory.components.find((x) => x.id === m.id);
      const c0 = model.factory.components.find((x) => x.id === m.id);
      if (!c || c.count === undefined) return m;
      return {
        ...m,
        name: withCount(m.name, c.count),
        rate: scaleRate(m.rate, c0?.count ?? c.count, c.count),
      };
    }),
  };
  for (const [id, cell] of Object.entries(moves)) {
    const r = moveStation(L, id, cell);
    if (r.ok) L = r.layout;
  }
  return L;
}
