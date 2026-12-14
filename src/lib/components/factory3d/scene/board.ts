import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ACTIVE } from '../../../game/model/active';
import { stationLoad, steadyState } from '../../../game/model/line';
import { applyOverrides } from '../../../game/model/scope';
import { portOf, portPoint, portSide } from '../../../game/model/layoutRules';
import {
  rotated,
  routeVia,
  tryPending,
  type Cell,
  type Pending,
  type Rot,
} from '../../../game/model/placement';
import { scopeTree, systemsIn } from './treeScope';
import { ICONS } from './icons';
import { beltKey, checkBelt } from '../../../game/model/belts';
import { secondsOf } from '../../../game/model/time';
import { scopeState } from '../scope.svelte';
import { MOVER_HIDE_BELOW, levelRate, moverOpacity, sampleMovers, seedOf } from '../movers';
import {
  ITEM_SHAPES,
  beltSpeed,
  itemBudget,
  itemDistances,
  itemGap,
  queueLength,
  shapeOf,
  type ItemShape,
} from '../beltItems';
import { view } from '../view.svelte';
import {
  mountRoot,
  G,
  cached,
  Hud,
  Stage,
  clamp01,
  easeOutBack,
  fadeIn,
  goWithFade,
  pageUrl,
  part,
  type Palette,
  pageParams,
  onShared,
  shared,
} from './core';
import { TreeView } from './tree';
import { demoTree } from './treeData';
import type { TreeNode } from './hierarchy';
import {
  CABLES,
  CRATES,
  FLOW,
  GATE_SPAN,
  INTERIOR,
  MACHINES,
  ROUTES,
  SECTIONS,
  STOCKS,
  StockSim,
  center,
  stackLevels,
  crossings,
  isGate,
  sectionAt,
  sectionById,
  sectionRect,
  type Machine,
} from './layout';

// Factory Mode shows only the inside of the factory: everything flows through the inlet and outlet.
type Kind =
  | 'supplier'
  | 'import'
  | 'storage'
  | 'buffer'
  | 'smelter'
  | 'press'
  | 'assembler'
  | 'export'
  | 'customer'
  | 'power';
const SHORT: Record<string, string> = {
  ore: 'Ore',
  ingot: 'Ingot',
  plate: 'Plate',
  frame: 'Frame',
};

type Built = { group: THREE.Group; tick?: (t: number) => void };

/** Merge a model's static meshes into one mesh per material (fewer draw calls); meshes marked
 * `userData.live` animate and stay apart. */
function compact(g: THREE.Group) {
  const byMat = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; shadow: boolean }>();
  for (const c of [...g.children]) {
    if (!(c instanceof THREE.Mesh) || c.userData.live || c.children.length) continue;
    c.updateMatrix();
    const geo = (c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone()).applyMatrix4(
      c.matrix,
    );
    for (const k of Object.keys(geo.attributes))
      if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k);
    const e = byMat.get(c.material) ?? { geos: [], shadow: false };
    e.geos.push(geo);
    e.shadow ||= c.castShadow;
    byMat.set(c.material, e);
    g.remove(c);
  }
  for (const [mat, e] of byMat) {
    const merged = mergeGeometries(e.geos, false);
    if (!merged) continue;
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = e.shadow;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}
const live = <T extends THREE.Object3D>(o: T) => ((o.userData.live = true), o);

function machine(kind: Kind, p: Palette, drill = false): Built {
  const g = new THREE.Group();
  const add = <T extends THREE.Object3D>(m: T) => (g.add(m), m);
  const steel = p.mat('metal', { metal: 0.45, rough: 0.35 });
  const glass = p.mat('glass', { rough: 0.05, metal: 0.1 });
  glass.transparent = true;
  glass.opacity = 0.26;
  glass.depthWrite = false;
  // Concrete pad.
  add(part(G.rbox(2.6, 0.2, 2.6, 0.06), p.mat('slabSide'), 0, 0.1, 0));
  // A small industrial bay: a full back wall, low cut-away walls on the other sides, blue posts and
  // top beams, and a see-through roof, so the machine inside stays visible.
  const shell = (h: number) => {
    const W = 2.4,
      T = 0.08,
      low = Math.min(0.55, h * 0.4),
      y0 = 0.2;
    add(part(G.rbox(W, h, T, 0.02), p.mat('light'), 0, y0 + h / 2, -W / 2));
    add(part(G.rbox(W, 0.12, T + 0.02, 0.02), p.mat('a1'), 0, y0 + 0.08, -W / 2, false));
    add(part(G.rbox(W, low, T, 0.02), p.mat('light'), 0, y0 + low / 2, W / 2));
    for (const x of [-W / 2, W / 2])
      add(part(G.rbox(T, low, W, 0.02), p.mat('light'), x, y0 + low / 2, 0));
    for (const x of [-W / 2, W / 2])
      for (const z of [-W / 2, W / 2])
        add(part(G.rbox(0.13, h, 0.13, 0.02), p.mat('a1'), x, y0 + h / 2, z));
    for (const z of [-W / 2, W / 2])
      add(part(G.rbox(W + 0.13, 0.1, 0.13, 0.02), p.mat('a1'), 0, y0 + h, z));
    for (const x of [-W / 2, W / 2])
      add(part(G.rbox(0.13, 0.1, W + 0.13, 0.02), p.mat('a1'), x, y0 + h, 0));
    add(part(G.rbox(W, 0.03, W, 0.01), glass, 0, y0 + h + 0.04, 0, false));
    for (const x of [-0.4, 0.4])
      add(part(G.rbox(0.05, 0.05, W, 0.01), p.mat('a1'), x, y0 + h + 0.06, 0, false));
  };
  if (kind === 'supplier' || (kind === 'smelter' && drill)) {
    // Drill rig: a blue lattice tower over an ore pile; the head turns and the drill string bobs.
    const rocks = [
      [-0.65, 0.42, 0.55, 0.36],
      [0.6, 0.38, 0.6, 0.3],
      [0.7, 0.34, -0.55, 0.26],
    ];
    for (const [x, y, z, r] of rocks) {
      const m = part(G.ico(r), p.mat('ore', { rough: 0.9 }), x, y, z);
      m.rotation.set(x * 2, z * 3, 0.3);
      add(m);
    }
    add(part(G.rbox(1.3, 0.24, 1.3, 0.05), p.mat('dark'), 0, 0.32, 0));
    for (const x of [-0.5, 0.5])
      for (const z of [-0.5, 0.5])
        add(part(G.rbox(0.09, 2.7, 0.09, 0.02), p.mat('a1'), x, 1.75, z));
    for (const y of [1.0, 1.8, 2.6]) {
      for (const z of [-0.5, 0.5])
        add(part(G.rbox(1.0, 0.06, 0.06, 0.01), p.mat('a1'), 0, y, z, false));
      for (const x of [-0.5, 0.5])
        add(part(G.rbox(0.06, 0.06, 1.0, 0.01), p.mat('a1'), x, y, 0, false));
    }
    const head = add(live(part(G.rbox(0.7, 0.36, 0.7, 0.06), p.mat('light'), 0, 3.2, 0)));
    add(part(G.rbox(0.72, 0.08, 0.72, 0.02), p.mat('a1'), 0, 3.0, 0, false));
    const bit = add(live(part(G.cyl(0.08, 0.08, 2.4, 10), steel, 0, 1.75, 0)));
    add(part(G.rbox(0.5, 0.5, 0.5, 0.06), p.mat('light'), -0.7, 0.6, -0.6));
    return {
      group: g,
      tick: (t) => {
        head.rotation.y = t * 1.6;
        bit.position.y = 1.75 - (Math.sin(t * 2.4) * 0.5 + 0.5) * 0.25;
      },
    };
  }
  // Wall gates drawn as their physical form: a loading dock (blue bay frame, roll-up door, platform, bumpers).
  // The inlet is the Unload Port, the outlet is the Load Port.
  if (kind === 'import' || kind === 'export') {
    const f = kind === 'import' ? 1 : -1;
    for (const x of [-0.95, 0.95]) add(part(G.rbox(0.22, 2.3, 0.5, 0.04), p.mat('a1'), x, 1.3, 0));
    add(part(G.rbox(2.3, 0.3, 0.56, 0.04), p.mat('a1'), 0, 2.45, 0));
    const door = add(live(part(G.rbox(1.62, 1.8, 0.08, 0.02), p.mat('a3'), 0, 1.15, 0)));
    for (let k = 0; k < 6; k++)
      add(part(G.rbox(1.6, 0.03, 0.03, 0.01), p.mat('metal'), 0, 0.4 + k * 0.3, 0.05 * f, false));
    add(part(G.rbox(2.2, 0.34, 1.1, 0.04), p.mat('slabSide'), 0, 0.3, 0.75 * f));
    for (let k = 0; k < 6; k++) {
      const s = part(
        G.rbox(0.12, 0.02, 0.32, 0.01),
        p.mat(k % 2 ? 'dark' : 'glow'),
        0,
        0.48,
        0,
        false,
      );
      s.position.set(-0.85 + k * 0.34, 0.48, 1.18 * f);
      s.rotation.y = 0.6;
      add(s);
    }
    for (const x of [-0.7, 0.7])
      add(part(G.rbox(0.3, 0.24, 0.14, 0.04), p.mat('dark'), x, 0.32, 1.36 * f, false));
    add(part(G.rbox(2.6, 0.08, 1.1, 0.02), p.mat('light'), 0, 2.66, 0.45 * f));
    add(part(G.rbox(2.6, 0.12, 0.06, 0.02), p.mat('a1'), 0, 2.66, 1.0 * f, false));
    return {
      group: g,
      tick: (t) => (door.position.y = 1.15 + (Math.sin(t * 0.8) * 0.5 + 0.5) * 0.4),
    };
  }
  if (kind === 'smelter') {
    // Furnace bay: a slate furnace with a glowing mouth and a steel stack through the glass roof.
    shell(1.9);
    add(part(G.rbox(1.3, 1.1, 1.1, 0.12), p.mat('dark'), 0, 0.75, -0.15));
    add(part(G.rbox(1.05, 0.22, 0.95, 0.06), steel, 0, 1.4, -0.15));
    add(part(G.cyl(0.17, 0.2, 2.4, 14), steel, -0.4, 2.2, -0.45));
    add(part(G.cyl(0.21, 0.21, 0.1, 14), p.mat('a1'), -0.4, 3.35, -0.45, false));
    const mouth = part(
      G.rbox(0.7, 0.42, 0.1, 0.05),
      p.mat('glow', { emissive: 'glow', intensity: 1.2 }),
      0,
      0.7,
      0.42,
      false,
    );
    add(live(mouth));
    add(part(G.rbox(0.9, 0.08, 0.5, 0.02), steel, 0, 0.32, 0.7, false));
    const puffs: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const s = part(G.sphere(0.24), p.mat('light', { rough: 1 }), -0.4, 3.5, -0.45, false);
      puffs.push(s);
      add(live(s));
    }
    const glow = mouth.material as THREE.MeshStandardMaterial;
    return {
      group: g,
      tick: (t) => {
        glow.emissiveIntensity = 0.9 + Math.sin(t * 5) * 0.35;
        puffs.forEach((s, i) => {
          const k = (t * 0.45 + i / 3) % 1;
          s.position.y = 3.5 + k * 1.4;
          s.position.x = -0.4 + Math.sin(k * 4 + i) * 0.16;
          s.scale.setScalar(0.45 + k * 0.8);
          s.visible = k < 0.92;
        });
      },
    };
  }
  if (kind === 'press') {
    shell(2.5);
    for (const x of [-0.6, 0.6]) add(part(G.rbox(0.28, 2.0, 0.9, 0.06), p.mat('dark'), x, 1.2, 0));
    add(part(G.rbox(1.5, 0.34, 1.0, 0.08), p.mat('dark'), 0, 2.2, 0));
    add(part(G.rbox(1.0, 0.26, 0.9, 0.06), steel, 0, 0.36, 0));
    const ram = add(live(part(G.rbox(0.8, 0.3, 0.7, 0.06), p.mat('a1'), 0, 1.5, 0)));
    const rod = add(live(part(G.cyl(0.11, 0.11, 0.9), steel, 0, 1.95, 0)));
    return {
      group: g,
      tick: (t) => {
        const k = Math.pow(Math.abs(Math.sin(t * 2.2)), 4);
        ram.position.y = 1.5 - k * 0.75;
        rod.position.y = 1.95 - k * 0.37;
      },
    };
  }
  if (kind === 'assembler') {
    // Assembly cell: a work table and a blue robot arm that swings over it.
    shell(1.7);
    add(part(G.rbox(1.5, 0.12, 0.8, 0.03), p.mat('light'), 0.15, 0.72, 0.35));
    for (const x of [-0.5, 0.8])
      for (const z of [0.05, 0.65])
        add(part(G.rbox(0.07, 0.5, 0.07, 0.01), steel, x, 0.45, z, false));
    for (const x of [-0.25, 0.2, 0.6])
      add(part(G.rbox(0.22, 0.1, 0.22, 0.03), p.mat('accent'), x, 0.83, 0.35, false));
    add(part(G.cyl(0.26, 0.32, 0.36, 18), p.mat('dark'), -0.45, 0.38, -0.45));
    const turret = new THREE.Group();
    turret.position.set(-0.45, 0.56, -0.45);
    turret.add(part(G.cyl(0.18, 0.18, 0.2, 16), p.mat('a1')));
    const lower = part(G.rbox(0.16, 0.9, 0.16, 0.05), p.mat('a1'), 0, 0.5, 0);
    turret.add(lower);
    const elbow = new THREE.Group();
    elbow.position.set(0, 0.95, 0);
    elbow.add(part(G.sphere(0.12), steel));
    const upper = part(G.rbox(0.13, 0.13, 0.8, 0.04), p.mat('light'), 0, 0, 0.4);
    elbow.add(upper);
    elbow.add(part(G.rbox(0.16, 0.2, 0.08, 0.02), p.mat('dark'), 0, -0.08, 0.82));
    elbow.rotation.x = 0.55;
    turret.add(elbow);
    add(turret);
    return {
      group: g,
      tick: (t) => {
        turret.rotation.y = 0.9 + Math.sin(t * 0.9) * 0.9;
        elbow.rotation.x = 0.55 + Math.sin(t * 1.8) * 0.18;
      },
    };
  }
  if (kind === 'storage' || kind === 'buffer') {
    // Pallet rack: blue uprights, orange beams, a slate deck. Crate stacks are added per storage unit later.
    const w = 2.2,
      up = kind === 'buffer' ? 'a2' : 'a1';
    add(part(G.rbox(w, 0.1, w, 0.03), p.mat('dark'), 0, 0.28, 0));
    for (const x of [-w / 2 + 0.08, 0, w / 2 - 0.08])
      for (const z of [-w / 2 + 0.08, w / 2 - 0.08])
        add(part(G.rbox(0.09, 2.1, 0.09, 0.02), p.mat(up), x, 1.28, z));
    for (const y of [1.3, 2.3])
      for (const z of [-w / 2 + 0.08, w / 2 - 0.08])
        add(part(G.rbox(w, 0.09, 0.07, 0.02), p.mat('glow'), 0, y, z, false));
    return { group: g };
  }
  if (kind === 'power') {
    // Transformer yard: a finned grey transformer with insulators, inside a low blue fence.
    add(part(G.rbox(1.2, 0.95, 0.8, 0.08), p.mat('metal'), 0, 0.68, 0));
    for (let k = 0; k < 5; k++)
      for (const z of [-0.46, 0.46])
        add(part(G.rbox(0.05, 0.75, 0.1, 0.01), p.mat('dark'), -0.4 + k * 0.2, 0.62, z, false));
    for (const x of [-0.35, 0, 0.35]) {
      add(part(G.cyl(0.06, 0.08, 0.42, 10), p.mat('light'), x, 1.36, 0));
      add(part(G.cyl(0.09, 0.09, 0.05, 10), p.mat('a1'), x, 1.6, 0, false));
    }
    add(part(G.rbox(0.9, 0.05, 0.06, 0.01), p.mat('glow'), 0, 0.98, 0.43, false));
    for (const x of [-1.05, 1.05])
      for (const z of [-1.05, 1.05])
        add(part(G.rbox(0.07, 0.8, 0.07, 0.01), p.mat('a1'), x, 0.6, z));
    for (const z of [-1.05, 1.05])
      add(part(G.rbox(2.1, 0.05, 0.04, 0.01), p.mat('a1'), 0, 0.95, z, false));
    for (const x of [-1.05, 1.05])
      add(part(G.rbox(0.04, 0.05, 2.1, 0.01), p.mat('a1'), x, 0.95, 0, false));
    return { group: g };
  }
  // customer shop
  add(part(G.rbox(2.0, 1.4, 1.6, 0.06), p.mat('light'), 0, 0.94, 0));
  add(part(G.rbox(2.2, 0.16, 1.8, 0.03), p.mat('a1'), 0, 1.72, 0));
  add(part(G.rbox(1.2, 0.6, 0.06, 0.02), glass, 0, 0.95, 0.81));
  const sign = add(live(part(G.rbox(0.8, 0.32, 0.08, 0.03), p.mat('a1'), 0, 2.1, 0.2)));
  return { group: g, tick: (t) => (sign.rotation.y = Math.sin(t * 1.3) * 0.25) };
}

/**
 * Closed factory enclosure on integer grid lines: a low wall on all four sides with exactly
 * two openings, the inlet (left) and the outlet (right).
 */
function enclosure(p: Palette, root: THREE.Group) {
  const H = 0.8,
    T = 0.32,
    hx = INTERIOR.x1,
    hz = INTERIOR.z1,
    g = GATE_SPAN.inlet.z1;
  const wall = (x: number, z: number, len: number, alongX: boolean) => {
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
        alongX ? G.rbox(len, 0.07, T + 0.02, 0.02) : G.rbox(T + 0.02, 0.07, len, 0.02),
        p.mat('a1'),
        x,
        H + 0.1,
        z,
        false,
      ),
    );
  };
  wall(0, -hz, hx * 2 + T, true);
  wall(0, hz, hx * 2 + T, true);
  for (const x of [-hx, hx]) {
    wall(x, (-hz - g) / 2, hz - g, false);
    wall(x, (hz + g) / 2, hz - g, false);
  }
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
  // Gate floor pads: one cell wide, two cells long, with a direction arrow (both point +x:
  // in at the inlet, out at the outlet).
  const pad = (cx: number, role: string) => {
    root.add(part(G.rbox(1, 0.04, 2, 0.02), p.mat('a3'), cx, 0.1, 0, false));
    for (let k = 0; k < 5; k++) {
      const h = part(G.rbox(0.9, 0.012, 0.1, 0.004), p.mat(role), cx, 0.125, -0.8 + k * 0.4, false);
      h.rotation.y = 0.5;
      root.add(h);
    }
    const a = part(
      G.cone(0.3, 0.55),
      p.mat(role, { emissive: role, intensity: 0.4 }),
      cx,
      0.17,
      0,
      false,
    );
    a.rotation.z = -Math.PI / 2;
    root.add(a);
  };
  pad(-hx + 0.5, 'a2');
  pad(hx - 0.5, 'accent');
}

/** Decorative yard props outside the walls (never pickable, never on a build cell): box trucks backed up to
 * the inlet and outlet docks, a parked forklift, and dashed lane lines along the apron. */
function yard(p: Palette, root: THREE.Group) {
  const hx = INTERIOR.x1,
    hz = INTERIOR.z1;
  const deco = new THREE.Group();
  const add = (m: THREE.Object3D) => (deco.add(m), m);
  const truck = (x: number, dir: number) => {
    const t = new THREE.Group();
    t.position.set(x, 0, 0);
    t.rotation.y = dir > 0 ? 0 : Math.PI;
    // Box trailer (white with a blue stripe) nearest the dock, cab further out.
    t.add(part(G.rbox(3.0, 1.6, 1.4, 0.08), p.mat('light'), 0, 1.15, 0));
    t.add(part(G.rbox(3.02, 0.16, 1.42, 0.03), p.mat('a1'), 0, 1.1, 0, false));
    t.add(part(G.rbox(1.1, 1.15, 1.3, 0.12), p.mat('a1'), 2.15, 0.92, 0));
    t.add(
      part(
        G.rbox(0.06, 0.4, 1.1, 0.02),
        p.mat('glass', { rough: 0.05, metal: 0.1 }),
        2.72,
        1.18,
        0,
        false,
      ),
    );
    for (const wx of [-0.9, 0.2, 2.2])
      for (const wz of [-0.62, 0.62]) {
        const w = part(G.cyl(0.24, 0.24, 0.2, 14), p.mat('dark'), wx, 0.26, wz);
        w.rotation.x = Math.PI / 2;
        t.add(w);
      }
    add(compact(t));
  };
  truck(-hx - 2.3, -1);
  truck(hx + 2.3, 1);
  // A parked forklift by the inlet apron.
  const fk = new THREE.Group();
  fk.position.set(-hx - 1.8, 0, hz - 1.4);
  fk.rotation.y = 0.4;
  fk.add(part(G.rbox(0.7, 0.45, 1.0, 0.08), p.mat('glow'), 0, 0.42, 0));
  fk.add(part(G.rbox(0.66, 0.5, 0.06, 0.02), p.mat('dark'), 0, 0.95, -0.1, false));
  for (const x of [-0.3, 0.3])
    fk.add(part(G.rbox(0.05, 1.0, 0.05, 0.01), p.mat('dark'), x, 1.0, -0.42));
  fk.add(part(G.rbox(0.7, 0.04, 0.05, 0.01), p.mat('dark'), 0, 1.5, 0.2, false));
  for (const x of [-0.12, 0.12])
    fk.add(part(G.rbox(0.08, 0.04, 0.6, 0.01), p.mat('metal'), x, 0.22, -0.75, false));
  add(compact(fk));
  // Dashed lane lines on the apron outside the long walls.
  for (const z of [-hz - 0.9, hz + 0.9])
    for (let x = -hx; x < hx; x += 1.2)
      add(part(G.rbox(0.6, 0.02, 0.08, 0.01), p.mat('metal'), x + 0.3, 0.01, z, false));
  root.add(compact(deco));
}

let savedView: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
const BELT_Y = 0.34;
const centreOf = (m: Machine) => center(m);
const elevOf = (m: Machine) => sectionById(m.section)?.elev ?? 0;

export function startBoard(container: HTMLElement) {
  const stage = Stage.create(container);
  if (!stage) return null;
  const p = stage.palette;
  const reduced = stage.quality.reducedMotion;
  // After an edit the board rebuilds in place: no pop-in, and the camera stays where the player left it.
  const keepView = scopeState.keepView;
  const skipIntro = reduced || keepView;
  const root = stage.root;
  // A cargo id paints with its own colour role (cargo.color in the YAML) when the theme has no key of that name.
  const role = (res: string) =>
    p.theme.colors[res] ? res : (ACTIVE.cargo.find((c) => c.id === res)?.color ?? 'metal');

  // The pale snowy ground around the yard is the page backdrop (the canvas is clear there): a lit ground plane
  // shaded every background pixel and cost a third of each frame on software WebGL. Then the concrete yard slab.
  const slabW = Math.max(19.4, INTERIOR.x1 * 2 + 11),
    slabD = Math.max(14.2, INTERIOR.z1 * 2 + 3);
  root.add(part(G.rbox(slabW, 1.0, slabD, 0.3), p.mat('slab'), 0, -0.5, 0));
  yard(p, root);
  // Base floor between the planes: the corridors that conveyors cross through.
  root.add(part(G.rbox(16, 0.1, 12, 0.05), p.mat('corridor'), 0, 0.02, 0, false));

  // Grid planes: one tile per section, each with its own grid, tint and elevation step.
  const gridPts: number[] = [];
  for (const s of SECTIONS) {
    const r = sectionRect(s);
    const w = r.x1 - r.x0,
      d = r.z1 - r.z0;
    const tile = part(
      G.rbox(w, 0.12, d, 0.05),
      p.mat(s.tint),
      r.x0 + w / 2,
      s.elev + 0.04,
      r.z0 + d / 2,
      false,
    );
    tile.userData.pick = { type: 'plane', id: s.id };
    root.add(tile);
    stage.pickables.push(tile);
    const y = s.elev + 0.112;
    for (let i = 0; i <= s.size[0]; i++)
      gridPts.push(r.x0 + i * s.cell, y, r.z0, r.x0 + i * s.cell, y, r.z1);
    for (let j = 0; j <= s.size[1]; j++)
      gridPts.push(r.x0, y, r.z0 + j * s.cell, r.x1, y, r.z0 + j * s.cell);
  }
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPts, 3));
  const gridMat = new THREE.LineBasicMaterial({
    color: p.theme.colors.gridLine,
    transparent: true,
    opacity: 0.85,
  });
  root.add(new THREE.LineSegments(gridGeo, gridMat));

  const encl = new THREE.Group();
  enclosure(p, encl);
  root.add(compact(encl));
  for (const [sid, cx, cz] of CRATES) {
    const e = sectionById(sid)!.elev;
    root.add(part(G.rbox(0.62, 0.62, 0.62, 0.09), p.mat('ore'), cx + 0.5, e + 0.4, cz + 0.5));
  }
  stage.setExtent(19.4, 14.2);
  stage.limitView({ w: 6.5, d: 4.5 }, 0.5, 1.15);

  const ring = part(
    G.torus(1.35, 0.06),
    p.mat('ring', { emissive: 'ring', intensity: 0.6 }),
    0,
    0.2,
    0,
    false,
  );
  ring.rotation.x = Math.PI / 2;
  ring.visible = false;
  root.add(ring);

  const effModel = scopeState.effective ? applyOverrides(ACTIVE, scopeState.effective) : ACTIVE;
  const counts = new Map(
    effModel.factory.components.filter((c) => c.count !== undefined).map((c) => [c.id, c.count!]),
  );
  type BuiltM = {
    group: THREE.Group;
    tick?: (t: number) => void;
    m: Machine;
    pop: number;
    base: number;
  };
  const built = new Map<string, BuiltM>();
  const stationTags = new Map<string, HTMLElement>();
  MACHINES.forEach((m, i) => {
    const model = machine(m.kind as Kind, p, m.kind === 'smelter' && !m.input);
    compact(model.group);
    model.group.scale.setScalar(isGate(m) ? 1 : 0.8);
    const outer = new THREE.Group();
    outer.add(model.group);
    const [cx, cz] = centreOf(m);
    const base = elevOf(m);
    outer.position.set(cx, base, cz);
    outer.rotation.y = (m.rot * Math.PI) / 2;
    outer.userData.pick = { type: 'machine', id: m.id };
    outer.scale.setScalar(skipIntro ? 1 : 0.001);
    root.add(outer);
    stage.pickables.push(outer);
    built.set(m.id, { group: outer, tick: model.tick, m, pop: skipIntro ? 1 : -i * 0.12, base });
    // Gates (Unload Port / Load Port) carry no floating label; their name shows in the tap sheet only.
    if (isGate(m)) return;
    // A station group holds a counted number of machines (statistics, not objects): one small pip each, up to 30.
    const n = counts.get(m.id);
    if (n !== undefined) {
      const shown = Math.min(30, n);
      for (let k = 0; k < shown; k++) {
        const pip = part(G.rbox(0.16, 0.16, 0.16, 0.04), p.mat('a1'), 0, 0.28, 0, false);
        pip.position.set(
          -m.size[0] / 2 + 0.22 + (k % 10) * 0.19,
          0.3 + Math.floor(k / 10) * 0.17,
          m.size[1] / 2 - 0.14,
        );
        outer.add(pip);
      }
      compact(outer);
    }
    const tagEl = stage.label(
      outer,
      m.name,
      p.theme.colors[role(m.output ?? m.input ?? 'accent')],
      isGate(m) ? 2.6 : 2.7,
      {
        type: 'machine',
        id: m.id,
      },
    );
    stationTags.set(m.id, tagEl);
  });
  // Storage stacks: one crate per level per slot; visible count follows the simulated quantity.
  const sim = new StockSim();
  const CRATE_H = 0.42;
  const stacks = STOCKS.map((st) => {
    const b = built.get(st.id)!;
    const m = b.m;
    const cols = m.size[0] >= 2 ? 2 : 1;
    const rows = Math.ceil(st.slots / cols);
    const crates: THREE.Mesh[][] = [];
    for (let i = 0; i < st.slots; i++) {
      const cx = ((i % cols) - (cols - 1) / 2) * 0.85;
      const cz = (Math.floor(i / cols) - (rows - 1) / 2) * 0.85;
      const col: THREE.Mesh[] = [];
      for (let l = 0; l < st.levels; l++) {
        const c = part(
          G.rbox(0.66, CRATE_H - 0.04, 0.66, 0.07),
          p.mat(role(st.item)),
          cx,
          0.36 + CRATE_H / 2 + l * CRATE_H,
          cz,
        );
        c.visible = false;
        b.group.children[0].add(c);
        col.push(c);
      }
      crates.push(col);
    }
    return { st, crates, shown: -1 };
  });
  const updateStacks = () => {
    for (const s of stacks) {
      const lv = stackLevels(sim.get(s.st.id), s.st);
      const key = lv.reduce((a, b) => a + b, 0);
      if (key === s.shown) continue;
      s.shown = key;
      lv.forEach((n, i) => s.crates[i].forEach((c, l) => (c.visible = l < n)));
    }
  };
  updateStacks();

  const planeTags: THREE.Object3D[] = [];
  for (const s of SECTIONS) {
    const r = sectionRect(s);
    const a = new THREE.Object3D();
    a.position.set((r.x0 + r.x1) / 2, s.elev + 0.12, r.z0 + 0.1);
    root.add(a);
    planeTags.push(a);
    stage.label(a, s.name, p.theme.colors.a1, 0.1, { type: 'plane', id: s.id });
  }

  // Conveyors: orthogonal polylines on grid lines, built as merged belt segments.
  const routeLoad = (from: string) => {
    const sc = scopeState.effective;
    if (!ACTIVE.bom.some((x) => x.madeAt)) return 0;
    const line = steadyState(ACTIVE, sc);
    return stationLoad(line, ACTIVE, from);
  };
  type Route = {
    id: string;
    curve: THREE.CurvePath<THREE.Vector3>;
    mesh: THREE.Mesh;
    res: string;
    from: string;
    to: string;
  };
  const BELT_W = 0.34;
  // Flow rates (owner, 2026-12-13): the line as the belts connect it; belt width and labels follow the rate.
  const lineNow = scopeState.line();
  const beltFlow = (from: string, to: string) =>
    lineNow.belts.find((b) => b.from === from && b.to === to);
  const maxRate = Math.max(1e-9, ...lineNow.belts.map((b) => b.rate));
  const rateText = (perSec: number) => {
    const t = view.time;
    const unit = t === 's' ? 's' : t === 'h' ? 'h' : 'min';
    const v = perSec * secondsOf(unit);
    const n = v >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
    return n + '/' + unit;
  };
  const marks = new THREE.Group();
  const routes: Route[] = ROUTES.map((rt) => {
    const pts = rt.pts.map(([x, z]) => new THREE.Vector3(x, BELT_Y, z));
    const bf = beltFlow(rt.from, rt.to);
    const w = bf ? 0.16 + 0.36 * Math.sqrt(Math.max(0, bf.rate) / maxRate) : BELT_W;
    const curve = new THREE.CurvePath<THREE.Vector3>();
    const parts: THREE.BufferGeometry[] = [];
    pts.forEach((pt, i) => {
      parts.push(G.rbox(w, 0.16, w, 0.06).clone().translate(pt.x, pt.y, pt.z));
      if (i === 0) return;
      const a = pts[i - 1];
      curve.add(new THREE.LineCurve3(a.clone(), pt.clone()));
      const len = a.distanceTo(pt);
      const alongX = a.z === pt.z;
      parts.push(
        (alongX ? G.rbox(len, 0.16, w, 0.06) : G.rbox(w, 0.16, len, 0.06))
          .clone()
          .translate((a.x + pt.x) / 2, BELT_Y, (a.z + pt.z) / 2),
      );
    });
    const mesh = new THREE.Mesh(mergeGeometries(parts, false), p.mat('route', { rough: 0.5 }));
    // Conveyor frame (follows the belt's visibility and pick): steel side rails, legs about every unit,
    // and roller seams across the belt.
    const rails: THREE.BufferGeometry[] = [],
      seams: THREE.BufferGeometry[] = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i];
      const len = a.distanceTo(b);
      if (len < 1e-6) continue;
      const alongX = a.z === b.z;
      const mx = (a.x + b.x) / 2,
        mz = (a.z + b.z) / 2;
      for (const sd of [-1, 1]) {
        const off = sd * (w / 2 + 0.035);
        rails.push(
          (alongX ? G.rbox(len + w, 0.11, 0.06, 0.02) : G.rbox(0.06, 0.11, len + w, 0.02))
            .clone()
            .translate(alongX ? mx : mx + off, BELT_Y + 0.05, alongX ? mz + off : mz),
        );
        const n = Math.max(1, Math.round(len));
        for (let k = 0; k <= n; k++) {
          const u = k / n;
          const x = a.x + (b.x - a.x) * u,
            z = a.z + (b.z - a.z) * u;
          rails.push(
            G.rbox(0.05, BELT_Y - 0.1, 0.05, 0.01)
              .clone()
              .translate(alongX ? x : x + off, (BELT_Y - 0.1) / 2 + 0.1, alongX ? z + off : z),
          );
        }
      }
      for (let d = 0.2; d < len; d += 0.35) {
        const u = d / len;
        const x = a.x + (b.x - a.x) * u,
          z = a.z + (b.z - a.z) * u;
        seams.push(
          (alongX ? G.rbox(0.025, 0.01, w * 0.92, 0.004) : G.rbox(w * 0.92, 0.01, 0.025, 0.004))
            .clone()
            .translate(x, BELT_Y + 0.083, z),
        );
      }
    }
    if (rails.length) {
      const frame = new THREE.Mesh(
        mergeGeometries(rails, false),
        p.mat('metal', { metal: 0.45, rough: 0.35 }),
      );
      frame.castShadow = false;
      frame.receiveShadow = true;
      mesh.add(frame);
    }
    if (seams.length) mesh.add(new THREE.Mesh(mergeGeometries(seams, false), p.mat('dark')));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.pick = { type: 'route', id: rt.from + '-' + rt.to };
    mesh.userData.belt = beltKey(rt.from, rt.to);
    // A belt that carries nothing (its stations are starved) looks idle.
    // Per-belt colour: the shared belt material is cloned first, so one belt's state never repaints the others.
    const tint = (c: string) => {
      mesh.material = (mesh.material as THREE.MeshStandardMaterial).clone();
      (mesh.material as THREE.MeshStandardMaterial).color.set(c);
    };
    if (bf && bf.rate <= 1e-9) tint('#c3c8d2');
    if (bf && pts.length) {
      // Rate label at the middle of the longest straight run.
      let best = 0,
        bl = -1;
      for (let i = 0; i + 1 < pts.length; i++) {
        const l = pts[i].distanceTo(pts[i + 1]);
        if (l > bl) {
          bl = l;
          best = i;
        }
      }
      const mid = pts.length > 1 ? pts[best].clone().lerp(pts[best + 1], 0.5) : pts[0].clone();
      const anchor = new THREE.Object3D();
      anchor.position.copy(mid);
      root.add(anchor);
      const el = stage.label(
        anchor,
        rateText(bf.rate),
        p.theme.colors[role(rt.res)],
        0.5,
        { type: 'route', id: rt.from + '-' + rt.to },
        2,
      );
      el.classList.add('ratelabel');
      el.dataset.testid = 'belt-rate-' + rt.from + '-' + rt.to;
    }
    // Route load (a Scenario what-if): a belt whose supplier cannot keep up with its consumers is red.
    const load = routeLoad(rt.from);
    if (load > 1.01) tint('#dc2626');
    mesh.userData.load = load;
    mesh.scale.y = skipIntro ? 1 : 0.001;
    root.add(mesh);
    stage.pickables.push(mesh);
    const mark = (x: number, z: number, role: string, r = 0.2) =>
      marks.add(part(G.cyl(r, r, 0.06, 16), p.mat(role), x, BELT_Y + 0.1, z, false));
    mark(rt.pts[0][0], rt.pts[0][1], role(rt.res));
    mark(rt.pts.at(-1)![0], rt.pts.at(-1)![1], role(rt.res));
    // Connection points where the belt passes from one plane to the next.
    for (const [x, z] of crossings(rt.pts)) mark(x, z, 'accent', 0.16);
    return { id: rt.from + '-' + rt.to, curve, mesh, res: rt.res, from: rt.from, to: rt.to };
  });
  root.add(compact(marks));

  // Status word on each station tag (like a yard tag: dot, name, status).
  const STATUS: Record<string, string> = {
    Running: '#16a34a',
    Online: '#16a34a',
    Bottleneck: '#d97706',
    Starved: '#dc2626',
    Idle: '#a3abbf',
  };
  // Same rule as the UI panels: Bottleneck (the line's bottleneck), Starved, Running (moving), else Idle.
  const lineStations = new Map(lineNow.stations.map((x) => [x.id, x]));
  const statusOf = new Map<string, string>();
  for (const [id, el] of stationTags) {
    const m = built.get(id)!.m;
    const base = id.split('~')[0];
    const ls = lineStations.get(base);
    const word =
      m.kind === 'power'
        ? 'Online'
        : !ls
          ? 'Idle'
          : lineNow.bottleneck === base
            ? 'Bottleneck'
            : ls.starved
              ? 'Starved'
              : ls.rate > 1e-9
                ? 'Running'
                : 'Idle';
    statusOf.set(id, word);
    const st = document.createElement('em');
    st.className = 'st st-' + word.toLowerCase();
    st.textContent = word;
    el.appendChild(st);
    (el.querySelector('i') as HTMLElement).style.background = STATUS[word];
  }

  const ANCHOR_MAT = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
  const ANCHOR_RIM = new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.35 });
  // Hover and selected: the head lights up.
  const ANCHOR_HI = new THREE.MeshStandardMaterial({
    color: '#60a5fa',
    emissive: '#3b82f6',
    emissiveIntensity: 0.7,
    roughness: 0.3,
  });
  /**
   * An anchor: a white post with a blue ring at its foot and a blue diamond head, taller than the port docks so
   * the two never read alike. `k` scales it (1 on a built belt, bigger as a handle on the belt being edited).
   */
  const anchorPin = (x: number, z: number, k: number) => {
    const g = new THREE.Group();
    g.add(part(G.cyl(0.16 * k, 0.16 * k, 0.05, 16), ANCHOR_RIM, 0, 0.025, 0, false));
    g.add(part(G.cyl(0.045 * k, 0.045 * k, 0.7, 8), ANCHOR_MAT, 0, 0.35, 0, false));
    const head = part(
      cached('anchor-head' + k, () => new THREE.OctahedronGeometry(0.15 * k, 0).scale(1, 1.25, 1)),
      ANCHOR_RIM,
      0,
      0.78,
      0,
      false,
    );
    head.userData.head = true;
    g.add(head);
    g.position.set(x, BELT_Y + 0.08, z);
    return g;
  };
  // Ports: a dock on the footprint edge where each belt attaches. Inputs are white with a blue lip facing in;
  // outputs are blue with a lamp in the station's status colour. Wall ports sit at the gate cell.
  const docks = new THREE.Group();
  const DOCK_WHITE = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
  const DOCK_BLUE = new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.4 });
  const lampMat = new Map<string, THREE.MeshStandardMaterial>();
  const lamp = (c: string) =>
    lampMat.get(c) ??
    lampMat
      .set(c, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.6 }))
      .get(c)!;
  // Flat triangular arrows (local +z points out of the station).
  const ARROW_OUT = cached('dock-arrow-out', () =>
    new THREE.ConeGeometry(0.09, 0.16, 3).rotateX(Math.PI / 2).scale(1, 0.4, 1),
  );
  const ARROW_IN = cached('dock-arrow-in', () =>
    new THREE.ConeGeometry(0.11, 0.18, 3).rotateX(-Math.PI / 2).scale(1, 0.4, 1),
  );
  const FACING: Record<string, number> = {
    north: Math.PI,
    east: Math.PI / 2,
    south: 0,
    west: -Math.PI / 2,
  };
  const live = (id: string) =>
    lineNow.belts.some((b) => (b.from === id || b.to === id) && b.rate > 1e-9);
  for (const m of MACHINES) {
    const word =
      statusOf.get(m.id) ?? (live(m.id) ? 'Running' : m.kind === 'power' ? 'Online' : 'Idle');
    (m.ports ?? []).forEach((port, k) => {
      const [x, z] = portPoint(m, port);
      const side = isGate(m) ? (m.gate === 'inlet' ? 'east' : 'west') : portSide(m, port)!;
      const d = new THREE.Group();
      // Local frame: +z points out of the station; the dock stands just inside the edge, above the belt.
      if (port.dir === 'in') {
        d.add(part(G.rbox(0.58, 0.5, 0.16, 0.04), DOCK_WHITE, 0, 0.25, -0.1));
        d.add(part(G.rbox(0.58, 0.08, 0.2, 0.03), DOCK_BLUE, 0, 0.54, -0.1));
        d.add(part(G.rbox(0.34, 0.2, 0.05, 0.02), DOCK_BLUE, 0, 0.3, -0.005));
        // A blue arrow on the cap points into the station: items go in here.
        d.add(part(ARROW_IN, DOCK_BLUE, 0, 0.6, -0.1));
      } else {
        d.add(part(G.rbox(0.58, 0.5, 0.16, 0.04), DOCK_BLUE, 0, 0.25, -0.1));
        d.add(part(G.rbox(0.2, 0.09, 0.2, 0.03), lamp(STATUS[word] ?? STATUS.Idle), 0, 0.55, -0.1));
        d.add(part(G.rbox(0.34, 0.2, 0.05, 0.02), DOCK_WHITE, 0, 0.3, -0.005));
        // A white arrow beside the lamp points out of the station, along the belt.
        d.add(part(ARROW_OUT, DOCK_WHITE, 0.19, 0.53, -0.1));
      }
      d.rotation.y = FACING[side];
      // Several wall ports share the gate cell: step them along the wall.
      const step = isGate(m) ? (k - ((m.ports?.length ?? 1) - 1) / 2) * 0.55 : 0;
      d.position.set(x, elevOf(m), z + step);
      // Flattened into the docks group so compact() merges them into one mesh per material.
      d.updateMatrix();
      for (const c of [...d.children]) {
        c.applyMatrix4(d.matrix);
        c.castShadow = false;
        docks.add(c);
      }
    });
  }
  root.add(compact(docks));
  // Anchors on built belts: small pins where the belt's fixed waypoints are.
  const pins = new THREE.Group();
  for (const rt of ROUTES) for (const [x, z] of rt.anchors ?? []) pins.add(anchorPin(x, z, 1));
  root.add(compact(pins));

  // Items on belts (owner, round 4; overrides decision 61 for conveyor items): every built belt shows its items at
  // every time level. One low-poly model per shape (cargo `shape:` in the YAML), one InstancedMesh each. The gap
  // follows the belt's rate, the speed is one belt speed (faster with the sim speed, capped), and a belt into the
  // bottleneck ends in a still, touching queue at the input port. Positions come from beltItems.ts.
  // Two-tone items: each part carries a vertex shade that multiplies the cargo colour, so a dark base (a pallet
  // or tray, ~0.3) lifts the item off the belt whatever the cargo colour is.
  const shade = (g: THREE.BufferGeometry, v: number) => {
    const n = g.getAttribute('position').count;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(v), 3));
    return g.index ? g.toNonIndexed() : g;
  };
  const merged = (...gs: THREE.BufferGeometry[]) => mergeGeometries(gs);
  const DARK = 0.28;
  const ITEM_GEO: Record<ItemShape, () => THREE.BufferGeometry> = {
    chunk: () =>
      shade(new THREE.IcosahedronGeometry(0.12, 0).scale(1, 0.7, 0.85).translate(0, 0.08, 0), 1),
    // Two plates on a dark tray.
    slab: () =>
      merged(
        shade(new THREE.BoxGeometry(0.28, 0.03, 0.22).translate(0, 0.015, 0), DARK),
        shade(new THREE.BoxGeometry(0.26, 0.035, 0.2).translate(0, 0.048, 0), 1),
        shade(new THREE.BoxGeometry(0.26, 0.035, 0.2).translate(0.01, 0.086, 0.005), 0.85),
      ),
    // A spool lying across the belt, axis across the travel direction: cargo-coloured windings, dark core.
    coil: () =>
      merged(
        shade(
          new THREE.TorusGeometry(0.075, 0.04, 5, 9).rotateY(Math.PI / 2).translate(0, 0.115, 0),
          1,
        ),
        shade(
          new THREE.CylinderGeometry(0.04, 0.04, 0.18, 6)
            .rotateZ(Math.PI / 2)
            .translate(0, 0.115, 0),
          DARK,
        ),
      ),
    // A small board with a dark chip on it.
    board: () =>
      merged(
        shade(new THREE.BoxGeometry(0.26, 0.03, 0.2).translate(0, 0.015, 0), 1),
        shade(new THREE.BoxGeometry(0.1, 0.03, 0.08).translate(0.03, 0.045, -0.02), DARK),
      ),
    // A crate on a dark pallet.
    crate: () =>
      merged(
        shade(new THREE.BoxGeometry(0.24, 0.04, 0.24).translate(0, 0.02, 0), DARK),
        shade(new THREE.BoxGeometry(0.2, 0.17, 0.2).translate(0, 0.125, 0), 1),
      ),
  };
  /** A built belt's items: its polyline (cumulative lengths), rate gap, queue and instance slots. */
  type Lane = {
    key: string;
    shape: ItemShape;
    pts: THREE.Vector3[];
    cum: number[];
    len: number;
    gap: number;
    queue: number;
    travel: number;
    out: Float32Array;
    n: number;
    colour: THREE.Color;
  };
  const cargoById = new Map(ACTIVE.cargo.map((c) => [c.id, c]));
  const lanes: Lane[] = routes.map((r) => {
    const rt = ROUTES.find((x) => x.from === r.from && x.to === r.to)!;
    const pts = rt.pts.map(([x, z]) => new THREE.Vector3(x, BELT_Y + 0.08, z));
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i - 1].distanceTo(pts[i]));
    const len = cum[cum.length - 1];
    const bf = beltFlow(r.from, r.to);
    const shape = shapeOf(cargoById.get(r.res));
    return {
      key: beltKey(r.from, r.to),
      shape,
      pts,
      cum,
      len,
      gap: itemGap(bf?.rate ?? 0, maxRate),
      queue: queueLength(len, statusOf.get(r.to) === 'Bottleneck' && (bf?.rate ?? 0) > 1e-9),
      // Seeded start, so belts do not move in lockstep.
      travel: (seedOf(r.id) % 997) / 97,
      out: new Float32Array(itemBudget(len)),
      n: 0,
      colour: new THREE.Color(),
    };
  });
  // A light emissive lift, so items read against the belt and its blue trim.
  const itemMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.5,
    flatShading: true,
    emissive: '#ffffff',
    emissiveIntensity: 0.12,
  });
  const items = new Map<ItemShape, THREE.InstancedMesh>();
  for (const shape of ITEM_SHAPES) {
    const cap = lanes.filter((l) => l.shape === shape).reduce((a, l) => a + l.out.length, 0);
    if (!cap) continue;
    const im = new THREE.InstancedMesh(ITEM_GEO[shape](), itemMat, cap);
    im.castShadow = false;
    im.count = 0;
    im.frustumCulled = false;
    root.add(im);
    items.set(shape, im);
  }
  // Boards read as circuit boards (green) whatever the cargo colour; the rest wear their cargo colour.
  const BOARD_GREEN = new THREE.Color('#2f8f4e');
  const paintPackets = () => {
    routes.forEach((r, i) => {
      const l = lanes[i];
      l.colour.copy(l.shape === 'board' ? BOARD_GREEN : new THREE.Color(p.color(role(r.res))));
    });
  };
  paintPackets();
  const mtx = new THREE.Matrix4(),
    pos = new THREE.Vector3(),
    itemScale = new THREE.Vector3();
  let phase = 0;
  let itemShow = 0;
  /** Where an item at distance d along a lane sits, and its heading (yaw). */
  const laneAt = (l: Lane, d: number, out: THREE.Vector3) => {
    let i = 1;
    while (i < l.cum.length - 1 && l.cum[i] < d) i++;
    const a = l.pts[i - 1],
      b = l.pts[i];
    const seg = l.cum[i] - l.cum[i - 1];
    const u = seg > 1e-9 ? (d - l.cum[i - 1]) / seg : 0;
    out.lerpVectors(a, b, u);
    return Math.atan2(b.x - a.x, b.z - a.z);
  };
  const POP = 0.25;
  const used = {} as Record<ItemShape, number>;
  // Items pop up out of the output port and sink into the input port over POP units of belt.
  const placePackets = (show: number) => {
    itemShow = show;
    for (const sh of ITEM_SHAPES) used[sh] = 0;
    for (const l of lanes) {
      const im = items.get(l.shape)!;
      l.n = show > 0 ? itemDistances(l.len, l.gap, l.travel, l.queue, l.out) : 0;
      let k = used[l.shape];
      for (let j = 0; j < l.n; j++) {
        const d = l.out[j];
        const yaw = laneAt(l, d, pos);
        const edge = Math.min(1, d / POP, (l.len - d) / POP);
        const sc = 1.6 * show * Math.max(0.05, edge);
        pos.y -= (1 - edge) * 0.12;
        itemScale.setScalar(sc);
        mtx.makeRotationY(yaw).scale(itemScale).setPosition(pos);
        im.setMatrixAt(k, mtx);
        im.setColorAt(k, l.colour);
        k++;
      }
      used[l.shape] = k;
    }
    for (const [shape, im] of items) {
      im.count = used[shape];
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  };
  // The belt moves: travel grows with the capped belt speed while the line runs; paused, items stand still.
  const advanceItems = (dt: number) => {
    const v = beltSpeed(view.speed) * dt;
    for (const l of lanes) l.travel += v;
  };
  placePackets(skipIntro ? 1 : 0);
  // Movers vs routes (decision 61): routes are the default; forklifts show only when time is slow enough.
  let moverAlpha = 0;
  let moverTime = { time: 's' as import('../../../game/model/time').TimeLevel, rate: 1 };
  const setMoverTime = (time: import('../../../game/model/time').TimeLevel) =>
    (moverTime = { time, rate: levelRate(time) });
  // YAML paths: forklift, conveyor and pedestrian routes of this Floor Plan, drawn as lines with direction arrows.
  const pathGroup = new THREE.Group();
  root.add(pathGroup);
  const pathColour: Record<string, string> = {
    forklift: '#d9822b',
    conveyor: '#4a7fc1',
    pedestrian: '#4f9d69',
  };
  const forklifts: { curve: THREE.CatmullRomCurve3; len: number; n: number }[] = [];
  for (const pth of ACTIVE.factory.paths) {
    const pts = pth.points.map(([x, z]) => new THREE.Vector3(x, BELT_Y + 0.12, z));
    if (pts.length < 2) continue;
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0);
    const colour = pathColour[pth.kind] ?? '#7d846f';
    const mat = new THREE.MeshStandardMaterial({
      color: colour,
      roughness: 0.6,
      transparent: true,
      opacity: 0.85,
    });
    pathGroup.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(
          curve,
          Math.max(8, pts.length * 6),
          0.05 + Math.min(0.12, (pth.capacity ?? 0.2) * 0.3),
          6,
          false,
        ),
        mat,
      ),
    );
    const len = curve.getLength();
    for (let d = 1.2; d < len - 0.3; d += 2.4) {
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 8), mat);
      const at = curve.getPointAt(d / len);
      const dir = curve.getTangentAt(d / len);
      arrow.position.copy(at);
      arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      pathGroup.add(arrow);
    }
    if (pth.kind === 'forklift')
      forklifts.push({
        curve,
        len,
        n: Math.max(1, Math.min(6, Math.round((pth.capacity ?? 0.05) * 40))),
      });
  }
  const fk: { f: (typeof forklifts)[number]; off: number }[] = forklifts.flatMap((f, i) =>
    sampleMovers(f.n, 'forklift:' + i).map((off) => ({ f, off })),
  );
  const fkMesh = new THREE.InstancedMesh(
    G.rbox(0.5, 0.45, 0.8, 0.08),
    new THREE.MeshStandardMaterial({ color: '#d9822b', roughness: 0.5, transparent: true }),
    Math.max(1, fk.length),
  );
  root.add(fkMesh);
  const fkTan = new THREE.Vector3();
  const applyMovers = (dt: number) => {
    const target = moverOpacity({
      physical: true,
      deepZoom: true,
      time: moverTime.time,
      simSecondsPerSecond: moverTime.rate,
      speed: 0.2,
      routeLength: 1,
      frameSeconds: Math.min(0.05, dt || 1 / 60),
    });
    moverAlpha += (target - moverAlpha) * Math.min(1, dt * 6 || 1);
    const show = moverAlpha > MOVER_HIDE_BELOW && shared.flow.matter;
    fkMesh.visible = show && fk.length > 0;
    (fkMesh.material as THREE.MeshStandardMaterial).opacity = moverAlpha;
    fk.forEach(({ f, off }, i) => {
      const u = (phase * 0.06 + off) % 1;
      f.curve.getPointAt(u, pos);
      f.curve.getTangentAt(u, fkTan);
      pos.y += 0.3;
      mtx.makeRotationY(Math.atan2(fkTan.x, fkTan.z)).setPosition(pos);
      mtx.scale(new THREE.Vector3(1, 1, 1));
      fkMesh.setMatrixAt(i, mtx);
    });
    fkMesh.instanceMatrix.needsUpdate = true;
    const rootEl = mountRoot().matches?.('[data-testid=factory3d]')
      ? (mountRoot() as HTMLElement)
      : mountRoot().querySelector<HTMLElement>('[data-testid=factory3d]');
    if (rootEl) {
      rootEl.dataset.movers = target > MOVER_HIDE_BELOW && shared.flow.matter ? 'on' : 'off';
      // Belt items are on at every time level (round 4); only the Matter filter hides them.
      rootEl.dataset.beltItems = shared.flow.matter && itemShow > 0 ? 'on' : 'off';
    }
  };
  // Flow-kind filter: belts and their items are the Matter layer of the board.
  const applyFlow = () => {
    const on = shared.flow.matter;
    for (const r of routes) r.mesh.visible = on;
    for (const im of items.values()) im.visible = on;
    stage.invalidate();
  };
  const offShared = onShared(applyFlow);
  applyFlow();

  let built01 = skipIntro ? 2 : 0;
  const introAt = performance.now();
  stage.animators.push((dt, t) => {
    let busy = false;
    if (built01 < 2) {
      // Wall-clock intro: it ends in about two seconds however slow the frames are (dt is capped per frame).
      const step = Math.max(dt, (performance.now() - introAt) / 1000 - built01);
      built01 += step;
      busy = true;
      for (const b of built.values()) {
        b.pop += step / 0.55;
        const k = clamp01(b.pop);
        b.group.scale.setScalar(Math.max(0.001, easeOutBack(k)));
        b.group.position.y = b.base + (1 - k) * -0.6;
      }
      const draw = clamp01((built01 - 0.9) / 0.8);
      for (const r of routes) r.mesh.scale.y = Math.max(0.001, easeOutBack(draw));
      placePackets(clamp01((built01 - 1.6) / 0.4));
    }
    if (stage.playing) {
      sim.step(dt);
      updateStacks();
      busy = true;
    }
    if (stage.playing && !reduced) {
      for (const b of built.values()) b.tick?.(t);
      phase += dt;
      advanceItems(dt);
      placePackets(1);

      busy = true;
    }
    if (ring.visible && !reduced) {
      ring.scale.setScalar(1 + Math.sin(t * 4) * 0.04);
      busy = true;
    }
    setMoverTime(view.time);
    applyMovers(dt);
    return busy;
  });

  const hud = new Hud(stage, 'board', [
    'Tap a machine, belt or floor plane for details',
    'Drag to orbit · pinch to zoom · two fingers to pan',
    'Everything sits on the grid; belts cross planes at the dots',
    'Unload Port is the inlet, Load Port is the outlet; storage stacks show stock',
    'Palette switches Yard / Diorama / Sky Lab',
  ]);
  let credits = 1240;
  const stats = () =>
    hud.setStats([
      ['bolt', '0.5/s'],
      ['coin', credits.toLocaleString()],
    ]);
  stats();
  const credTimer = setInterval(() => {
    if (!stage.playing || document.hidden) return;
    credits += 55;
    stats();
  }, 1000);

  stage.onTheme = () => {
    paintPackets();
    gridMat.color.set(p.theme.colors.gridLine);
    const dots = container.querySelectorAll<HTMLElement>('.tag i');
    const labelled = MACHINES.filter((m) => !isGate(m));
    // Station dots show status (theme-independent); only the plane tags follow the theme.
    planeTags.forEach((_, i) => (dots[labelled.length + i].style.background = p.theme.colors.a1));
  };
  stage.onPick = (pick) => {
    if (!pick) {
      ring.visible = false;
      hud.close();
      stage.invalidate();
      return;
    }
    const tone = stage.playing ? 'good' : 'idle';
    const status = stage.playing ? 'Running' : 'Paused';
    if (pick.type === 'machine') {
      const b = built.get(pick.id)!;
      ring.position.set(b.group.position.x, b.base + 0.2, b.group.position.z);
      ring.scale.setScalar(isGate(b.m) ? 0.8 : 1);
      ring.visible = true;
      const rows: [string, string][] = [];
      const stock = STOCKS.find((x) => x.id === b.m.id);
      if (stock) {
        rows.push(['Item', SHORT[stock.item]]);
        rows.push(['Stock', Math.floor(sim.get(stock.id)) + ' / ' + stock.cap]);
        rows.push(['Fill', Math.round((sim.get(stock.id) / stock.cap) * 100) + '%']);
        if (b.m.section) rows.push(['Plane', sectionById(b.m.section)!.name]);
        hud.open(b.m.name, tone, status, rows, b.m.note);
        stage.invalidate();
        return;
      }
      if (isGate(b.m)) rows.push(['Role', b.m.gate === 'inlet' ? 'Inlet' : 'Outlet']);
      else {
        const n = counts.get(b.m.id);
        if (n !== undefined) rows.push(['Machines', String(n)]);
        rows.push(['Move', 'Build, then tap it']);
      }
      if (b.m.input) rows.push(['In', SHORT[b.m.input]]);
      if (b.m.output) rows.push(['Out', SHORT[b.m.output]]);
      rows.push(['Rate', b.m.rate]);
      if (b.m.section) rows.push(['Plane', sectionById(b.m.section)!.name]);
      hud.open(b.m.name, tone, status, rows, b.m.note);
    } else if (pick.type === 'plane') {
      const s = sectionById(pick.id)!;
      ring.visible = false;
      hud.open(
        s.name + ' plane',
        'idle',
        'Grid',
        [
          ['Cells', s.size[0] + '×' + s.size[1]],
          ['Items', String(MACHINES.filter((m) => m.section === s.id).length)],
        ],
        'Each plane has its own grid. Items snap to its cells and belts cross between planes at the connection dots.',
      );
    } else {
      const r = routes.find((x) => x.id === pick.id)!;
      ring.visible = false;
      if (scopeState.panel === 'build') return beginBeltEdit(beltKey(r.from, r.to));
      const bf = beltFlow(r.from, r.to);
      const util = bf && bf.capacity > 0 ? Math.round((bf.rate / bf.capacity) * 100) + '%' : '-';
      hud.open((SHORT[r.res] ?? r.res) + ' belt', tone, stage.playing ? 'Flowing' : 'Paused', [
        ['Item', SHORT[r.res] ?? r.res],
        ['From', built.get(r.from)!.m.name],
        ['To', built.get(r.to)!.m.name],
        ['Rate', bf ? rateText(bf.rate) : built.get(r.to)!.m.rate],
        ['Capacity', bf ? rateText(bf.capacity) : '-'],
        ['Utilization', util],
      ]);
    }
    stage.invalidate();
  };
  stage.fit(true);

  // ---- Tree View: same hierarchy as the world map; board rows focus here, world rows open the map ----
  fadeIn();
  const sheetPick = stage.onPick;
  const focusPart = (id: string) => {
    const b = built.get(id);
    if (!b) return;
    tree.toggle(false);
    const v = new THREE.Vector3();
    b.group.getWorldPosition(v);
    stage.focusOn(v.x, 0, v.z);
    sheetPick({ type: 'machine', id });
  };
  const focusPlane = (id: string) => {
    const s = sectionById(id);
    if (!s) return;
    tree.toggle(false);
    const r = sectionRect(s);
    const v = new THREE.Vector3((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2);
    root.localToWorld(v);
    stage.focusOn(v.x, 0, v.z);
    sheetPick({ type: 'plane', id });
  };
  const view3 = { kind: 'floor' as const, site: pageParams().get('site') ?? 'f1' };
  const tree = new TreeView(
    demoTree(),
    (n: TreeNode) => {
      if (n.kind === 'group' || (n.kind === 'item' && !n.ref)) return;
      if (n.kind === 'component' || n.kind === 'item') focusPart(n.ref!);
      else if (n.kind === 'section') focusPlane(n.ref!);
      else if (n.kind === 'factory' && n.ref === 'f1') {
        sheetPick(null);
        stage.fit(true);
        tree.toggle(false);
      } else {
        const focus = n.kind === 'site' || n.kind === 'factory' ? 'site:' + n.ref : n.id;
        goWithFade(pageUrl('world', { focus, from: 'board' }));
      }
    },
    (open) => {
      if (open) {
        hud.close();
        scopeState.flame = false;
      }
    },
    (r, g) => scopeTree(r, g, view3, ACTIVE, scopeState.scope),
    () => systemsIn(ACTIVE, view3, scopeState.scope),
    'Plan',
  );
  hud.addTool('tree', 'Tree view', () => tree.toggle());
  stage.onPick = (pick) => {
    scopeState.selected = pick?.type === 'machine' && !isGate(built.get(pick.id)!.m) ? pick.id : '';
    // In Build a tapped station becomes a ghost to move or turn.
    if (scopeState.panel === 'build' && scopeState.selected) return beginMove(scopeState.selected);
    sheetPick(pick);
    tree.setCurrent(
      !pick
        ? ['fac:f1']
        : pick.type === 'machine'
          ? ['cmp:' + pick.id]
          : pick.type === 'plane'
            ? ['sec:' + pick.id]
            : ['fac:f1'],
    );
  };
  const focus = pageParams().get('focus');
  if (focus?.startsWith('cmp:')) focusPart(focus.slice(4));
  else if (focus?.startsWith('sec:')) focusPlane(focus.slice(4));
  tree.setCurrent(focus ? [focus] : ['fac:f1']);
  // One bottom sheet at a time: a station sheet and the Flame never stack.
  hud.onOpen = () => {
    if (!scopeState.keepView) scopeState.flame = false;
  };
  scopeState.closeSheet = () => hud.close();
  scopeState.closeTree = () => tree.toggle(false);

  // ---- Build: a ghost (a translucent machine) placed by dragging an icon from the palette, or by tapping a
  // station in Build. Drag it, turn it (R or the turn button), then Accept or Reject. Nothing changes before Accept.
  const dom = stage.renderer.domElement;
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const layoutNow = () => ({
    interior: INTERIOR,
    sections: SECTIONS,
    machines: MACHINES,
    routes: ROUTES,
    cables: CABLES,
    crates: CRATES,
    stocks: STOCKS,
    flow: FLOW,
  });
  const ndc = (x: number, y: number) => {
    const r = dom.getBoundingClientRect();
    return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  };
  const floorAt = (x: number, y: number, h: number) => {
    ray.setFromCamera(ndc(x, y), stage.camera);
    plane.constant = -h;
    const v = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, v)) return null;
    return root.worldToLocal(v);
  };
  type Ghost = {
    p: Pending;
    tpl: Machine;
    obj: THREE.Group;
    plate: THREE.Mesh;
    mats: THREE.MeshStandardMaterial[];
    why: string | null;
    shown: boolean;
    hidden?: BuiltM;
  };
  let gh: Ghost | null = null;
  let gdrag: { dx: number; dz: number; id: number } | null = null;
  const bar = document.createElement('div');
  bar.className = 'ghostbar';
  bar.dataset.testid = 'ghost-bar';
  bar.hidden = true;
  bar.innerHTML =
    '<span class="why" data-testid="ghost-why"></span>' +
    '<button data-testid="ghost-rotate" aria-label="Rotate (R)" title="Rotate (R)">' +
    ICONS.rotate +
    '</button>' +
    '<button data-testid="ghost-remove" aria-label="Remove one" title="Remove one">−1</button>' +
    '<button class="no" data-testid="ghost-reject" aria-label="Reject">' +
    ICONS.close +
    '</button>' +
    '<button class="ok" data-testid="ghost-accept" aria-label="Accept">' +
    ICONS.check +
    '</button>';
  document.body?.appendChild(bar);
  const q = (t: string) => bar.querySelector<HTMLButtonElement>('[data-testid=' + t + ']')!;
  const bottomH = () =>
    parseFloat(
      getComputedStyle(container.closest('.f3d') ?? document.documentElement).getPropertyValue(
        '--bottom-h',
      ),
    ) || 0;
  const overMap = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y);
    return y < innerHeight - bottomH() && !!el && (el === dom || !!el.closest('.labels'));
  };
  const elevAt = (m: Machine, cell: Cell) => {
    const s = sectionAt(cell[0] + m.size[0] / 2, cell[1] + m.size[1] / 2);
    return elevOf({ ...m, section: s?.id ?? null });
  };
  const setGhost = (cell: Cell, rot: Rot) => {
    if (!gh) return;
    gh.p = { ...gh.p, cell, rot };
    const m = rotated(gh.tpl, rot);
    const r = tryPending(layoutNow(), gh.p);
    gh.why = r.ok ? null : r.reason;
    gh.obj.position.set(cell[0] + m.size[0] / 2, elevAt(m, cell), cell[1] + m.size[1] / 2);
    gh.obj.rotation.y = (rot * Math.PI) / 2;
    gh.plate.scale.set(m.size[0], 1, m.size[1]);
    gh.plate.rotation.y = -gh.obj.rotation.y;
    const tint = gh.why ? '#d0342c' : '#3aa655';
    (gh.plate.material as THREE.MeshStandardMaterial).color.set(tint);
    for (const mt of gh.mats) mt.emissive.set(tint);
    bar.dataset.state = gh.why ? 'invalid' : 'valid';
    q('ghost-accept').disabled = !!gh.why;
    q('ghost-why').textContent = gh.why ?? '';
    stage.invalidate();
  };
  const makeGhost = (p: Pending, tpl: Machine, hidden?: BuiltM) => {
    dropGhost();
    dropBelt();
    const obj = new THREE.Group();
    const model = machine(tpl.kind as Kind, p_);
    model.group.scale.setScalar(0.8);
    const mats: THREE.MeshStandardMaterial[] = [];
    model.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mt = (mesh.material as THREE.MeshStandardMaterial).clone();
      mt.transparent = true;
      mt.opacity = 0.5;
      mt.depthWrite = false;
      if (mt.emissive) {
        mt.emissiveIntensity = 0.45;
        mats.push(mt);
      }
      mesh.material = mt;
    });
    obj.add(model.group);
    const pm = new THREE.MeshStandardMaterial({
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const plate = new THREE.Mesh(G.rbox(1, 0.05, 1, 0.02), pm);
    plate.position.y = 0.14;
    obj.add(plate);
    root.add(obj);
    if (hidden) hidden.group.visible = false;
    gh = { p, tpl, obj, plate, mats, why: null, shown: !!hidden, hidden };
    // While a ghost is out, labels never catch the finger that drags it.
    container.classList.add('ghosting');
    obj.visible = gh.shown;
    q('ghost-remove').hidden = p.kind !== 'move';
    setGhost(p.cell, p.rot);
    tickBar();
  };
  const p_ = p;
  const dropGhost = () => {
    if (!gh) return;
    root.remove(gh.obj);
    if (gh.hidden) gh.hidden.group.visible = true;
    gh = null;
    gdrag = null;
    bar.hidden = true;
    container.classList.remove('ghosting');
    stage.invalidate();
  };
  let barRaf = 0;
  const tickBar = () => {
    cancelAnimationFrame(barRaf);
    if (!gh) return;
    if (scopeState.panel !== 'build') return dropGhost();
    bar.hidden = !gh.shown || !!gdrag;
    if (!bar.hidden) {
      // Beside the ghost on screen (below it, or above when there is no room), never over it.
      const m = rotated(gh.tpl, gh.p.rot);
      const r = dom.getBoundingClientRect();
      const pts = [-1, 1].flatMap((sx) =>
        [-1, 1].flatMap((sz) =>
          [0, 1.6].map((dy) => {
            const v = gh!.obj.position.clone();
            v.x += (sx * m.size[0]) / 2;
            v.z += (sz * m.size[1]) / 2;
            v.y += dy;
            root.localToWorld(v).project(stage.camera);
            return [r.left + (v.x * 0.5 + 0.5) * r.width, r.top + (-v.y * 0.5 + 0.5) * r.height];
          }),
        ),
      );
      const x0 = Math.min(...pts.map((q) => q[0])),
        x1 = Math.max(...pts.map((q) => q[0]));
      const y0 = Math.min(...pts.map((q) => q[1])),
        y1 = Math.max(...pts.map((q) => q[1]));
      const w = bar.offsetWidth,
        h = bar.offsetHeight;
      const top =
        parseFloat(
          getComputedStyle(container.closest('.f3d') ?? document.documentElement).getPropertyValue(
            '--top-h',
          ),
        ) || 64;
      const floor = innerHeight - bottomH() - h - 6;
      const x = Math.min(innerWidth - w - 6, Math.max(6, (x0 + x1) / 2 - w / 2));
      const y = y1 + 8 <= floor ? y1 + 8 : Math.max(top + 6, y0 - h - 8);
      bar.style.transform = 'translate(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px)';
    }
    barRaf = requestAnimationFrame(tickBar);
  };
  const firstFree = (tpl: Machine): Cell => {
    const L = layoutNow();
    for (const s of SECTIONS) {
      const r = sectionRect(s);
      for (let x = r.x0; x + tpl.size[0] <= r.x1; x++)
        for (let z = r.z0; z + tpl.size[1] <= r.z1; z++)
          if (tryPending(L, { kind: 'new', type: tpl.id, cell: [x, z], rot: tpl.rot }).ok)
            return [x, z];
    }
    return [tpl.cell[0], tpl.cell[1]];
  };
  const beginNew = (type: string, e: PointerEvent | null) => {
    const tpl = MACHINES.find((x) => x.id === type);
    if (!tpl || isGate(tpl)) return;
    scopeState.panel = 'build';
    hud.close();
    if (!e) {
      makeGhost({ kind: 'new', type, cell: firstFree(tpl), rot: tpl.rot }, tpl);
      gh!.shown = true;
      gh!.obj.visible = true;
      return;
    }
    makeGhost({ kind: 'new', type, cell: [tpl.cell[0], tpl.cell[1]], rot: tpl.rot }, tpl);
    gdrag = { dx: 0, dz: 0, id: e.pointerId };
  };
  const beginMove = (id: string) => {
    const b = built.get(id);
    if (!b || isGate(b.m)) return;
    hud.close();
    makeGhost({ kind: 'move', id, cell: [b.m.cell[0], b.m.cell[1]], rot: b.m.rot }, b.m, b);
  };
  scopeState.beginGhost = beginNew;

  // ---- Build: belts. The Belt icon arms belt drawing: drag from a station's output to another station's
  // input; a translucent ghost belt routes along the grid, green when valid, red with a reason when not.
  // Tap an existing belt in Build to remove it or drag it again. Nothing changes before Accept.
  type BeltGhost = {
    from: string | null;
    to: string | null;
    replace?: string;
    obj: THREE.Group | null;
    why: string | null;
    key: number;
    /** The ports the ghost snapped to (kept while free), and the finger points they snap near. */
    fromPort?: string;
    toPort?: string;
    nearFrom?: Cell;
    nearTo?: Cell;
    /** Fixed waypoints, in order: dropped while dragging, moved or removed on a built belt. */
    anchors: Cell[];
    /** The finger on the floor while the free end is not on a station yet. */
    cursor: Cell | null;
  };
  let bg: BeltGhost | null = null;
  let bdrag: { id: number; end: 'from' | 'to' } | null = null;
  // An anchor handle held: dragged, it moves; released without moving, it is removed.
  let adrag: { id: number; i: number; moved: boolean; x: number; y: number } | null = null;
  let beltArmed = false;
  // + 0: no -0 in saved anchors.
  const half = (v: number) => Math.round(v * 2) / 2 + 0;
  const floorCell = (x: number, y: number): Cell | null => {
    const pt = floorAt(x, y, 0);
    if (!pt) return null;
    const I = INTERIOR;
    const c: Cell = [half(pt.x), half(pt.z)];
    return c[0] > I.x0 && c[0] < I.x1 && c[1] > I.z0 && c[1] < I.z1 ? c : null;
  };
  // An anchor cannot sit inside a station footprint.
  const anchorOk = ([x, z]: Cell) =>
    !MACHINES.some(
      (m) =>
        !isGate(m) &&
        x > m.cell[0] &&
        x < m.cell[0] + m.size[0] &&
        z > m.cell[1] &&
        z < m.cell[1] + m.size[1],
    );
  const stationAt = (x: number, y: number): string | null => {
    ray.setFromCamera(ndc(x, y), stage.camera);
    for (const hit of ray.intersectObjects(stage.pickables, true)) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.pick) o = o.parent;
      const pk = o?.userData.pick as { type: string; id: string } | undefined;
      if (pk?.type === 'machine') return pk.id;
    }
    // Near a station counts too: the closest footprint within one cell of the floor point.
    const pt = floorAt(x, y, 0);
    if (!pt) return null;
    let best: string | null = null,
      bd = 1.0;
    for (const m of MACHINES) {
      const dx = Math.max(m.cell[0] - pt.x, 0, pt.x - (m.cell[0] + m.size[0]));
      const dz = Math.max(m.cell[1] - pt.z, 0, pt.z - (m.cell[1] + m.size[1]));
      const d = Math.hypot(dx, dz);
      if (d < bd) {
        bd = d;
        best = m.id;
      }
    }
    return best;
  };
  const clearBeltObj = () => {
    if (bg?.obj) root.remove(bg.obj);
    if (bg) bg.obj = null;
  };
  const dropBelt = () => {
    stage.controls.enabled = true;
    if (!bg) return;
    clearBeltObj();
    bg = null;
    bdrag = null;
    adrag = null;
    beltArmed = false;
    bar.hidden = true;
    container.classList.remove('ghosting');
    stage.invalidate();
  };
  let lastCheck: ReturnType<typeof checkBelt> | null = null;
  const drawBeltGhost = () => {
    if (!bg) return;
    clearBeltObj();
    const L = layoutNow();
    const c = checkBelt(L, ACTIVE, bg.from, bg.to, bg.replace, {
      fromPort: bg.fromPort,
      toPort: bg.toPort,
      nearFrom: bg.nearFrom,
      nearTo: bg.nearTo,
      anchors: bg.anchors,
    });
    lastCheck = c;
    bg.why = c.why;
    if (c.fromPort) bg.fromPort = c.fromPort;
    if (c.toPort) bg.toPort = c.toPort;
    let pts = c.pts;
    const a = MACHINES.find((m) => m.id === bg!.from);
    const pa = a && portOf(a, bg.fromPort);
    const start: Cell | null = a ? (pa ? portPoint(a, pa) : center(a)) : null;
    if (!pts && start && !bg.to) {
      // The free end follows the finger: from the output port through the anchors to the finger.
      const path = [start, ...bg.anchors, ...(bg.cursor ? [bg.cursor] : [])];
      pts = path.length > 1 ? routeVia(L, path) : null;
      if (path.length > 1 && !pts) pts = path;
      bg.why =
        'Drop on a station input' + (bg.anchors.length ? '' : ', or release to drop an anchor');
    }
    if (!pts && a && bg.to) {
      const b = MACHINES.find((m) => m.id === bg!.to);
      if (b) pts = [start ?? center(a), center(b)];
    }
    const g = new THREE.Group();
    if (pts && pts.length > 1) {
      const tint = bg.why ? (bg.to ? '#d0342c' : '#2563eb') : '#3aa655';
      const mat = new THREE.MeshStandardMaterial({
        color: tint,
        emissive: tint,
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const v = pts.map(([x, z]) => new THREE.Vector3(x, BELT_Y + 0.05, z));
      v.forEach((pt, i) => {
        g.add(
          new THREE.Mesh(G.rbox(0.44, 0.18, 0.44, 0.06), mat)
            .translateX(pt.x)
            .translateY(pt.y)
            .translateZ(pt.z),
        );
        if (!i) return;
        const a = v[i - 1];
        const len = a.distanceTo(pt);
        if (len < 1e-6) return;
        const alongX = Math.abs(a.z - pt.z) < 1e-6;
        const seg = new THREE.Mesh(
          alongX ? G.rbox(len, 0.18, 0.44, 0.06) : G.rbox(0.44, 0.18, len, 0.06),
          mat,
        );
        // A leg still diagonal (the finger is between grid lines) is turned to face along it.
        if (Math.abs(a.x - pt.x) > 1e-6 && Math.abs(a.z - pt.z) > 1e-6)
          seg.rotation.y = -Math.atan2(pt.z - a.z, pt.x - a.x);
        seg.position.set((a.x + pt.x) / 2, pt.y, (a.z + pt.z) / 2);
        g.add(seg);
      });
    }
    // Anchor handles: drag to move, tap to remove.
    bg.anchors.forEach(([x, z], i) => {
      const h = anchorPin(x, z, 1.5);
      h.userData.anchor = i;
      g.add(h);
    });
    root.add(g);
    bg.obj = g;
    markAnchors();
    const ok = !bg.why && !!bg.from && !!bg.to;
    bar.dataset.state = ok ? 'valid' : 'invalid';
    q('ghost-accept').disabled = !ok;
    // The ghost shows only the reason when invalid; the rate label appears once the belt is built (owner, 2026-12-13).
    const why =
      bg.why ??
      (bg.anchors.length ? bg.anchors.length + ' anchors: drag to move, tap to remove' : '');
    q('ghost-why').textContent = why;
    q('ghost-rotate').hidden = true;
    q('ghost-remove').hidden = !bg.replace;
    q('ghost-remove').textContent = 'Remove';
    bar.hidden = false;
    stage.invalidate();
  };
  const placeBeltBar = () => {
    if (!bg) return;
    if (scopeState.panel !== 'build') return dropBelt();
    const r = dom.getBoundingClientRect();
    const m = MACHINES.find((x) => x.id === (bg!.to ?? bg!.from));
    let x = r.left + r.width / 2,
      y = r.top + r.height / 2;
    if (m) {
      const c = center(m);
      const v = root.localToWorld(new THREE.Vector3(c[0], 0.5, c[1])).project(stage.camera);
      x = r.left + (v.x * 0.5 + 0.5) * r.width;
      y = r.top + (-v.y * 0.5 + 0.5) * r.height;
    }
    const w = bar.offsetWidth,
      h = bar.offsetHeight;
    bar.style.transform =
      'translate(' +
      Math.min(innerWidth - w - 6, Math.max(6, x - w / 2)).toFixed(0) +
      'px,' +
      Math.min(innerHeight - bottomH() - h - 6, y + 40).toFixed(0) +
      'px)';
  };
  const freshGhost = (): BeltGhost => ({
    from: null,
    to: null,
    obj: null,
    why: null,
    key: 0,
    anchors: [],
    cursor: null,
  });
  const beginBeltTool = (e: PointerEvent | null) => {
    dropGhost();
    dropBelt();
    scopeState.panel = 'build';
    hud.close();
    bg = freshGhost();
    stage.controls.enabled = false;
    beltArmed = true;
    container.classList.add('ghosting');
    if (e) bdrag = { id: e.pointerId, end: 'to' };
    drawBeltGhost();
    q('ghost-why').textContent = 'Drag from a station output to a station input';
  };
  const beginBeltEdit = (key: string) => {
    dropGhost();
    dropBelt();
    hud.close();
    const rt = ROUTES.find((r) => beltKey(r.from, r.to) === key);
    if (!rt) return;
    bg = {
      ...freshGhost(),
      from: rt.from,
      to: rt.to,
      replace: key,
      fromPort: rt.fromPort,
      toPort: rt.toPort,
      anchors: (rt.anchors ?? []).map((p) => [p[0], p[1]] as Cell),
    };
    stage.controls.enabled = false;
    container.classList.add('ghosting');
    drawBeltGhost();
  };
  scopeState.beginBelt = beginBeltTool;
  // The anchor under the mouse, or the one being dragged, lights up its head.
  let hoverAnchor = -1;
  const markAnchors = () => {
    const lit = adrag ? adrag.i : hoverAnchor;
    bg?.obj?.traverse((o) => {
      if (!o.userData.head) return;
      const i = o.parent?.userData.anchor as number | undefined;
      (o as THREE.Mesh).material = i === lit ? ANCHOR_HI : ANCHOR_RIM;
      o.scale.setScalar(i === lit ? 1.2 : 1);
    });
    stage.invalidate();
  };
  const onBeltMove = (e: PointerEvent) => {
    if (bg && !adrag && !bdrag && e.pointerType === 'mouse') {
      const ai = anchorHit(e.clientX, e.clientY);
      if (ai !== hoverAnchor) {
        hoverAnchor = ai;
        markAnchors();
      }
    }
    if (bg && adrag && e.pointerId === adrag.id) {
      if (!adrag.moved && Math.hypot(e.clientX - adrag.x, e.clientY - adrag.y) < 8) return;
      adrag.moved = true;
      const c = floorCell(e.clientX, e.clientY);
      const cur = bg.anchors[adrag.i];
      if (c && anchorOk(c) && (c[0] !== cur[0] || c[1] !== cur[1])) {
        bg.anchors = bg.anchors.map((p, i) => (i === adrag!.i ? c : p));
        drawBeltGhost();
      }
      return;
    }
    if (!bg || !bdrag || e.pointerId !== bdrag.id) return;
    const id = stationAt(e.clientX, e.clientY);
    const pt = floorAt(e.clientX, e.clientY, 0);
    const near: Cell | undefined = pt ? [pt.x, pt.z] : undefined;
    if (bdrag.end === 'to') {
      if (!bg.from) {
        if (id) {
          bg.from = id;
          bg.nearFrom = near;
        }
      } else if (id && id !== bg.from) {
        // Over a station: snap to its nearest free compatible input.
        bg.to = id;
        bg.nearTo = near;
        bg.toPort = undefined;
        bg.cursor = null;
      } else if (!id) {
        bg.to = null;
        bg.toPort = undefined;
        bg.cursor = near ? [near[0], near[1]] : null;
      }
    } else if (id && id !== bg.to) {
      bg.from = id;
      bg.nearFrom = near;
      bg.fromPort = undefined;
    }
    drawBeltGhost();
  };
  const onBeltUp = (e: PointerEvent) => {
    if (bg && adrag && e.pointerId === adrag.id) {
      // A tap on a handle removes the anchor.
      if (!adrag.moved) bg.anchors = bg.anchors.filter((_, i) => i !== adrag!.i);
      adrag = null;
      drawBeltGhost();
      return;
    }
    if (!bdrag || e.pointerId !== bdrag.id) return;
    bdrag = null;
    // Released before reaching a station (for example right after tapping the Belt icon): stay armed.
    if (bg && !bg.from) return;
    // Released on the floor with the free end loose: an anchor drops there and the belt goes on from it.
    if (bg && bg.from && !bg.to && bg.cursor) {
      const c: Cell = [half(bg.cursor[0]), half(bg.cursor[1])];
      const last = bg.anchors.at(-1);
      if (anchorOk(c) && (!last || last[0] !== c[0] || last[1] !== c[1]))
        bg.anchors = [...bg.anchors, c];
      bg.cursor = null;
    }
    if (bg) drawBeltGhost();
  };
  /** The handle under a point (index), or -1. */
  const anchorHit = (x: number, y: number) => {
    if (!bg?.obj) return -1;
    ray.setFromCamera(ndc(x, y), stage.camera);
    for (const hit of ray.intersectObject(bg.obj, true)) {
      let o: THREE.Object3D | null = hit.object;
      while (o && o.userData.anchor === undefined) o = o.parent;
      if (o) return o.userData.anchor as number;
    }
    const pt = floorAt(x, y, 0);
    if (!pt) return -1;
    let best = -1,
      bd = 0.45;
    bg.anchors.forEach(([ax, az], i) => {
      const d = Math.hypot(pt.x - ax, pt.z - az);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  };
  /** Where on the routed ghost a new anchor goes: after the anchors the route passes before the point. */
  const anchorSlot = (c: Cell) => {
    const pts = lastCheck?.pts;
    if (!bg || !pts) return bg?.anchors.length ?? 0;
    const segOf = (p: Cell) => {
      let best = 0,
        bd = Infinity;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, az] = pts[i],
          [bx, bz] = pts[i + 1];
        const t = Math.max(
          0,
          Math.min(
            1,
            ((p[0] - ax) * (bx - ax) + (p[1] - az) * (bz - az)) /
              Math.max(1e-9, (bx - ax) ** 2 + (bz - az) ** 2),
          ),
        );
        const d = Math.hypot(ax + (bx - ax) * t - p[0], az + (bz - az) * t - p[1]);
        if (d < bd - 1e-9) {
          bd = d;
          best = i + t;
        }
      }
      return best;
    };
    const at = segOf(c);
    return bg.anchors.filter((p) => segOf(p) <= at).length;
  };
  globalThis.addEventListener?.('pointermove', onBeltMove);
  globalThis.addEventListener?.('pointerup', onBeltUp);
  globalThis.addEventListener?.('pointercancel', onBeltUp);
  dom.addEventListener(
    'pointerdown',
    (e) => {
      if (!bg || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const id = stationAt(e.clientX, e.clientY);
      const ai = anchorHit(e.clientX, e.clientY);
      if (ai >= 0) {
        adrag = { id: e.pointerId, i: ai, moved: false, x: e.clientX, y: e.clientY };
        markAnchors();
      } else if (beltArmed && !bg.from) {
        if (!id) return;
        bg.from = id;
        const pt = floorAt(e.clientX, e.clientY, 0);
        bg.nearFrom = pt ? [pt.x, pt.z] : undefined;
        bdrag = { id: e.pointerId, end: 'to' };
      } else if (bg.from && bg.to) {
        // Grab the end nearer the finger to drag the belt again; press on the belt's middle to add an anchor.
        const pt = floorAt(e.clientX, e.clientY, 0);
        const a = MACHINES.find((m) => m.id === bg!.from),
          b = MACHINES.find((m) => m.id === bg!.to);
        if (!pt || !a || !b) return;
        const ca = center(a),
          cb = center(b);
        const da = Math.hypot(pt.x - ca[0], pt.z - ca[1]),
          db = Math.hypot(pt.x - cb[0], pt.z - cb[1]);
        const onBelt = bg.obj ? ray.intersectObject(bg.obj, true).length > 0 : false;
        if (!onBelt && Math.min(da, db) > 1.6) return;
        const c: Cell = [half(pt.x), half(pt.z)];
        if (onBelt && Math.min(da, db) > 1.6 && anchorOk(c)) {
          const i = anchorSlot(c);
          bg.anchors = [...bg.anchors.slice(0, i), c, ...bg.anchors.slice(i)];
          adrag = { id: e.pointerId, i, moved: true, x: e.clientX, y: e.clientY };
          drawBeltGhost();
        } else bdrag = { id: e.pointerId, end: da < db ? 'from' : 'to' };
      } else if (bg.from) {
        bdrag = { id: e.pointerId, end: 'to' };
      } else return;
      beltArmed = false;
      e.stopImmediatePropagation();
      dom.setPointerCapture?.(e.pointerId);
    },
    { capture: true },
  );
  const beltTick = () => {
    container.classList.toggle('building', scopeState.panel === 'build');
    // While a belt ghost is out, a drag draws the belt instead of orbiting the camera.
    stage.controls.enabled = !bg;
    if (bg && !gh) {
      bar.hidden = false;
      placeBeltBar();
    }
    requestAnimationFrame(beltTick);
  };
  requestAnimationFrame(beltTick);
  const accept = () => {
    if (!gh || gh.why) return;
    const p = gh.p;
    void scopeState.place(p).then((why) => {
      if (why) hud.toast(why);
    });
  };
  const rotate = () => gh && setGhost(gh.p.cell, ((gh.p.rot + 1) % 4) as Rot);
  q('ghost-accept').onclick = () => {
    if (bg) {
      if (bg.why || !bg.from || !bg.to) return;
      const { from, to, replace, fromPort, toPort, anchors } = bg;
      void scopeState.addBelt(from, to, replace, { fromPort, toPort, anchors }).then((why) => {
        if (why) hud.toast(why);
      });
      return;
    }
    accept();
  };
  q('ghost-reject').onclick = () => (bg ? dropBelt() : dropGhost());
  q('ghost-rotate').onclick = () => rotate();
  q('ghost-remove').onclick = () => {
    if (bg) {
      if (bg.replace) void scopeState.removeBelt(bg.replace);
      return;
    }
    if (!gh || gh.p.kind !== 'move') return;
    const id = gh.p.id;
    if (id.includes('~')) void scopeState.removeAdded(id);
    else if (scopeState.effectiveCount(id) > 1) void scopeState.addMachines(id, -1);
    else hud.toast('A station keeps at least one machine');
  };
  const onMove = (e: PointerEvent) => {
    if (!gh || !gdrag || e.pointerId !== gdrag.id) return;
    const over = overMap(e.clientX, e.clientY);
    if (!gh.shown && !over) return;
    const m = rotated(gh.tpl, gh.p.rot);
    const pt = floorAt(e.clientX, e.clientY, elevAt(m, gh.p.cell));
    if (!pt) return;
    gh.shown = true;
    gh.obj.visible = true;
    const cell: Cell = [
      Math.round(pt.x + gdrag.dx - m.size[0] / 2),
      Math.round(pt.z + gdrag.dz - m.size[1] / 2),
    ];
    if (cell[0] !== gh.p.cell[0] || cell[1] !== gh.p.cell[1]) setGhost(cell, gh.p.rot);
  };
  const onUp = (e: PointerEvent) => {
    if (!gdrag || e.pointerId !== gdrag.id) return;
    gdrag = null;
    if (gh && !gh.shown) dropGhost();
  };
  const onKey = (e: KeyboardEvent) => {
    if (bg && e.key === 'Escape') return dropBelt();
    if (bg && e.key === 'Enter') return q('ghost-accept').click();
    if (!gh || (e.target as HTMLElement)?.closest?.('input, select, textarea')) return;
    if (e.key === 'r' || e.key === 'R') rotate();
    else if (e.key === 'Escape') dropGhost();
    else if (e.key === 'Enter') accept();
  };
  globalThis.addEventListener?.('pointermove', onMove);
  globalThis.addEventListener?.('pointerup', onUp);
  globalThis.addEventListener?.('pointercancel', onUp);
  globalThis.addEventListener?.('keydown', onKey);
  dom.addEventListener(
    'pointerdown',
    (e) => {
      if (bg || !gh || !gh.shown || (e.pointerType === 'mouse' && e.button !== 0)) return;
      ray.setFromCamera(ndc(e.clientX, e.clientY), stage.camera);
      if (!ray.intersectObject(gh.obj, true).length) return;
      const pt = floorAt(e.clientX, e.clientY, gh.obj.position.y);
      if (!pt) return;
      gdrag = { dx: gh.obj.position.x - pt.x, dz: gh.obj.position.z - pt.z, id: e.pointerId };
      e.stopImmediatePropagation();
      dom.setPointerCapture?.(e.pointerId);
    },
    { capture: true },
  );
  // Read-only helpers for tests and screenshots: where a station, a cell or the ghost is on screen.
  if (import.meta.env.DEV || navigator.webdriver) {
    const toScreen = (x: number, y: number, z: number) => {
      const r = dom.getBoundingClientRect();
      const v = root.localToWorld(new THREE.Vector3(x, y, z)).project(stage.camera);
      return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
    };
    (window as unknown as Record<string, unknown>).__f3d = {
      station: (id: string) => {
        const b = built.get(id);
        return b ? toScreen(b.group.position.x, b.base + 0.4, b.group.position.z) : null;
      },
      cell: (x: number, z: number) => toScreen(x, 0.2, z),
      info: () => ({ ...stage.renderer.info.render }),
      cellOf: (id: string) => built.get(id)?.m.cell ?? null,
      rotOf: (id: string) => built.get(id)?.m.rot ?? null,
      ids: () => [...built.keys()],
      dbgRoutes: () =>
        routes.map((r) => [
          r.mesh.visible,
          r.mesh.scale.y,
          r.mesh.parent?.type,
          r.mesh.children.length,
          (r.mesh.material as THREE.MeshStandardMaterial).color.getHexString(),
          shared.flow.matter,
        ]), // DBG
      // Camera pose, for the no-camera-animation test.
      cam: () =>
        [...stage.camera.position.toArray(), ...stage.controls.target.toArray()].map(
          (v) => Math.round(v * 1e4) / 1e4,
        ),
      damping: () => stage.controls.enableDamping,
      // Frame a floor point from a distance (screenshots and close-up checks); instant, like every camera move.
      lookAt: (x: number, z: number, d: number) => {
        stage.controls.target.set(x, 0, z);
        stage.camera.position.set(x + d * 0.35, d * 0.8, z + d * 0.75);
        stage.controls.update();
        stage.invalidate();
      },
      hitGhost: (x: number, y: number) => {
        if (!gh) return false;
        ray.setFromCamera(ndc(x, y), stage.camera);
        return ray.intersectObject(gh.obj, true).length > 0;
      },
      // Test helper: a point on this belt, on screen, as far as possible from the other belts.
      beltPick: (key: string) => {
        const rt = ROUTES.find((r) => beltKey(r.from, r.to) === key);
        if (!rt) return null;
        const samples = (r: (typeof ROUTES)[number]) => {
          const out: { x: number; y: number }[] = [];
          for (let i = 0; i + 1 < r.pts.length; i++)
            for (let k = 1; k < 8; k++) {
              const t = k / 8;
              out.push(
                toScreen(
                  r.pts[i][0] + (r.pts[i + 1][0] - r.pts[i][0]) * t,
                  BELT_Y,
                  r.pts[i][1] + (r.pts[i + 1][1] - r.pts[i][1]) * t,
                ),
              );
            }
          return out;
        };
        // Away from the other belts and the stations (a tap there picks the station), not under a label.
        const others = [
          ...ROUTES.filter((r) => r !== rt).flatMap(samples),
          ...[...built.values()].map((b) =>
            toScreen(b.group.position.x, b.base + 0.4, b.group.position.z),
          ),
        ];
        // The first thing a tap there picks must be this belt (a station in front of it would win).
        const picks = (x: number, y: number) => {
          if (document.elementFromPoint(x, y)?.tagName !== 'CANVAS') return false;
          ray.setFromCamera(ndc(x, y), stage.camera);
          for (const hit of ray.intersectObjects(stage.pickables, true)) {
            let o: THREE.Object3D | null = hit.object;
            while (o && !o.userData.pick) o = o.parent;
            if (o) return o.userData.belt === key;
          }
          return false;
        };
        let best: { x: number; y: number } | null = null,
          bd = -1;
        for (const pnt of samples(rt)) {
          if (!picks(pnt.x, pnt.y)) continue;
          const d = Math.min(...others.map((o) => Math.hypot(o.x - pnt.x, o.y - pnt.y)), 1e9);
          if (d > bd) {
            bd = d;
            best = pnt;
          }
        }
        return best;
      },
      beltGhost: () =>
        bg
          ? {
              from: bg.from,
              to: bg.to,
              replace: bg.replace ?? null,
              why: bg.why,
              drawn: !!bg.obj,
              fromPort: bg.fromPort ?? null,
              toPort: bg.toPort ?? null,
              anchors: bg.anchors.map((p) => [...p]),
              pts: lastCheck?.pts ?? null,
            }
          : null,
      // Ports of a station, on screen, with their grid points.
      ports: (id: string) => {
        const m = MACHINES.find((x) => x.id === id);
        return (m?.ports ?? []).map((pt) => {
          const [x, z] = portPoint(m!, pt);
          return { id: pt.id, dir: pt.dir, cell: [x, z], ...toScreen(x, BELT_Y, z) };
        });
      },
      // A built belt: its ports, anchors and route.
      belt: (key: string) => {
        const rt = ROUTES.find((r) => beltKey(r.from, r.to) === key);
        return rt
          ? {
              fromPort: rt.fromPort ?? null,
              toPort: rt.toPort ?? null,
              anchors: rt.anchors ?? [],
              pts: rt.pts,
            }
          : null;
      },
      // A grid point on screen (for anchors and floor taps).
      at: (x: number, z: number) => toScreen(x, 0, z),
      belts: () => ROUTES.map((r) => beltKey(r.from, r.to)),
      playing: () => stage.playing,
      frameMs: () => Math.round(stage.frameMs),
      softInterval: () => Math.round(stage.softInterval),
      // Items on each built belt: how many, their shape, and where the first one is (world x, y, z). The ghost
      // belt is not built, so it has none.
      beltItems: () =>
        Object.fromEntries(
          lanes.map((l) => {
            const at = new THREE.Vector3();
            if (l.n) laneAt(l, l.out[0], at);
            return [
              l.key,
              {
                count: l.n,
                shape: l.shape,
                queue: l.queue,
                first: l.n ? [at.x, at.y, at.z].map((v) => Math.round(v * 1000) / 1000) : null,
              },
            ];
          }),
        ),
      beltAt: (key: string) => {
        const rt = ROUTES.find((r) => beltKey(r.from, r.to) === key);
        if (!rt) return null;
        let best = 0,
          bl = -1;
        for (let i = 0; i + 1 < rt.pts.length; i++) {
          const l = Math.hypot(rt.pts[i + 1][0] - rt.pts[i][0], rt.pts[i + 1][1] - rt.pts[i][1]);
          if (l > bl) {
            bl = l;
            best = i;
          }
        }
        const [ax, az] = rt.pts[best],
          [bx, bz] = rt.pts[Math.min(best + 1, rt.pts.length - 1)];
        return toScreen((ax + bx) / 2, BELT_Y, (az + bz) / 2);
      },
      ghost: () =>
        gh
          ? {
              ...gh.p,
              why: gh.why,
              shown: gh.shown,
              at: toScreen(gh.obj.position.x, gh.obj.position.y + 0.3, gh.obj.position.z),
            }
          : null,
    };
  }
  if (keepView && savedView) {
    stage.fit(false);
    stage.camera.position.copy(savedView.pos);
    stage.controls.target.copy(savedView.target);
    stage.camera.lookAt(savedView.target);
    stage.controls.update();
    stage.invalidate();
  }
  scopeState.keepView = false;
  if (keepView && scopeState.selected && built.has(scopeState.selected))
    stage.onPick({ type: 'machine', id: scopeState.selected });
  return {
    stage,
    hud,
    dispose() {
      savedView = { pos: stage.camera.position.clone(), target: stage.controls.target.clone() };
      scopeState.closeTree = null;
      scopeState.closeSheet = null;
      scopeState.beginGhost = null;
      scopeState.beginBelt = null;
      globalThis.removeEventListener?.('pointermove', onBeltMove);
      globalThis.removeEventListener?.('pointerup', onBeltUp);
      globalThis.removeEventListener?.('pointercancel', onBeltUp);
      cancelAnimationFrame(barRaf);
      bar.remove();
      globalThis.removeEventListener?.('pointermove', onMove);
      globalThis.removeEventListener?.('pointerup', onUp);
      globalThis.removeEventListener?.('pointercancel', onUp);
      globalThis.removeEventListener?.('keydown', onKey);
      clearInterval(credTimer);
      offShared();
      tree.dispose();
      stage.dispose();
    },
  };
}
