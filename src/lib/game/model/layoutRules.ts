/**
 * Board layout rules, pure: grid snapping, no overlaps, only the factory's interface (Unload/Load Port)
 * crosses the wall, orthogonal belts on grid lines, storage near its port. Used by the YAML validator and tests.
 */
import type { FactoryT } from './schema';

export type Section = {
  id: string;
  name: string;
  origin: [number, number];
  size: [number, number];
  cell: number;
  elev: number;
  tint: 'planeA' | 'planeB' | 'planeC';
};
export type Kind =
  'import' | 'storage' | 'buffer' | 'smelter' | 'press' | 'assembler' | 'export' | 'power';
export type Machine = {
  id: string;
  kind: Kind;
  name: string;
  section: string | null;
  cell: [number, number];
  size: [number, number];
  rot: 0 | 1 | 2 | 3;
  gate?: 'inlet' | 'outlet';
  input: string | null;
  output: string | null;
  rate: string;
  note: string;
  /** The docks belts attach to, from the model kind's ports (YAML `models:`). */
  ports?: Port[];
};
export type Side = 'north' | 'east' | 'south' | 'west';
export type Port = {
  id: string;
  dir: 'in' | 'out';
  side?: Side;
  at: number;
  kind?: string;
  belts: number;
};
/**
 * A belt: from an output port of `from` through the anchors in order to an input port of `to`; pts is the
 * routed polyline (orthogonal, on the half-cell lattice).
 */
export type Belt = {
  from: string;
  to: string;
  res: string;
  pts: [number, number][];
  fromPort?: string;
  toPort?: string;
  anchors?: [number, number][];
};
export type Cable = { from: string; to: string; res: string };
export type Stock = { id: string; item: string; cap: number; slots: number; levels: number };
export type Layout = {
  interior: { x0: number; x1: number; z0: number; z1: number };
  sections: Section[];
  machines: Machine[];
  routes: Belt[];
  cables: Cable[];
  crates: [string, number, number][];
  stocks: Stock[];
  flow: string[];
};
export type Issue = { msg: string; path: (string | number)[]; level: 'error' | 'warning' };

/** Matter flows with a path are belts; flows of other kinds (energy) are cables drawn overhead. */
export function layoutOf(f: FactoryT, isMatter: (cargo: string) => boolean): Layout {
  return {
    interior: f.interior,
    sections: f.sections.map(
      (s) => ({ ...s, origin: [...s.origin], size: [...s.size] }) as Section,
    ),
    machines: f.components.map((c) => ({
      id: c.id,
      kind: c.model as Kind,
      name: c.name,
      section: c.gate ? null : (c.section ?? null),
      cell: [c.cell[0], c.cell[1]],
      size: [c.size[0], c.size[1]],
      rot: c.rot,
      ...(c.gate ? { gate: c.gate } : {}),
      input: c.input,
      output: c.output,
      rate: c.rate,
      note: c.note,
    })),
    routes: f.flows
      // flows to or from the Void cross the boundary and have no belt on the board
      .filter(
        (fl) =>
          isMatter(fl.cargo) &&
          f.components.some((c) => c.id === fl.from) &&
          f.components.some((c) => c.id === fl.to),
      )
      .map((fl) => ({
        from: fl.from,
        to: fl.to,
        res: fl.cargo,
        pts: (fl.path ?? []).map((p) => [p[0], p[1]] as [number, number]),
        ...(fl.fromPort ? { fromPort: fl.fromPort } : {}),
        ...(fl.toPort ? { toPort: fl.toPort } : {}),
        // A path written before ports only picks the ports nearest its ends; anchors are explicit.
        anchors: (fl.anchors ?? []).map((p) => [p[0], p[1]] as [number, number]),
      })),
    cables: f.flows
      .filter((fl) => !isMatter(fl.cargo))
      .map((fl) => ({ from: fl.from, to: fl.to, res: fl.cargo })),
    crates: f.props.map((p) => [p.section, p.cell[0], p.cell[1]]),
    stocks: f.components
      .filter((c) => c.stock)
      .map((c) => ({
        id: c.id,
        item: c.stock!.item,
        cap: c.stock!.cap,
        slots: c.stock!.slots,
        levels: c.stock!.levels,
      })),
    flow: f.chain,
  };
}

export const isGate = (m: Machine) => m.section === null;
const SIDES: Side[] = ['north', 'east', 'south', 'west'];
/** The side a port faces with its machine turned (rot quarter turns clockwise). */
export const portSide = (m: Machine, p: Port): Side | null =>
  p.side ? SIDES[(SIDES.indexOf(p.side) + m.rot) % 4] : null;
/**
 * Where a port sits on the grid: on the footprint edge, `at` of the way clockwise along its side, snapped to
 * the half cell. Wall ports (no side, or any port of a gate) sit at the gate cell.
 */
export function portPoint(m: Machine, p: Port): [number, number] {
  const side = portSide(m, p);
  if (!side || isGate(m)) return [m.cell[0], m.cell[1]];
  const [x0, z0] = m.cell,
    x1 = x0 + m.size[0],
    z1 = z0 + m.size[1];
  const h = (v: number) => Math.round(v * 2) / 2 + 0;
  const t = p.at;
  if (side === 'north') return [h(x0 + t * (x1 - x0)), z0];
  if (side === 'east') return [x1, h(z0 + t * (z1 - z0))];
  if (side === 'south') return [h(x1 - t * (x1 - x0)), z1];
  return [x0, h(z1 - t * (z1 - z0))];
}
export const portOf = (m: Machine | undefined, id: string | undefined) =>
  id ? m?.ports?.find((p) => p.id === id) : undefined;
export const sectionRect = (s: Section) => ({
  x0: s.origin[0],
  z0: s.origin[1],
  x1: s.origin[0] + s.size[0] * s.cell,
  z1: s.origin[1] + s.size[1] * s.cell,
});
const isInt = (n: number) => Number.isInteger(n);
const footprint = (m: Machine) => ({
  x0: m.cell[0],
  z0: m.cell[1],
  x1: m.cell[0] + m.size[0],
  z1: m.cell[1] + m.size[1],
});
const inside = (
  x: number,
  z: number,
  r: { x0: number; x1: number; z0: number; z1: number },
  eps = 1e-9,
) => x > r.x0 + eps && x < r.x1 - eps && z > r.z0 + eps && z < r.z1 - eps;

export function layoutIssues(L: Layout): Issue[] {
  const out: Issue[] = [];
  const err = (msg: string, ...path: (string | number)[]) =>
    out.push({ msg, path: ['factory', ...path], level: 'error' });
  const I = L.interior;
  const secIdx = (id: string) => L.sections.findIndex((s) => s.id === id);
  const mIdx = (id: string) => L.machines.findIndex((m) => m.id === id);
  L.sections.forEach((s, i) => {
    const r = sectionRect(s);
    if (![...s.origin, ...s.size].every(isInt))
      err('section ' + s.id + ' not on integer cells', 'sections', i);
    if (r.x0 <= I.x0 || r.x1 >= I.x1 || r.z0 <= I.z0 || r.z1 >= I.z1)
      err('section ' + s.id + ' touches or leaves the wall', 'sections', i);
  });
  for (const a of L.sections)
    for (const b of L.sections) {
      if (a.id >= b.id) continue;
      const A = sectionRect(a),
        B = sectionRect(b);
      if (A.x0 < B.x1 && B.x0 < A.x1 && A.z0 < B.z1 && B.z0 < A.z1)
        err('sections ' + a.id + ' and ' + b.id + ' overlap', 'sections', secIdx(b.id));
    }
  const ids = new Set<string>();
  L.machines.forEach((m, i) => {
    if (ids.has(m.id)) err('duplicate component id ' + m.id, 'components', i);
    ids.add(m.id);
  });
  const solid = L.machines.filter((m) => !isGate(m));
  L.machines.forEach((m, i) => {
    if (![...m.cell, ...m.size].every(isInt))
      err(m.id + ' not on integer cells', 'components', i, 'cell');
    if (isGate(m)) {
      const x = m.gate === 'inlet' ? I.x0 : I.x1;
      if (m.cell[0] !== x)
        err(
          m.id +
            ' (' +
            m.gate +
            ') must sit on the ' +
            (m.gate === 'inlet' ? 'west' : 'east') +
            ' wall',
          'components',
          i,
          'cell',
        );
      return;
    }
    const s = L.sections.find((x) => x.id === m.section);
    if (!s)
      return err(
        m.id + ' has no section (only the Unload/Load Port sit in the wall)',
        'components',
        i,
      );
    const r = sectionRect(s),
      f = footprint(m);
    if (f.x0 < r.x0 || f.x1 > r.x1 || f.z0 < r.z0 || f.z1 > r.z1)
      err(m.id + ' leaves its plane', 'components', i, 'cell');
  });
  for (const a of solid)
    for (const b of solid) {
      if (a.id >= b.id) continue;
      const A = footprint(a),
        B = footprint(b);
      if (A.x0 < B.x1 && B.x0 < A.x1 && A.z0 < B.z1 && B.z0 < A.z1)
        err(a.id + ' overlaps ' + b.id, 'components', mIdx(b.id), 'cell');
    }
  L.crates.forEach((c, i) => {
    const s = L.sections.find((x) => x.id === c[0]);
    if (!s || !isInt(c[1]) || !isInt(c[2])) return err('crate off grid', 'props', i);
    const r = sectionRect(s);
    if (c[1] < r.x0 || c[1] + 1 > r.x1 || c[2] < r.z0 || c[2] + 1 > r.z1)
      err('crate leaves its plane', 'props', i);
    for (const m of solid) {
      const f = footprint(m);
      if (c[1] < f.x1 && f.x0 < c[1] + 1 && c[2] < f.z1 && f.z0 < c[2] + 1)
        err('crate overlaps ' + m.id, 'props', i);
    }
  });
  L.routes.forEach((rt, ri) => {
    const tag = rt.from + '->' + rt.to;
    const p = (...rest: (string | number)[]) => ['flows', ri, ...rest];
    const A = L.machines.find((m) => m.id === rt.from),
      B = L.machines.find((m) => m.id === rt.to);
    if (!A || !B) return err(tag + ' unknown component', ...p());
    if (rt.pts.length < 2) return err(tag + ' needs a belt path of at least 2 grid points', ...p());
    rt.pts.forEach(([x, z], i) => {
      if (!Number.isInteger(x * 2) || !Number.isInteger(z * 2))
        err(tag + ' point off grid', ...p('path', i));
      if (x < I.x0 || x > I.x1 || z < I.z0 || z > I.z1)
        err(tag + ' leaves the interior', ...p('path', i));
      const onWall = x === I.x0 || x === I.x1 || z === I.z0 || z === I.z1;
      const gate = i === 0 ? A : i === rt.pts.length - 1 ? B : null;
      if (onWall && !(gate && isGate(gate) && z === gate.cell[1]))
        err(tag + ' crosses the wall outside the Unload/Load Port', ...p('path', i));
      if (i > 0 && rt.pts[i - 1][0] !== x && rt.pts[i - 1][1] !== z)
        err(tag + ' has a diagonal segment', ...p('path', i));
    });
    const ends: [Machine, [number, number]][] = [
      [A, rt.pts[0]],
      [B, rt.pts[rt.pts.length - 1]],
    ];
    const dirs = [
      [A, rt.fromPort, 'out', rt.pts[0]],
      [B, rt.toPort, 'in', rt.pts[rt.pts.length - 1]],
    ] as const;
    for (const [m, pid, dir, [x, z]] of dirs) {
      if (!pid) continue;
      const port = portOf(m, pid);
      if (!port)
        err(tag + ': ' + m.id + ' has no port ' + pid, ...p(dir === 'out' ? 'fromPort' : 'toPort'));
      else if (port.dir !== dir)
        err(tag + ': port ' + pid + ' of ' + m.id + ' is an ' + port.dir + 'put', ...p());
      else {
        const [px, pz] = portPoint(m, port);
        if (px !== x || pz !== z)
          err(
            tag + ' does not ' + (dir === 'out' ? 'start' : 'end') + ' at port ' + pid,
            ...p('path'),
          );
      }
    }
    for (const [m, [x, z]] of ends) {
      if (isGate(m)) {
        if (x !== m.cell[0] || z !== m.cell[1])
          err(tag + ' does not start/end at the port centre', ...p('path'));
        continue;
      }
      const f = footprint(m);
      const onEdge =
        x >= f.x0 &&
        x <= f.x1 &&
        z >= f.z0 &&
        z <= f.z1 &&
        (x === f.x0 || x === f.x1 || z === f.z0 || z === f.z1);
      if (!onEdge) err(tag + ' end is not on ' + m.id + ' footprint edge', ...p('path'));
    }
    for (let i = 0; i + 1 < rt.pts.length; i++) {
      const [ax, az] = rt.pts[i],
        [bx, bz] = rt.pts[i + 1];
      const n = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 4;
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n,
          z = az + ((bz - az) * k) / n;
        for (const m of solid)
          if (inside(x, z, footprint(m))) err(tag + ' passes through ' + m.id, ...p('path', i));
      }
    }
  });
  L.cables.forEach((c, i) => {
    if (!L.machines.some((m) => m.id === c.to))
      err('cable to unknown component ' + c.to, 'flows', L.routes.length + i);
  });
  for (let i = 0; i + 1 < L.flow.length; i++) {
    const a = L.flow[i],
      b = L.flow[i + 1];
    if (!L.routes.some((r) => r.from === a && r.to === b))
      err('chain step missing a belt ' + a + '->' + b, 'chain', i);
  }
  const gates = L.machines.filter(isGate);
  if (gates.map((g) => g.gate).join() !== 'inlet,outlet')
    err('a factory has exactly one Unload Port (inlet) then one Load Port (outlet)', 'components');
  L.stocks.forEach((st) => {
    const i = mIdx(st.id);
    const m = L.machines[i];
    if (!m || (m.kind !== 'storage' && m.kind !== 'buffer'))
      err(st.id + ' has stock but is not storage', 'components', i);
    else if (m.size[0] * m.size[1] < st.slots)
      err(st.id + ' has more slots than cells', 'components', i, 'stock');
  });
  // Storage fed by the inlet sits near it; storage feeding the outlet sits near it.
  for (const r of L.routes) {
    const A = L.machines.find((m) => m.id === r.from),
      B = L.machines.find((m) => m.id === r.to);
    if (A?.gate === 'inlet' && B && !isGate(B) && B.cell[0] - I.x0 > 2)
      out.push({
        msg: B.id + ' is far from the Unload Port',
        path: ['factory', 'components', mIdx(B.id)],
        level: 'warning',
      });
    if (B?.gate === 'outlet' && A && !isGate(A) && I.x1 - (A.cell[0] + A.size[0]) > 2)
      out.push({
        msg: A.id + ' is far from the Load Port',
        path: ['factory', 'components', mIdx(A.id)],
        level: 'warning',
      });
  }
  return out;
}

/** Board crossings: where a belt crosses from one plane into a corridor or back. */
export function crossingsIn(sections: Section[], pts: [number, number][]): [number, number][] {
  const at = (x: number, z: number) =>
    sections.find((s) => {
      const r = sectionRect(s);
      return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
    });
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i],
      [bx, bz] = pts[i + 1];
    const n = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 2;
    let prev = at(ax, az)?.id ?? null;
    for (let k = 1; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n,
        z = az + ((bz - az) * k) / n;
      const cur = at(x, z)?.id ?? null;
      if ((prev && !cur) || (!prev && cur)) out.push([x, z]);
      prev = cur;
    }
  }
  return out;
}
