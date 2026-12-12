/**
 * Factory floor layout for the 3D board demo. Pure data, no three.js, so it is unit tested.
 * Units are grid cells (1 cell = 1 world unit). Grid lines sit on integers.
 * The floor is several grid planes (sections); every item snaps to its own plane's cells,
 * and conveyors run orthogonally along grid lines, crossing between planes through the corridors.
 */
export const CELL = 1;
/** Walled interior, inclusive of the wall lines. */
export const INTERIOR = { x0: -8, x1: 8, z0: -6, z1: 6 };
/** The only two openings in the wall: [x, zFrom, zTo]. */
export const GATE_SPAN = { inlet: { x: -8, z0: -1, z1: 1 }, outlet: { x: 8, z0: -1, z1: 1 } };

export type Section = {
  id: string;
  name: string;
  origin: [number, number]; // cell corner (x, z)
  size: [number, number]; // cells (w, d)
  cell: number;
  elev: number; // small elevation step so planes read as separate tiles
  tint: 'planeA' | 'planeB' | 'planeC';
};
export const SECTIONS: Section[] = [
  {
    id: 'smelting',
    name: 'Smelting',
    origin: [-7, -5],
    size: [4, 10],
    cell: CELL,
    elev: 0,
    tint: 'planeA',
  },
  {
    id: 'pressing',
    name: 'Pressing',
    origin: [-2, -5],
    size: [4, 10],
    cell: CELL,
    elev: 0.04,
    tint: 'planeB',
  },
  {
    id: 'assembly',
    name: 'Assembly',
    origin: [3, -5],
    size: [4, 10],
    cell: CELL,
    elev: 0.08,
    tint: 'planeC',
  },
];

export type Kind = 'import' | 'smelter' | 'press' | 'assembler' | 'export';
export type Machine = {
  id: string;
  kind: Kind;
  name: string;
  section: string | null; // gates sit in the wall, not on a plane
  cell: [number, number]; // footprint corner (cells); for gates the centre on the wall line
  size: [number, number]; // footprint in cells
  rot: 0 | 1 | 2 | 3; // 90° steps
  input: string | null;
  output: string | null;
  rate: string;
  note: string;
};
export const MACHINES: Machine[] = [
  {
    id: 'in',
    kind: 'import',
    name: 'Inlet',
    section: null,
    cell: [-8, 0],
    size: [1, 2],
    rot: 1,
    input: 'ore',
    output: 'ore',
    rate: '2.4/s',
    note: 'Raw materials enter here, then fan out to the machines.',
  },
  {
    id: 'sm',
    kind: 'smelter',
    name: 'Smelter',
    section: 'smelting',
    cell: [-6, -3],
    size: [2, 2],
    rot: 0,
    input: 'ore',
    output: 'ingot',
    rate: '1.2/s',
    note: 'Melts 2 ore into 1 ingot.',
  },
  {
    id: 'pr',
    kind: 'press',
    name: 'Press',
    section: 'pressing',
    cell: [-1, 1],
    size: [2, 2],
    rot: 0,
    input: 'ingot',
    output: 'plate',
    rate: '1.1/s',
    note: 'Presses ingots into plates.',
  },
  {
    id: 'as',
    kind: 'assembler',
    name: 'Assembler',
    section: 'assembly',
    cell: [4, -3],
    size: [2, 2],
    rot: 0,
    input: 'plate',
    output: 'frame',
    rate: '0.5/s',
    note: 'Builds frames from plates.',
  },
  {
    id: 'out',
    kind: 'export',
    name: 'Outlet',
    section: null,
    cell: [8, 0],
    size: [1, 2],
    rot: 1,
    input: 'frame',
    output: 'frame',
    rate: '0.5/s',
    note: 'Finished goods leave here.',
  },
];
export const isGate = (m: Machine) => m.section === null;
export const center = (m: Machine): [number, number] =>
  isGate(m) ? [m.cell[0], m.cell[1]] : [m.cell[0] + m.size[0] / 2, m.cell[1] + m.size[1] / 2];

/** Conveyors: waypoints on grid lines, orthogonal only. Gates are the first/last points. */
export const ROUTES: { from: string; to: string; res: string; pts: [number, number][] }[] = [
  {
    from: 'in',
    to: 'sm',
    res: 'ore',
    pts: [
      [-8, 0],
      [-5, 0],
      [-5, -1],
    ],
  },
  {
    from: 'in',
    to: 'pr',
    res: 'ore',
    pts: [
      [-8, 0],
      [-1, 0],
      [-1, 2],
    ],
  },
  {
    from: 'sm',
    to: 'pr',
    res: 'ingot',
    pts: [
      [-4, -2],
      [0, -2],
      [0, 1],
    ],
  },
  {
    from: 'pr',
    to: 'as',
    res: 'plate',
    pts: [
      [1, 2],
      [5, 2],
      [5, -1],
    ],
  },
  {
    from: 'as',
    to: 'out',
    res: 'frame',
    pts: [
      [6, -2],
      [7, -2],
      [7, 0],
      [8, 0],
    ],
  },
];
/** Props (1x1 crates) snapped to cells: [section, cellX, cellZ]. */
export const CRATES: [string, number, number][] = [
  ['assembly', 4, 3],
  ['assembly', 5, 3],
  ['assembly', 4, 4],
];

export const sectionById = (id: string | null) => SECTIONS.find((s) => s.id === id);
export const sectionRect = (s: Section) => ({
  x0: s.origin[0],
  z0: s.origin[1],
  x1: s.origin[0] + s.size[0] * s.cell,
  z1: s.origin[1] + s.size[1] * s.cell,
});
export const sectionAt = (x: number, z: number) =>
  SECTIONS.find((s) => {
    const r = sectionRect(s);
    return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
  });
/** Connection points: where a conveyor crosses from one plane to the next (centre of the corridor). */
export function crossings(pts: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i],
      [bx, bz] = pts[i + 1];
    const n = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 2;
    let prev = sectionAt(ax, az)?.id ?? null;
    for (let k = 1; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n,
        z = az + ((bz - az) * k) / n;
      const cur = sectionAt(x, z)?.id ?? null;
      if (prev && !cur) out.push([x, z]);
      if (!prev && cur) out.push([x, z]);
      prev = cur;
    }
  }
  return out;
}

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

/** Returns a list of rule violations (empty when the layout is valid). */
export function validateLayout(): string[] {
  const errs: string[] = [];
  const I = INTERIOR;
  for (const s of SECTIONS) {
    const r = sectionRect(s);
    if (![...s.origin, ...s.size].every(isInt))
      errs.push('section ' + s.id + ' not on integer cells');
    if (r.x0 <= I.x0 || r.x1 >= I.x1 || r.z0 <= I.z0 || r.z1 >= I.z1)
      errs.push('section ' + s.id + ' touches or leaves the wall');
  }
  for (const a of SECTIONS)
    for (const b of SECTIONS) {
      if (a.id >= b.id) continue;
      const A = sectionRect(a),
        B = sectionRect(b);
      if (A.x0 < B.x1 && B.x0 < A.x1 && A.z0 < B.z1 && B.z0 < A.z1)
        errs.push('sections ' + a.id + ' and ' + b.id + ' overlap');
    }
  const solid = MACHINES.filter((m) => !isGate(m));
  for (const m of MACHINES) {
    if (![...m.cell, ...m.size].every(isInt)) errs.push(m.id + ' not on integer cells');
    if (isGate(m)) {
      const wall = m.id === 'in' ? GATE_SPAN.inlet : GATE_SPAN.outlet;
      if (m.cell[0] !== wall.x || m.cell[1] !== (wall.z0 + wall.z1) / 2)
        errs.push(m.id + ' not centred on its wall opening');
      continue;
    }
    const s = sectionById(m.section);
    if (!s) {
      errs.push(m.id + ' has no section');
      continue;
    }
    const r = sectionRect(s),
      f = footprint(m);
    if (f.x0 < r.x0 || f.x1 > r.x1 || f.z0 < r.z0 || f.z1 > r.z1)
      errs.push(m.id + ' leaves its plane');
  }
  for (const a of solid)
    for (const b of solid) {
      if (a.id >= b.id) continue;
      const A = footprint(a),
        B = footprint(b);
      if (A.x0 < B.x1 && B.x0 < A.x1 && A.z0 < B.z1 && B.z0 < A.z1)
        errs.push(a.id + ' overlaps ' + b.id);
    }
  for (const c of CRATES) {
    const s = sectionById(c[0]);
    if (!s || !isInt(c[1]) || !isInt(c[2])) {
      errs.push('crate off grid');
      continue;
    }
    const r = sectionRect(s);
    if (c[1] < r.x0 || c[1] + 1 > r.x1 || c[2] < r.z0 || c[2] + 1 > r.z1)
      errs.push('crate leaves its plane');
    for (const m of solid) {
      const f = footprint(m);
      if (c[1] < f.x1 && f.x0 < c[1] + 1 && c[2] < f.z1 && f.z0 < c[2] + 1)
        errs.push('crate overlaps ' + m.id);
    }
  }
  for (const rt of ROUTES) {
    const tag = rt.from + '->' + rt.to;
    const A = MACHINES.find((m) => m.id === rt.from),
      B = MACHINES.find((m) => m.id === rt.to);
    if (!A || !B) {
      errs.push(tag + ' unknown machine');
      continue;
    }
    rt.pts.forEach(([x, z], i) => {
      if (!isInt(x) || !isInt(z)) errs.push(tag + ' point off grid');
      if (x < I.x0 || x > I.x1 || z < I.z0 || z > I.z1) errs.push(tag + ' leaves the interior');
      const onWall = Math.abs(x) === 8;
      const gate = i === 0 ? A : i === rt.pts.length - 1 ? B : null;
      if (onWall && !(gate && isGate(gate) && z === 0))
        errs.push(tag + ' touches the wall outside a gate');
      if (i > 0 && rt.pts[i - 1][0] !== x && rt.pts[i - 1][1] !== z)
        errs.push(tag + ' has a diagonal segment');
    });
    const ends: [Machine, [number, number]][] = [
      [A, rt.pts[0]],
      [B, rt.pts[rt.pts.length - 1]],
    ];
    for (const [m, [x, z]] of ends) {
      if (isGate(m)) {
        if (x !== m.cell[0] || z !== m.cell[1])
          errs.push(tag + ' does not start/end at the gate centre');
        continue;
      }
      const f = footprint(m);
      const onEdge =
        x >= f.x0 &&
        x <= f.x1 &&
        z >= f.z0 &&
        z <= f.z1 &&
        (x === f.x0 || x === f.x1 || z === f.z0 || z === f.z1);
      if (!onEdge) errs.push(tag + ' end is not on ' + m.id + ' footprint edge');
    }
    for (let i = 0; i + 1 < rt.pts.length; i++) {
      const [ax, az] = rt.pts[i],
        [bx, bz] = rt.pts[i + 1];
      const n = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 4;
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n,
          z = az + ((bz - az) * k) / n;
        for (const m of solid)
          if (inside(x, z, footprint(m))) errs.push(tag + ' passes through ' + m.id);
      }
    }
  }
  return errs;
}
