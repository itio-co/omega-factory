/**
 * Placement of stations on a Floor Plan, pure and generic (no content): the player moves a station on the grid
 * and changes how many machines a station group holds. Positions are the only per-station state; machines of a
 * group are counted, never tracked one by one (a statistical group, decision 8). Edits are Scenario state
 * overrides on top of the model: the model itself is never touched.
 */
import type { Model } from './load';
import {
  isGate,
  layoutIssues,
  portOf,
  portPoint,
  sectionRect,
  type Belt,
  type Layout,
  type Machine,
} from './layoutRules';
import { applyOverrides, type ScenarioT } from './scope';
import { stripCount, withCount } from './names';
import { applyBeltEdits } from './belts';

export type Cell = [number, number];
/** Quarter turns about the vertical axis. */
export type Rot = 0 | 1 | 2 | 3;
/** A station the player placed: one more machine of a type, on its own tile. */
export type Added = { id: string; type: string; cell: Cell; rot: Rot };
/**
 * The player's changes to one Scenario (Information, saved per Scenario): absolute machine counts per group,
 * station cells and quarter turns, and the stations the player placed.
 */
export type Edits = {
  counts: Record<string, number>;
  moves: Record<string, Cell>;
  rots?: Record<string, Rot>;
  added?: Added[];
  /**
   * Belts the player drew (from > to, the item they carry), from an output port through fixed anchors to an
   * input port. Saves from before ports have no ports: the nearest free compatible ones are used.
   */
  belts?: {
    from: string;
    to: string;
    res: string;
    fromPort?: string;
    toPort?: string;
    anchors?: Cell[];
  }[];
  /** Belts the player removed, as 'from>to'. */
  cut?: string[];
};
export const NO_EDITS: Edits = { counts: {}, moves: {}, rots: {}, added: [], belts: [], cut: [] };
export const MAX_COUNT = 99;
/** A placement waiting for Accept or Reject: a new station of a type, or an existing one moved or turned. */
export type Pending =
  | { kind: 'new'; type: string; cell: Cell; rot: Rot }
  | { kind: 'move'; id: string; cell: Cell; rot: Rot };
/** The id a pending new station is checked under (never saved). */
export const GHOST_ID = 'ghost';

/** Edits read from storage, with every field present. */
export function normEdits(e: Partial<Edits> | null | undefined): Edits {
  return {
    counts: { ...(e?.counts ?? {}) },
    moves: { ...(e?.moves ?? {}) },
    rots: { ...(e?.rots ?? {}) },
    added: (e?.added ?? []).map((a) => ({ ...a, cell: [a.cell[0], a.cell[1]] as Cell })),
    belts: (e?.belts ?? []).map((b) => ({
      ...b,
      ...(b.anchors ? { anchors: b.anchors.map((a) => [a[0], a[1]] as Cell) } : {}),
    })),
    cut: [...(e?.cut ?? [])],
  };
}
const addedOf = (e: Partial<Edits>, type: string) =>
  (e.added ?? []).filter((a) => a.type === type).length;

/**
 * The count edits as Scenario overrides (applied after the Scenario's own). A placed station adds one machine to
 * its type's count, so throughput, quests and the Flame read one number. base gives a group's count before the
 * player's edits (needed when the player placed a station but did not change the group).
 */
export function editOverrides(
  e: Partial<Edits>,
  base: (id: string) => number | undefined = () => undefined,
): NonNullable<ScenarioT['overrides']> {
  const ids = new Set([...Object.keys(e.counts ?? {}), ...(e.added ?? []).map((a) => a.type)]);
  const out: NonNullable<ScenarioT['overrides']> = [];
  for (const id of ids) {
    const own = e.counts?.[id] ?? base(id);
    if (own === undefined) continue;
    out.push({ component: id, field: 'count', value: own + addedOf(e, id) });
  }
  return out;
}

/** The station turned to a quarter turn: an odd number of turns swaps its footprint. */
export function rotated(m: Machine, rot: Rot): Machine {
  const flip = Math.abs(rot - m.rot) % 2 === 1;
  return { ...m, rot, size: flip ? [m.size[1], m.size[0]] : m.size };
}

/** The ids of placed stations of a type are type~1, type~2... */
export function nextAddedId(e: Partial<Edits>, type: string) {
  let n = 1;
  while ((e.added ?? []).some((a) => a.id === type + '~' + n)) n++;
  return type + '~' + n;
}
/** The edits after Accept. */
export function withPending(e: Edits, p: Pending): Edits {
  const n = normEdits(e);
  if (p.kind === 'new')
    return {
      ...n,
      added: [...n.added!, { id: nextAddedId(n, p.type), type: p.type, cell: p.cell, rot: p.rot }],
    };
  if (n.added!.some((a) => a.id === p.id))
    return {
      ...n,
      added: n.added!.map((a) => (a.id === p.id ? { ...a, cell: p.cell, rot: p.rot } : a)),
    };
  return { ...n, moves: { ...n.moves, [p.id]: p.cell }, rots: { ...n.rots, [p.id]: p.rot } };
}
/** The edits without a placed station. */
export function withoutAdded(e: Edits, id: string): Edits {
  const n = normEdits(e);
  return { ...n, added: n.added!.filter((a) => a.id !== id) };
}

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
export function canPlace(L: Layout, id: string, cell: Cell, rot?: Rot): string | null {
  const m0 = L.machines.find((x) => x.id === id);
  if (!m0) return 'Unknown station';
  return fits(L, rot === undefined ? m0 : rotated(m0, rot), cell, id);
}
const planeOf = (L: Layout, f: Rect) =>
  L.sections.find((s) => {
    const r = sectionRect(s);
    return f.x0 >= r.x0 && f.x1 <= r.x1 && f.z0 >= r.z0 && f.z1 <= r.z1;
  });
/** Why this machine (any, also one not on the plan yet) cannot sit at a cell; self is ignored in overlaps. */
export function fits(L: Layout, m: Machine, cell: Cell, self: string): string | null {
  const id = self;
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

/**
 * The orthogonal A* on the half-cell lattice, around every solid footprint, from any of the src lattice keys to
 * any of the dst keys (open: keys on the wall that may be used, the gate cells). Each turn costs extra, so runs
 * stay straight. Returns the points with the middle of straight runs dropped.
 */
function search(L: Layout, src: number[], dst: Set<number>, open: number[]): Cell[] | null {
  const I = L.interior;
  const NX = (I.x1 - I.x0) * 2 + 1,
    NZ = (I.z1 - I.z0) * 2 + 1;
  const solids = L.machines.filter((m) => !isGate(m)).map((m) => fp(m, m.cell));
  const at = (ix: number, iz: number): Cell => [I.x0 + ix / 2, I.z0 + iz / 2];
  const free = (ix: number, iz: number) => {
    if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ) return false;
    if (open.includes(ix * NZ + iz)) return true;
    if (ix === 0 || iz === 0 || ix === NX - 1 || iz === NZ - 1) return false;
    const [x, z] = at(ix, iz);
    return !solids.some((r) => strictlyIn(x, z, r));
  };
  const edgeOk = (i1: number, j1: number, i2: number, j2: number) => {
    const x = I.x0 + (i1 + i2) / 4,
      z = I.z0 + (j1 + j2) / 4;
    return !solids.some((r) => strictlyIn(x, z, r));
  };
  // Running along a footprint edge looks like the belt is on the machine: it costs more than half a cell aside.
  const hug = (ix: number, iz: number) => {
    const [x, z] = at(ix, iz);
    return solids.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);
  };
  src = src.filter((k) => free(Math.floor(k / NZ), k % NZ));
  dst = new Set([...dst].filter((k) => free(Math.floor(k / NZ), k % NZ)));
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
      const ns = (nx * NZ + nz) * 5 + d;
      const c =
        cur.c +
        0.5 +
        (dir !== 4 && dir !== d ? 2 : 0) +
        (!dst.has(nx * NZ + nz) && hug(nx, nz) ? 1.5 : 0);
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
  return straight(pts);
}
/** Drop repeated points and the points in the middle of straight runs (a point where a run folds back stays). */
export function straight(pts: Cell[]): Cell[] {
  const p0 = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
  const mid = (a: number, b: number, c: number) => Math.min(a, c) <= b && b <= Math.max(a, c);
  return p0.filter((p, i) => {
    if (i === 0 || i === p0.length - 1) return true;
    const q = p0[i - 1],
      n = p0[i + 1];
    return !(
      (q[0] === p[0] && p[0] === n[0] && mid(q[1], p[1], n[1])) ||
      (q[1] === p[1] && p[1] === n[1] && mid(q[0], p[0], n[0]))
    );
  });
}
const keyOf = (L: Layout, [x, z]: Cell) =>
  Math.round((x - L.interior.x0) * 2) * ((L.interior.z1 - L.interior.z0) * 2 + 1) +
  Math.round((z - L.interior.z0) * 2);

/** Belt from station a to station b from any point of a's footprint edge to any point of b's (no ports). */
export function routeBelt(L: Layout, a: Machine, b: Machine): Cell[] | null {
  const ends = (m: Machine): number[] => {
    if (isGate(m)) return [keyOf(L, m.cell)];
    const f = fp(m, m.cell),
      out: number[] = [];
    for (let x = f.x0; x <= f.x1; x += 0.5)
      for (const z of [f.z0, f.z1]) out.push(keyOf(L, [x, z]));
    for (let z = f.z0 + 0.5; z < f.z1; z += 0.5)
      for (const x of [f.x0, f.x1]) out.push(keyOf(L, [x, z]));
    return out;
  };
  const gates = [a, b].filter(isGate).map((m) => keyOf(L, m.cell));
  return search(L, ends(a), new Set(ends(b)), gates);
}

/**
 * Belt through fixed points in order (an output port, the anchors, an input port), each leg routed
 * orthogonally around the footprints. Null when a leg has no path.
 */
export function routeVia(L: Layout, pts: Cell[]): Cell[] | null {
  const I = L.interior;
  const onWall = (p: Cell) => p[0] === I.x0 || p[0] === I.x1 || p[1] === I.z0 || p[1] === I.z1;
  const open = [pts[0], pts[pts.length - 1]].filter(onWall).map((p) => keyOf(L, p));
  const out: Cell[] = [pts[0]];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i],
      b = pts[i + 1];
    if (a[0] === b[0] && a[1] === b[1]) continue;
    const leg = search(L, [keyOf(L, a)], new Set([keyOf(L, b)]), open);
    if (!leg) return null;
    out.push(...leg.slice(1));
  }
  return out.length < 2 ? null : straight(out);
}

/** Anchors a station now covers are dropped (a moved station would otherwise block its own belt). */
const clearAnchors = (L: Layout, anchors: Cell[]) =>
  anchors.filter(
    ([x, z]) =>
      !L.machines.some(
        (m) =>
          !isGate(m) &&
          x > m.cell[0] &&
          x < m.cell[0] + m.size[0] &&
          z > m.cell[1] &&
          z < m.cell[1] + m.size[1],
      ),
  );

/** A belt routed from its output port through its anchors to its input port (null: no path). */
export function routePorts(L: Layout, b: Belt): Cell[] | null {
  const A = L.machines.find((m) => m.id === b.from),
    B = L.machines.find((m) => m.id === b.to);
  const pa = portOf(A, b.fromPort),
    pb = portOf(B, b.toPort);
  if (!A || !B || !pa || !pb) return null;
  return routeVia(L, [portPoint(A, pa), ...clearAnchors(L, b.anchors ?? []), portPoint(B, pb)]);
}

/** A belt re-routed after a station moved: through its ports and anchors, or edge to edge without ports. */
function reroute(L: Layout, r: Belt): Cell[] | null {
  if (r.fromPort && r.toPort) return routePorts(L, r);
  const a = L.machines.find((x) => x.id === r.from),
    b = L.machines.find((x) => x.id === r.to);
  return a && b ? routeBelt(L, a, b) : null;
}
/**
 * A port of m like pid (same direction and kind) that still has room, nearest a point; pid when none has.
 * A placed station's belts copy its type's ports; the station at the other end needs its own free one.
 */
function freeLike(
  routes: Belt[],
  m: Machine,
  pid: string | undefined,
  near: Cell,
): string | undefined {
  const p0 = portOf(m, pid);
  if (!p0) return pid;
  const use = (id: string) =>
    routes.filter(
      (r) => (r.from === m.id && r.fromPort === id) || (r.to === m.id && r.toPort === id),
    ).length;
  const d = (id: string) => {
    const q = portPoint(m, portOf(m, id)!);
    return (q[0] - near[0]) ** 2 + (q[1] - near[1]) ** 2;
  };
  const fit = (m.ports ?? [])
    .filter((p) => p.dir === p0.dir && p.kind === p0.kind && use(p.id) < p.belts)
    .sort((a, b) => d(a.id) - d(b.id));
  return fit[0]?.id ?? pid;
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
const newErrors = (before: Layout, after: Layout) => {
  const had = new Set(
    layoutIssues(before)
      .filter((i) => i.level === 'error')
      .map((i) => i.msg),
  );
  return layoutIssues(after).find((i) => i.level === 'error' && !had.has(i.msg));
};
/** Move a station to a cell: snapped to the grid, no overlaps, inside the walls; its belts are re-routed. */
export function moveStation(L: Layout, id: string, cell: Cell): MoveResult {
  return placeStation(L, id, cell);
}
/** Move and turn a station (rot = quarter turns; omitted keeps its turn). Its belts are re-routed. */
export function placeStation(L: Layout, id: string, cell: Cell, rot?: Rot): MoveResult {
  const m0 = L.machines.find((x) => x.id === id);
  if (!m0) return { ok: false, reason: 'Unknown station' };
  const m = rot === undefined ? m0 : rotated(m0, rot);
  const why = fits(L, m, cell, id);
  if (why) return { ok: false, reason: why };
  const f = fp(m, cell);
  const plane = planeOf(L, f)!;
  const L2: Layout = {
    ...L,
    machines: L.machines.map((x) =>
      x.id === id ? { ...m, cell: [cell[0], cell[1]], section: plane.id } : x,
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
    const pts = reroute(L2, r);
    if (!pts)
      return { ok: false, reason: 'No belt path to ' + byId(r.from === id ? r.to : r.from).name };
    routes.push({ ...r, pts });
  }
  const L3 = { ...L2, routes };
  const bad = newErrors(L, L3);
  return bad ? { ok: false, reason: bad.msg } : { ok: true, layout: L3 };
}

/**
 * Place a new station of a type (one more machine of it) on a free tile. It is wired like its type: a belt
 * from every station that feeds the type and to every station the type feeds, routed around the footprints.
 */
export function addStation(L: Layout, type: string, id: string, cell: Cell, rot: Rot): MoveResult {
  const t = L.machines.find((x) => x.id === type);
  if (!t) return { ok: false, reason: 'Unknown station type' };
  if (L.machines.some((x) => x.id === id)) return { ok: false, reason: 'Duplicate station ' + id };
  const m: Machine = { ...rotated(t, rot), id, name: stripCount(t.name) + ' (+1)' };
  const why = fits(L, m, cell, id);
  if (why) return { ok: false, reason: why };
  const f = fp(m, cell);
  const L2: Layout = {
    ...L,
    machines: [...L.machines, { ...m, cell: [cell[0], cell[1]], section: planeOf(L, f)!.id }],
  };
  const byId = (i: string) => L2.machines.find((x) => x.id === i)!;
  const routes = [];
  for (const r of L2.routes) {
    if (!passesThrough(r.pts, f)) {
      routes.push(r);
      continue;
    }
    const pts = reroute(L2, r);
    if (!pts) return { ok: false, reason: 'Blocks the belt to ' + byId(r.to).name };
    routes.push({ ...r, pts });
  }
  for (const r of L.routes.filter((x) => x.from === type || x.to === type)) {
    const from = r.from === type ? id : r.from,
      to = r.to === type ? id : r.to;
    const c: Cell = [cell[0] + m.size[0] / 2, cell[1] + m.size[1] / 2];
    const nb: Belt = {
      ...r,
      from,
      to,
      anchors: [],
      fromPort: from === id ? r.fromPort : freeLike(routes, byId(from), r.fromPort, c),
      toPort: to === id ? r.toPort : freeLike(routes, byId(to), r.toPort, c),
    };
    const pts = reroute({ ...L2, routes }, nb);
    if (!pts) return { ok: false, reason: 'No belt path to ' + byId(from === id ? to : from).name };
    routes.push({ ...nb, pts });
  }
  const cables = [
    ...L.cables,
    ...L.cables
      .filter((c) => c.from === type || c.to === type)
      .map((c) => ({
        ...c,
        from: c.from === type ? id : c.from,
        to: c.to === type ? id : c.to,
      })),
  ];
  const L3 = { ...L2, routes, cables };
  const bad = newErrors(L, L3);
  return bad ? { ok: false, reason: bad.msg } : { ok: true, layout: L3 };
}
/** Check a pending placement against the plan as it is (the ghost is green when this is ok). */
export const tryPending = (L: Layout, p: Pending): MoveResult =>
  p.kind === 'new'
    ? addStation(L, p.type, GHOST_ID, p.cell, p.rot)
    : placeStation(L, p.id, p.cell, p.rot);

const scaleRate = (rate: string, from: number, to: number) => {
  const x = /^([0-9.]+)\s*\/\s*s$/.exec(rate);
  return x && from > 0 ? Math.round(parseFloat(x[1]) * (to / from) * 1e4) / 1e4 + '/s' : rate;
};

/** The Floor Plan the player sees: the model's layout with the effective counts in labels and the moves applied. */
export function layoutWith(
  model: Model,
  scenario: ScenarioT | undefined,
  edits: Partial<Edits> = {},
): Layout {
  const eff = scenario ? applyOverrides(model, scenario) : model;
  // The scenario's count already includes the placed stations; the group's own label shows the rest.
  const ownCount = (id: string) => {
    const c = eff.factory.components.find((x) => x.id === id)?.count;
    return c === undefined ? undefined : c - addedOf(edits, id);
  };
  let L: Layout = {
    ...model.layout,
    machines: model.layout.machines.map((m) => {
      const c0 = model.factory.components.find((x) => x.id === m.id);
      const own = ownCount(m.id);
      if (own === undefined) return m;
      return {
        ...m,
        name: withCount(m.name, own),
        rate: scaleRate(m.rate, c0?.count ?? own, own),
      };
    }),
  };
  const e = normEdits(edits);
  for (const id of new Set([...Object.keys(e.moves), ...Object.keys(e.rots!)])) {
    const cur = L.machines.find((x) => x.id === id);
    if (!cur) continue;
    const r = placeStation(L, id, e.moves[id] ?? cur.cell, e.rots![id]);
    if (r.ok) L = r.layout;
  }
  for (const a of e.added!) {
    const r = addStation(L, a.type, a.id, a.cell, a.rot);
    if (!r.ok) continue;
    const group = r.layout.machines.find((x) => x.id === a.type)!;
    const own = ownCount(a.type);
    L = {
      ...r.layout,
      machines: r.layout.machines.map((x) =>
        x.id === a.id && own ? { ...x, rate: scaleRate(group.rate, own, 1) } : x,
      ),
    };
  }
  return applyBeltEdits(L, model, e);
}
