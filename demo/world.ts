import * as THREE from 'three';
import { G, Hud, Stage, clamp01, easeOutBack, part, type Palette } from './core';

type Place = {
  id: string;
  type: 'factory' | 'supplier' | 'customer';
  name: string;
  x: number;
  z: number;
  rows: [string, string][];
  note: string;
};
// Sample world: two factories, two suppliers, two customers, one transport link.
const PLACES: Place[] = [
  {
    id: 'f1',
    type: 'factory',
    name: 'First Light',
    x: -1.5,
    z: -2.2,
    rows: [
      ['Level', '2'],
      ['Things', '7'],
      ['Delivered', '1,284'],
    ],
    note: 'Your main factory. Open it to edit the board inside.',
  },
  {
    id: 'f2',
    type: 'factory',
    name: 'Gearworks',
    x: 3.2,
    z: 3.2,
    rows: [
      ['Level', '1'],
      ['Things', '4'],
      ['Imports', 'Ingot'],
    ],
    note: 'Second factory, fed by a transport link from First Light.',
  },
  {
    id: 's1',
    type: 'supplier',
    name: 'Ore supplier',
    x: -11,
    z: -4,
    rows: [
      ['Sells', 'Ore'],
      ['Price', '2 CR'],
    ],
    note: 'External supplier in the supply district.',
  },
  {
    id: 's2',
    type: 'supplier',
    name: 'Ore supplier',
    x: -11,
    z: 2.5,
    rows: [
      ['Sells', 'Ore'],
      ['Price', '2 CR'],
    ],
    note: 'External supplier in the supply district.',
  },
  {
    id: 'c1',
    type: 'customer',
    name: 'Frame buyer',
    x: 11,
    z: -3.5,
    rows: [
      ['Buys', 'Frame'],
      ['Pays', '110 CR'],
    ],
    note: 'Customer in the customer district.',
  },
  {
    id: 'c2',
    type: 'customer',
    name: 'Gear buyer',
    x: 11,
    z: 3.5,
    rows: [
      ['Buys', 'Gear'],
      ['Pays', '48 CR'],
    ],
    note: 'Customer in the customer district.',
  },
];
const LINKS: [string, string, string, 'road' | 'link'][] = [
  ['s1', 'f1', 'ore', 'road'],
  ['s2', 'f1', 'ore', 'road'],
  ['f1', 'c1', 'frame', 'road'],
  ['f1', 'f2', 'ingot', 'link'],
  ['f2', 'c2', 'gear', 'road'],
];

function building(pl: Place, p: Palette) {
  const g = new THREE.Group();
  const add = (m: THREE.Object3D) => (g.add(m), m);
  let tick: ((t: number) => void) | undefined;
  if (pl.type === 'factory') {
    const big = pl.id === 'f1';
    const w = big ? 4.2 : 3.2;
    add(part(G.rbox(w + 0.8, 0.25, 3.6, 0.1), p.mat('slabSide'), 0, 0.13, 0));
    add(part(G.rbox(w, 1.9, 2.8, 0.25), p.mat(big ? 'a3' : 'a2'), 0, 1.2, 0));
    add(part(G.rbox(w + 0.25, 0.3, 3.05, 0.12), p.mat('dark'), 0, 2.2, 0));
    for (let i = 0; i < (big ? 3 : 2); i++)
      add(
        part(
          G.rbox(0.7, 0.7, 0.1, 0.06),
          p.mat('glass', { emissive: 'glow', intensity: 0.25, rough: 0.2 }),
          -w / 2 + 0.9 + i * 1.2,
          1.2,
          1.42,
          false,
        ),
      );
    const stacks: THREE.Mesh[] = [];
    for (let i = 0; i < (big ? 2 : 1); i++)
      stacks.push(
        add(
          part(G.cyl(0.24, 0.3, 1.4), p.mat('dark'), -w / 2 + 0.6 + i * 0.8, 3.0, -0.7),
        ) as THREE.Mesh,
      );
    const puffs = stacks.map(
      (s) =>
        add(
          part(G.sphere(0.28), p.mat('light', { rough: 1 }), s.position.x, 3.8, -0.7, false),
        ) as THREE.Mesh,
    );
    tick = (t) =>
      puffs.forEach((s, i) => {
        const k = (t * 0.4 + i * 0.5) % 1;
        s.position.y = 3.8 + k * 1.6;
        s.scale.setScalar(0.5 + k);
        s.visible = k < 0.9;
      });
  } else if (pl.type === 'supplier') {
    add(part(G.rbox(2.8, 0.25, 2.8, 0.1), p.mat('slabSide'), 0, 0.13, 0));
    for (const [x, z, r] of [
      [-0.5, 0.3, 0.7],
      [0.5, -0.4, 0.6],
      [0.4, 0.7, 0.4],
    ]) {
      const m = add(part(G.ico(r), p.mat('ore', { rough: 0.9 }), x, r * 0.9, z));
      m.rotation.set(x, z, 0.4);
    }
  } else {
    add(part(G.rbox(2.6, 0.25, 2.6, 0.1), p.mat('slabSide'), 0, 0.13, 0));
    add(part(G.rbox(2.0, 1.4, 1.7, 0.2), p.mat('light'), 0, 0.95, 0));
    add(part(G.rbox(2.3, 0.3, 2.0, 0.12), p.mat('accent'), 0, 1.8, 0));
    add(part(G.rbox(1.2, 0.6, 0.1, 0.05), p.mat('glass', { rough: 0.2 }), 0, 0.95, 0.86));
  }
  return { group: g, tick };
}

function truck(p: Palette, res: string) {
  const g = new THREE.Group();
  g.add(part(G.rbox(0.9, 0.5, 0.5, 0.12), p.mat(res), -0.15, 0.42, 0));
  g.add(part(G.rbox(0.42, 0.42, 0.5, 0.12), p.mat('light'), 0.5, 0.38, 0));
  for (const x of [-0.35, 0.45])
    for (const z of [-0.26, 0.26]) {
      const w = part(G.cyl(0.13, 0.13, 0.1, 12), p.mat('dark'), x, 0.14, z, false);
      w.rotation.x = Math.PI / 2;
      g.add(w);
    }
  return g;
}

export function startWorld(container: HTMLElement) {
  const stage = Stage.create(container);
  if (!stage) return;
  const p = stage.palette;
  const reduced = stage.quality.reducedMotion;
  const root = stage.root;
  root.add(part(G.rbox(30, 1.0, 17, 0.5), p.mat('slab'), 0, -0.5, 0));
  const zones: [number, number, string][] = [
    [-11, 7, 'grid'],
    [0, 13, 'floor'],
    [11, 7, 'grid'],
  ];
  for (const [x, w, c] of zones)
    root.add(part(G.rbox(w, 0.12, 15.6, 0.06), p.mat(c), x, 0.02, 0, false));
  for (const [x, z] of [
    [-6.4, -6.8],
    [-6.6, 6.6],
    [6.6, -6.6],
    [6.2, 6.8],
    [0.8, -7],
  ]) {
    root.add(part(G.cyl(0.12, 0.16, 0.7), p.mat('trunk'), x, 0.35, z));
    root.add(part(G.sphere(0.6), p.mat('leaf', { rough: 0.9 }), x, 1.05, z));
  }
  stage.setExtent(30, 17);

  const ring = part(
    G.torus(2.0, 0.08),
    p.mat('ring', { emissive: 'ring', intensity: 0.6 }),
    0,
    0.2,
    0,
    false,
  );
  ring.rotation.x = Math.PI / 2;
  ring.visible = false;
  root.add(ring);

  const items = PLACES.map((pl, i) => {
    const b = building(pl, p);
    b.group.position.set(pl.x, 0, pl.z);
    b.group.userData.pick = { type: 'place', id: pl.id };
    b.group.scale.setScalar(reduced ? 1 : 0.001);
    root.add(b.group);
    stage.pickables.push(b.group);
    stage.label(
      b.group,
      pl.name,
      p.theme.colors[pl.type === 'factory' ? 'accent' : pl.type === 'supplier' ? 'ore' : 'a1'],
      pl.type === 'factory' ? 4.6 : 2.6,
      { type: 'place', id: pl.id },
    );
    return { pl, ...b, pop: reduced ? 1 : -i * 0.1 };
  });
  const at = (id: string) => items.find((x) => x.pl.id === id)!.pl;

  const trucks: { g: THREE.Group; curve: THREE.CubicBezierCurve3; off: number }[] = [];
  for (const [a, b, res, kind] of LINKS) {
    const A = at(a),
      B = at(b);
    const from = new THREE.Vector3(A.x, 0.1, A.z),
      to = new THREE.Vector3(B.x, 0.1, B.z);
    const dir = to.clone().sub(from).normalize();
    from.addScaledVector(dir, 2.2);
    to.addScaledVector(dir, -2.2);
    const lift = new THREE.Vector3(0, kind === 'link' ? 2.2 : 0, 0);
    const curve = new THREE.CubicBezierCurve3(
      from,
      from.clone().lerp(to, 0.33).add(lift),
      from.clone().lerp(to, 0.66).add(lift),
      to,
    );
    const geo = new THREE.TubeGeometry(curve, 40, kind === 'link' ? 0.16 : 0.34, 8, false);
    const road = part(
      geo,
      p.mat(kind === 'link' ? res : 'route', { rough: 0.6 }),
      0,
      0,
      0,
      kind === 'link',
    );
    road.scale.y = kind === 'link' ? 1 : 0.25;
    road.userData.pick = { type: 'link', id: a + '-' + b };
    root.add(road);
    stage.pickables.push(road);
    for (let k = 0; k < 2; k++) {
      const g = truck(p, res);
      g.scale.setScalar(reduced ? 1 : 0);
      root.add(g);
      trucks.push({ g, curve, off: k / 2 + trucks.length * 0.17 });
    }
  }
  const pos = new THREE.Vector3(),
    tan = new THREE.Vector3();
  let phase = 0;
  const placeTrucks = (show: number) => {
    for (const tr of trucks) {
      const u = (phase * 0.12 + tr.off) % 1;
      tr.curve.getPointAt(u, pos);
      tr.curve.getTangentAt(u, tan);
      tr.g.position.copy(pos);
      tr.g.rotation.y = Math.atan2(-tan.z, tan.x);
      tr.g.scale.setScalar(show * Math.min(1, u / 0.05, (1 - u) / 0.05));
    }
  };
  placeTrucks(reduced ? 1 : 0);

  let age = reduced ? 2 : 0;
  stage.animators.push((dt, t) => {
    let busy = false;
    if (age < 2) {
      age += dt;
      busy = true;
      for (const it of items) {
        it.pop += dt / 0.55;
        const k = clamp01(it.pop);
        it.group.scale.setScalar(Math.max(0.001, easeOutBack(k)));
        it.group.position.y = (1 - k) * -0.6;
      }
      placeTrucks(clamp01((age - 1.2) / 0.6));
    }
    if (stage.playing && !reduced) {
      for (const it of items) it.tick?.(t);
      phase += dt;
      placeTrucks(1);
      busy = true;
    }
    return busy;
  });

  const hud = new Hud(stage, 'world', [
    'Tap a factory, supplier, customer or road for details',
    'Drag to orbit · pinch to zoom · two fingers to pan',
    'Arched link: transport between factories',
  ]);
  hud.setStats([
    ['bolt', '2 factories'],
    ['coin', '3,480'],
  ]);
  stage.onPick = (pick) => {
    if (!pick) {
      ring.visible = false;
      hud.close();
    } else if (pick.type === 'place') {
      const pl = at(pick.id);
      ring.position.set(pl.x, 0.2, pl.z);
      ring.scale.setScalar(pl.type === 'factory' ? 1.35 : 1);
      ring.visible = true;
      hud.open(pl.name, 'good', pl.type === 'factory' ? 'In service' : 'Open', pl.rows, pl.note);
    } else {
      const [a, b, res, kind] = LINKS.find(([x, y]) => x + '-' + y === pick.id)!;
      ring.visible = false;
      hud.open(kind === 'link' ? 'Transport link' : 'Road', 'good', 'Moving', [
        ['From', at(a).name],
        ['To', at(b).name],
        ['Cargo', res[0].toUpperCase() + res.slice(1)],
      ]);
    }
    stage.invalidate();
  };
  stage.fit(true);
}
