import * as THREE from 'three';
import { G, Hud, Stage, clamp01, easeOutBack, part, type Palette } from './core';

type Kind = 'supplier' | 'import' | 'smelter' | 'press' | 'assembler' | 'export' | 'customer';
type Machine = {
  id: string;
  kind: Kind;
  name: string;
  x: number;
  z: number;
  input: string | null;
  output: string | null;
  rate: string;
  note: string;
};
// Sample data: a small ore → frame line, so the demo runs with no backend.
const MACHINES: Machine[] = [
  {
    id: 'sup',
    kind: 'supplier',
    name: 'Ore supplier',
    x: -10.6,
    z: 0,
    input: null,
    output: 'ore',
    rate: '2.4/s',
    note: 'Mines iron ore for 2 CR a unit.',
  },
  {
    id: 'in',
    kind: 'import',
    name: 'Inlet',
    x: -8.0,
    z: 0,
    input: 'ore',
    output: 'ore',
    rate: '2.4/s',
    note: 'Brings ore into the factory.',
  },
  {
    id: 'sm',
    kind: 'smelter',
    name: 'Smelter',
    x: -3.8,
    z: -2.9,
    input: 'ore',
    output: 'ingot',
    rate: '1.2/s',
    note: 'Melts 2 ore into 1 ingot.',
  },
  {
    id: 'pr',
    kind: 'press',
    name: 'Press',
    x: -0.2,
    z: 2.9,
    input: 'ingot',
    output: 'plate',
    rate: '1.1/s',
    note: 'Presses ingots into plates.',
  },
  {
    id: 'as',
    kind: 'assembler',
    name: 'Assembler',
    x: 3.8,
    z: -0.4,
    input: 'plate',
    output: 'frame',
    rate: '0.5/s',
    note: 'Builds frames from plates.',
  },
  {
    id: 'out',
    kind: 'export',
    name: 'Outlet',
    x: 8.0,
    z: 0,
    input: 'frame',
    output: 'frame',
    rate: '0.5/s',
    note: 'Ships frames out of the factory.',
  },
  {
    id: 'cu',
    kind: 'customer',
    name: 'Customer',
    x: 10.6,
    z: 0,
    input: 'frame',
    output: null,
    rate: '0.5/s',
    note: 'Buys frames for 110 CR each.',
  },
];
const ROUTES: [string, string, string][] = [
  ['sup', 'in', 'ore'],
  ['in', 'sm', 'ore'],
  ['in', 'pr', 'ore'],
  ['sm', 'pr', 'ingot'],
  ['pr', 'as', 'plate'],
  ['as', 'out', 'frame'],
  ['out', 'cu', 'frame'],
];
const SHORT: Record<string, string> = {
  ore: 'Ore',
  ingot: 'Ingot',
  plate: 'Plate',
  frame: 'Frame',
};

type Built = { group: THREE.Group; tick?: (t: number) => void };

function machine(kind: Kind, p: Palette): Built {
  const g = new THREE.Group();
  const add = (m: THREE.Object3D) => (g.add(m), m);
  add(part(G.rbox(2.6, 0.24, 2.6, 0.1), p.mat('slabSide'), 0, 0.12, 0));
  if (kind === 'supplier') {
    const rocks = [
      [-0.55, 0.55, 0.35, 0.55],
      [0.45, 0.48, -0.35, 0.48],
      [0.35, 0.36, 0.6, 0.36],
    ];
    for (const [x, y, z, r] of rocks) {
      const m = part(G.ico(r), p.mat('ore', { rough: 0.9 }), x, y, z);
      m.rotation.set(x * 2, z * 3, 0.3);
      add(m);
    }
    add(part(G.cyl(0.12, 0.12, 1.6), p.mat('dark'), -0.6, 1.0, -0.6));
    const head = add(part(G.rbox(0.6, 0.3, 0.6, 0.08), p.mat('accent'), -0.6, 1.85, -0.6));
    return { group: g, tick: (t) => (head.rotation.y = t * 1.6) };
  }
  if (kind === 'import' || kind === 'export') {
    const c = kind === 'import' ? 'a2' : 'accent';
    add(part(G.rbox(0.42, 1.7, 0.6, 0.12), p.mat(c), -0.75, 1.05, 0));
    add(part(G.rbox(0.42, 1.7, 0.6, 0.12), p.mat(c), 0.75, 1.05, 0));
    add(part(G.rbox(2.0, 0.42, 0.7, 0.14), p.mat(c), 0, 2.05, 0));
    const door = add(
      part(G.rbox(1.0, 1.3, 0.12, 0.05), p.mat('glass', { rough: 0.25 }), 0, 0.9, 0),
    );
    return { group: g, tick: (t) => (door.position.y = 0.9 + Math.sin(t * 2) * 0.06) };
  }
  if (kind === 'smelter') {
    add(part(G.rbox(1.9, 1.5, 1.6, 0.22), p.mat('a3'), 0, 0.99, 0));
    add(part(G.rbox(2.05, 0.22, 1.75, 0.1), p.mat('dark'), 0, 1.82, 0));
    add(part(G.cyl(0.24, 0.3, 1.5), p.mat('dark'), -0.5, 2.6, -0.35));
    const mouth = part(
      G.rbox(0.9, 0.5, 0.12, 0.08),
      p.mat('glow', { emissive: 'glow', intensity: 1.2 }),
      0,
      0.75,
      0.81,
      false,
    );
    add(mouth);
    const puffs: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const s = part(G.sphere(0.26), p.mat('light', { rough: 1 }), -0.5, 3.4, -0.35, false);
      puffs.push(s);
      add(s);
    }
    const glow = mouth.material as THREE.MeshStandardMaterial;
    return {
      group: g,
      tick: (t) => {
        glow.emissiveIntensity = 0.9 + Math.sin(t * 5) * 0.35;
        puffs.forEach((s, i) => {
          const k = (t * 0.45 + i / 3) % 1;
          s.position.y = 3.4 + k * 1.6;
          s.position.x = -0.5 + Math.sin(k * 4 + i) * 0.18;
          s.scale.setScalar(0.5 + k * 0.9);
          s.visible = k < 0.92;
        });
      },
    };
  }
  if (kind === 'press') {
    add(part(G.rbox(0.36, 2.3, 1.2, 0.12), p.mat('a1'), -0.8, 1.35, 0));
    add(part(G.rbox(0.36, 2.3, 1.2, 0.12), p.mat('a1'), 0.8, 1.35, 0));
    add(part(G.rbox(2.0, 0.4, 1.3, 0.14), p.mat('a1'), 0, 2.55, 0));
    add(part(G.rbox(1.3, 0.3, 1.1, 0.1), p.mat('metal', { metal: 0.4, rough: 0.4 }), 0, 0.4, 0));
    const ram = add(part(G.rbox(1.0, 0.36, 0.9, 0.1), p.mat('dark'), 0, 1.6, 0));
    const rod = add(
      part(G.cyl(0.14, 0.14, 1.0), p.mat('metal', { metal: 0.5, rough: 0.35 }), 0, 2.1, 0),
    );
    return {
      group: g,
      tick: (t) => {
        const k = Math.pow(Math.abs(Math.sin(t * 2.2)), 4);
        ram.position.y = 1.6 - k * 0.85;
        rod.position.y = 2.1 - k * 0.42;
      },
    };
  }
  if (kind === 'assembler') {
    add(part(G.cyl(1.0, 1.15, 0.5, 28), p.mat('dark'), 0, 0.48, 0));
    const ring = new THREE.Group();
    ring.position.y = 1.55;
    ring.add(part(G.torus(0.85, 0.16), p.mat('a2', { metal: 0.2, rough: 0.45 })));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ring.add(
        part(
          G.rbox(0.34, 0.34, 0.34, 0.08),
          p.mat(i % 2 ? 'a2' : 'accent'),
          Math.cos(a) * 0.85,
          Math.sin(a) * 0.85,
          0,
        ),
      );
    }
    add(ring);
    add(part(G.cyl(0.12, 0.12, 0.9), p.mat('metal'), 0, 0.95, 0));
    return { group: g, tick: (t) => (ring.rotation.z = t * 0.9) };
  }
  // customer shop
  add(part(G.rbox(2.0, 1.4, 1.6, 0.2), p.mat('light'), 0, 0.94, 0));
  add(part(G.rbox(2.3, 0.3, 1.9, 0.12), p.mat('accent'), 0, 1.78, 0));
  add(part(G.rbox(1.2, 0.6, 0.1, 0.05), p.mat('glass', { rough: 0.2 }), 0, 0.95, 0.81));
  const sign = add(part(G.rbox(0.8, 0.36, 0.12, 0.06), p.mat('a1'), 0, 2.2, 0.2));
  return { group: g, tick: (t) => (sign.rotation.y = Math.sin(t * 1.3) * 0.25) };
}

function decor(p: Palette, root: THREE.Group) {
  const trees: [number, number, number][] = [
    [-10.6, 5.6, 1],
    [-9.4, 5.9, 0.75],
    [10.6, -5.6, 0.9],
    [10.4, 5.4, 1.1],
  ];
  for (const [x, z, s] of trees) {
    root.add(part(G.cyl(0.12, 0.16, 0.7), p.mat('trunk'), x, 0.35 * s, z));
    const crown = part(G.sphere(0.6), p.mat('leaf', { rough: 0.9 }), x, 1.05 * s, z);
    crown.scale.setScalar(s);
    root.add(crown);
  }
  const crates: [number, number][] = [
    [5.2, 4.0],
    [5.9, 3.8],
    [5.5, 3.3],
  ];
  for (const [x, z] of crates)
    root.add(part(G.rbox(0.55, 0.55, 0.55, 0.08), p.mat('a3'), x, 0.28, z));
}

/**
 * Closed factory enclosure: a low wall on all four sides with exactly two openings.
 * The inlet (left side) is where raw materials enter; the outlet (right side) is
 * where finished goods leave. Gates sit in the openings.
 */
const BOUND = { hx: 8.0, hz: 6.0 };
const GATE_W = 2.6;
function enclosure(p: Palette, root: THREE.Group) {
  const H = 0.8,
    T = 0.32,
    { hx, hz } = BOUND,
    g = GATE_W / 2;
  const wall = (x: number, z: number, len: number, alongX: boolean) => {
    if (len <= 0.01) return;
    root.add(
      part(
        alongX ? G.rbox(len, H, T, 0.12) : G.rbox(T, H, len, 0.12),
        p.mat('light'),
        x,
        H / 2 + 0.08,
        z,
      ),
    );
    root.add(
      part(
        alongX ? G.rbox(len, 0.12, T + 0.08, 0.05) : G.rbox(T + 0.08, 0.12, len, 0.05),
        p.mat('a1'),
        x,
        H + 0.13,
        z,
        false,
      ),
    );
  };
  // Top and bottom sides (along x) are solid.
  wall(0, -hz, hx * 2 + T, true);
  wall(0, hz, hx * 2 + T, true);
  // Left side (x = -hx) has the inlet opening; right side (x = hx) has the outlet opening.
  for (const x of [-hx, hx]) {
    wall(x, (-hz - g) / 2, hz - g, false);
    wall(x, (hz + g) / 2, hz - g, false);
  }
  // Corner posts and gate posts.
  for (const [x, z] of [
    [-hx, -hz],
    [-hx, hz],
    [hx, -hz],
    [hx, hz],
    [-hx, -g],
    [-hx, g],
    [hx, -g],
    [hx, g],
  ])
    root.add(part(G.rbox(0.56, H + 0.5, 0.56, 0.14), p.mat('dark'), x, (H + 0.5) / 2 + 0.08, z));
  // Direction arrows on the ground: inward at the inlet, outward at the outlet.
  const arrow = (x: number, sign: number, role: string) => {
    const a = part(
      G.cone(0.32, 0.6),
      p.mat(role, { emissive: role, intensity: 0.4 }),
      x,
      0.16,
      0,
      false,
    );
    a.rotation.z = -sign * (Math.PI / 2);
    root.add(a);
  };
  arrow(-hx - 1.25, 1, 'a2');
  arrow(hx + 1.25, 1, 'accent');
  // Floor pads inside each gate.
  root.add(part(G.rbox(1.4, 0.04, GATE_W - 0.4, 0.02), p.mat('a2'), -hx + 0.9, 0.1, 0, false));
  root.add(part(G.rbox(1.4, 0.04, GATE_W - 0.4, 0.02), p.mat('accent'), hx - 0.9, 0.1, 0, false));
}

export function startBoard(container: HTMLElement) {
  const stage = Stage.create(container);
  if (!stage) return;
  const p = stage.palette;
  const reduced = stage.quality.reducedMotion;
  const root = stage.root;

  const slab = part(G.rbox(25, 1.0, 15, 0.45), p.mat('slab'), 0, -0.5, 0);
  root.add(slab);
  const floor = part(G.rbox(22.8, 0.12, 12.8, 0.06), p.mat('floor'), 0, 0.02, 0, false);
  root.add(floor);
  for (let i = -5; i <= 5; i++) {
    const line = part(G.rbox(0.04, 0.02, 12.4, 0.01), p.mat('grid'), i * 2, 0.09, 0, false);
    root.add(line);
  }
  decor(p, root);
  enclosure(p, root);
  stage.setExtent(25, 15);

  const ring = part(
    G.torus(1.65, 0.07),
    p.mat('ring', { emissive: 'ring', intensity: 0.6 }),
    0,
    0.16,
    0,
    false,
  );
  ring.rotation.x = Math.PI / 2;
  ring.visible = false;
  root.add(ring);

  const built = new Map<string, Built & { m: Machine; pop: number }>();
  MACHINES.forEach((m, i) => {
    const b = machine(m.kind, p);
    b.group.position.set(m.x, 0, m.z);
    if (m.kind === 'import' || m.kind === 'export') b.group.rotation.y = Math.PI / 2;
    b.group.userData.pick = { type: 'machine', id: m.id };
    b.group.scale.setScalar(reduced ? 1 : 0.001);
    root.add(b.group);
    stage.pickables.push(b.group);
    built.set(m.id, { ...b, m, pop: reduced ? 1 : -i * 0.12 });
    stage.label(b.group, m.name, p.theme.colors[m.output ?? m.input ?? 'accent'], 3.0, {
      type: 'machine',
      id: m.id,
    });
  });

  type Route = {
    id: string;
    curve: THREE.CubicBezierCurve3;
    mesh: THREE.Mesh;
    res: string;
    total: number;
  };
  const routes: Route[] = ROUTES.map(([a, b, res]) => {
    const A = built.get(a)!.m,
      B = built.get(b)!.m;
    const from = new THREE.Vector3(A.x, 0.32, A.z),
      to = new THREE.Vector3(B.x, 0.32, B.z);
    const dir = to.clone().sub(from).setY(0).normalize();
    // Routes start/end at a gate's centre, so they pass through the opening, not the wall.
    from.addScaledVector(dir, a === 'in' || a === 'out' ? 0 : 1.35);
    to.addScaledVector(dir, b === 'in' || b === 'out' ? 0 : -1.35);
    const lift = new THREE.Vector3(0, 0.55, 0);
    const curve = new THREE.CubicBezierCurve3(
      from,
      from.clone().lerp(to, 0.33).add(lift),
      from.clone().lerp(to, 0.66).add(lift),
      to,
    );
    const geo = new THREE.TubeGeometry(curve, 48, 0.12, 10, false);
    const mesh = part(geo, p.mat('route', { rough: 0.5 }), 0, 0, 0);
    mesh.userData.pick = { type: 'route', id: a + '-' + b };
    root.add(mesh);
    stage.pickables.push(mesh);
    for (const end of [from, to])
      root.add(part(G.cyl(0.22, 0.22, 0.12, 16), p.mat(res), end.x, 0.15, end.z, false));
    const total = geo.index ? geo.index.count : 0;
    if (!reduced) geo.setDrawRange(0, 0);
    return { id: a + '-' + b, curve, mesh, res, total };
  });

  const PER = 4;
  const packets = new THREE.InstancedMesh(
    G.sphere(0.19),
    new THREE.MeshStandardMaterial({
      roughness: 0.35,
      emissive: '#ffffff',
      emissiveIntensity: 0.18,
    }),
    routes.length * PER,
  );
  packets.castShadow = true;
  root.add(packets);
  const paintPackets = () => {
    routes.forEach((r, i) => {
      for (let k = 0; k < PER; k++) packets.setColorAt(i * PER + k, p.color(r.res));
    });
    if (packets.instanceColor) packets.instanceColor.needsUpdate = true;
  };
  paintPackets();
  const mtx = new THREE.Matrix4(),
    pos = new THREE.Vector3();
  let phase = 0;
  const placePackets = (show: number) => {
    routes.forEach((r, i) => {
      for (let k = 0; k < PER; k++) {
        const u = (phase * 0.35 + k / PER + i * 0.13) % 1;
        r.curve.getPointAt(u, pos);
        pos.y += 0.05;
        const s = show * (u < 0.06 ? u / 0.06 : u > 0.94 ? (1 - u) / 0.06 : 1);
        mtx.makeScale(s, s, s).setPosition(pos);
        packets.setMatrixAt(i * PER + k, mtx);
      }
    });
    packets.instanceMatrix.needsUpdate = true;
  };
  placePackets(reduced ? 1 : 0);

  let built01 = reduced ? 2 : 0;
  stage.animators.push((dt, t) => {
    let busy = false;
    if (built01 < 2) {
      built01 += dt;
      busy = true;
      for (const b of built.values()) {
        b.pop += dt / 0.55;
        const k = clamp01(b.pop);
        const s = Math.max(0.001, easeOutBack(k));
        b.group.scale.setScalar(s);
        b.group.position.y = (1 - k) * -0.6;
      }
      const draw = clamp01((built01 - 0.9) / 0.8);
      for (const r of routes) r.mesh.geometry.setDrawRange(0, Math.floor((r.total * draw) / 3) * 3);
      if (built01 >= 2) for (const r of routes) r.mesh.geometry.setDrawRange(0, Infinity);
      placePackets(clamp01((built01 - 1.6) / 0.4));
    }
    if (stage.playing && !reduced) {
      for (const b of built.values()) b.tick?.(t);
      phase += dt;
      placePackets(1);
      busy = true;
    }
    if (ring.visible && !reduced) {
      ring.scale.setScalar(1 + Math.sin(t * 4) * 0.04);
      busy = true;
    }
    return busy;
  });

  const hud = new Hud(stage, 'board', [
    'Tap a machine or route for details',
    'Drag to orbit · pinch to zoom · two fingers to pan',
    'Palette switches Diorama / Sky Lab',
  ]);
  let credits = 1240;
  const stats = () =>
    hud.setStats([
      ['bolt', '0.5/s'],
      ['coin', credits.toLocaleString()],
    ]);
  stats();
  setInterval(() => {
    if (!stage.playing || document.hidden) return;
    credits += 55;
    stats();
  }, 1000);

  stage.onTheme = () => {
    paintPackets();
    const labels = container.querySelectorAll<HTMLElement>('.tag i');
    MACHINES.forEach(
      (m, i) => (labels[i].style.background = p.theme.colors[m.output ?? m.input ?? 'accent']),
    );
  };
  stage.onPick = (pick) => {
    if (!pick) {
      ring.visible = false;
      hud.close();
      stage.invalidate();
      return;
    }
    if (pick.type === 'machine') {
      const b = built.get(pick.id)!;
      ring.position.set(b.m.x, 0.16, b.m.z);
      ring.visible = true;
      const rows: [string, string][] = [];
      if (b.m.input) rows.push(['In', SHORT[b.m.input]]);
      if (b.m.output) rows.push(['Out', SHORT[b.m.output]]);
      rows.push(['Rate', b.m.rate], ['Level', '1']);
      hud.open(
        b.m.name,
        stage.playing ? 'good' : 'idle',
        stage.playing ? 'Running' : 'Paused',
        rows,
        b.m.note,
      );
    } else {
      const r = routes.find((x) => x.id === pick.id)!;
      const [a, b] = pick.id.split('-');
      ring.visible = false;
      hud.open(
        SHORT[r.res] + ' route',
        stage.playing ? 'good' : 'idle',
        stage.playing ? 'Flowing' : 'Paused',
        [
          ['From', built.get(a)!.m.name],
          ['To', built.get(b)!.m.name],
          ['Rate', built.get(b)!.m.rate],
        ],
      );
    }
    stage.invalidate();
  };
  stage.fit(true);
}
