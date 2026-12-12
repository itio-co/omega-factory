import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ACTIVE } from '../../../game/model/active';
import { stationLoad, steadyState } from '../../../game/model/line';
import { applyOverrides } from '../../../game/model/scope';
import {
  rotated,
  tryPending,
  type Cell,
  type Pending,
  type Rot,
} from '../../../game/model/placement';
import { scopeTree, systemsIn } from './treeScope';
import { beltKey, checkBelt, connectedLine } from '../../../game/model/belts';
import { secondsOf } from '../../../game/model/time';
import { scopeState } from '../scope.svelte';
import { MOVER_HIDE_BELOW, levelRate, moverOpacity, sampleMovers } from '../movers';
import { view } from '../view.svelte';
import {
  mountRoot,
  G,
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
  | 'customer';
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
  // Wall gates drawn as their physical form: a loading dock (bay door, platform, bumpers).
  // The inlet is the Unload Port, the outlet is the Load Port.
  if (kind === 'import' || kind === 'export') {
    const c = kind === 'import' ? 'a2' : 'accent';
    const f = kind === 'import' ? 1 : -1;
    // Bay door frame and a door that slides up and down.
    add(part(G.rbox(0.34, 2.1, 0.5, 0.1), p.mat('light'), -0.95, 1.2, 0));
    add(part(G.rbox(0.34, 2.1, 0.5, 0.1), p.mat('light'), 0.95, 1.2, 0));
    add(part(G.rbox(2.3, 0.36, 0.56, 0.1), p.mat(c), 0, 2.35, 0));
    const door = add(
      part(G.rbox(1.55, 1.7, 0.1, 0.04), p.mat('metal', { metal: 0.3, rough: 0.5 }), 0, 1.1, 0),
    );
    for (let k = 0; k < 4; k++)
      add(part(G.rbox(1.5, 0.04, 0.03, 0.01), p.mat('dark'), 0, 0.5 + k * 0.4, 0.06 * f, false));
    // Dock platform on the inside, with a hazard stripe on its lip and two rubber bumpers.
    add(part(G.rbox(2.2, 0.34, 1.1, 0.06), p.mat('slabSide'), 0, 0.3, 0.75 * f));
    add(part(G.rbox(2.2, 0.06, 0.12, 0.02), p.mat('accent'), 0, 0.49, 1.27 * f, false));
    for (const x of [-0.7, 0.7])
      add(part(G.rbox(0.34, 0.22, 0.16, 0.05), p.mat('dark'), x, 0.32, 1.36 * f, false));
    // Small canopy over the bay.
    add(part(G.rbox(2.5, 0.1, 1.0, 0.04), p.mat(c), 0, 2.62, 0.45 * f));
    return {
      group: g,
      tick: (t) => (door.position.y = 1.1 + (Math.sin(t * 0.8) * 0.5 + 0.5) * 0.35),
    };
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
  if (kind === 'storage' || kind === 'buffer') {
    // Pallet rack: deck, four posts, one shelf. Crate stacks are added per storage unit later.
    const w = 2.2;
    add(part(G.rbox(w, 0.12, w, 0.04), p.mat('dark'), 0, 0.3, 0));
    for (const x of [-w / 2 + 0.1, w / 2 - 0.1])
      for (const z of [-w / 2 + 0.1, w / 2 - 0.1])
        add(
          part(G.rbox(0.12, 2.0, 0.12, 0.03), p.mat(kind === 'buffer' ? 'a2' : 'a1'), x, 1.24, z),
        );
    add(
      part(G.rbox(w + 0.1, 0.1, w + 0.1, 0.03), p.mat(kind === 'buffer' ? 'a2' : 'a1'), 0, 2.26, 0),
    );
    return { group: g };
  }
  // customer shop
  add(part(G.rbox(2.0, 1.4, 1.6, 0.2), p.mat('light'), 0, 0.94, 0));
  add(part(G.rbox(2.3, 0.3, 1.9, 0.12), p.mat('accent'), 0, 1.78, 0));
  add(part(G.rbox(1.2, 0.6, 0.1, 0.05), p.mat('glass', { rough: 0.2 }), 0, 0.95, 0.81));
  const sign = add(part(G.rbox(0.8, 0.36, 0.12, 0.06), p.mat('a1'), 0, 2.2, 0.2));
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
        alongX ? G.rbox(len, 0.12, T + 0.08, 0.05) : G.rbox(T + 0.08, 0.12, len, 0.05),
        p.mat('a1'),
        x,
        H + 0.13,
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
    root.add(part(G.rbox(1, 0.04, 2, 0.02), p.mat(role), cx, 0.1, 0, false));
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

  root.add(part(G.rbox(19.4, 1.0, 14.2, 0.45), p.mat('slab'), 0, -0.5, 0));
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

  enclosure(p, root);
  for (const [sid, cx, cz] of CRATES) {
    const e = sectionById(sid)!.elev;
    root.add(part(G.rbox(0.62, 0.62, 0.62, 0.09), p.mat('a3'), cx + 0.5, e + 0.4, cz + 0.5));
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
  MACHINES.forEach((m, i) => {
    const model = machine(m.kind as Kind, p);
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
    }
    stage.label(
      outer,
      m.name,
      p.theme.colors[m.output ?? m.input ?? 'accent'],
      isGate(m) ? 2.6 : 2.7,
      {
        type: 'machine',
        id: m.id,
      },
    );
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
          p.mat(st.item),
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
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.pick = { type: 'route', id: rt.from + '-' + rt.to };
    mesh.userData.belt = beltKey(rt.from, rt.to);
    // A belt that carries nothing (its stations are starved) looks idle.
    if (bf && bf.rate <= 1e-9) (mesh.material as THREE.MeshStandardMaterial).color.set('#b9b3a4');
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
        p.theme.colors[rt.res] ?? '#888',
        0.5,
        { type: 'route', id: rt.from + '-' + rt.to },
        2,
      );
      el.classList.add('ratelabel');
      el.dataset.testid = 'belt-rate-' + rt.from + '-' + rt.to;
    }
    // Route load (a Scenario what-if): a belt whose supplier cannot keep up with its consumers is red.
    const load = routeLoad(rt.from);
    if (load > 1.01) (mesh.material as THREE.MeshStandardMaterial).color.set('#d0342c');
    mesh.userData.load = load;
    mesh.scale.y = skipIntro ? 1 : 0.001;
    root.add(mesh);
    stage.pickables.push(mesh);
    const mark = (x: number, z: number, role: string, r = 0.2) =>
      root.add(part(G.cyl(r, r, 0.06, 16), p.mat(role), x, BELT_Y + 0.1, z, false));
    mark(rt.pts[0][0], rt.pts[0][1], rt.res);
    mark(rt.pts.at(-1)![0], rt.pts.at(-1)![1], rt.res);
    // Connection points where the belt passes from one plane to the next.
    for (const [x, z] of crossings(rt.pts)) mark(x, z, 'accent', 0.16);
    return { id: rt.from + '-' + rt.to, curve, mesh, res: rt.res, from: rt.from, to: rt.to };
  });

  const PER = 4;
  const packets = new THREE.InstancedMesh(
    G.sphere(0.17),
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
  // Packets spawn at the route start (the inlet gate for incoming flow) and shrink into the
  // end point (the outlet gate for outgoing flow).
  const placePackets = (show: number) => {
    routes.forEach((r, i) => {
      for (let k = 0; k < PER; k++) {
        const u = (phase * 0.2 + k / PER + i * 0.13) % 1;
        r.curve.getPointAt(u, pos);
        pos.y += 0.17;
        const s = show * (u < 0.05 ? u / 0.05 : u > 0.95 ? (1 - u) / 0.05 : 1);
        mtx.makeScale(s, s, s).setPosition(pos);
        packets.setMatrixAt(i * PER + k, mtx);
      }
    });
    packets.instanceMatrix.needsUpdate = true;
  };
  placePackets(skipIntro ? 1 : 0);
  // Movers vs routes (decision 61): routes are the default; packets and forklifts show only when time is slow enough.
  const packetMat = packets.material as THREE.MeshStandardMaterial;
  packetMat.transparent = true;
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
    packets.visible = show;
    packetMat.opacity = moverAlpha;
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
    if (rootEl)
      rootEl.dataset.movers = target > MOVER_HIDE_BELOW && shared.flow.matter ? 'on' : 'off';
  };
  // Flow-kind filter: belts and their packets are the Matter layer of the board.
  const applyFlow = () => {
    const on = shared.flow.matter;
    for (const r of routes) r.mesh.visible = on;
    packets.visible = on && moverAlpha > MOVER_HIDE_BELOW;
    stage.invalidate();
  };
  const offShared = onShared(applyFlow);
  applyFlow();

  let built01 = skipIntro ? 2 : 0;
  stage.animators.push((dt, t) => {
    let busy = false;
    if (built01 < 2) {
      built01 += dt;
      busy = true;
      for (const b of built.values()) {
        b.pop += dt / 0.55;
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
    'Palette switches Diorama / Sky Lab',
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
    labelled.forEach(
      (m, i) => (dots[i].style.background = p.theme.colors[m.output ?? m.input ?? 'accent']),
    );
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
    '<button data-testid="ghost-rotate" aria-label="Rotate (R)" title="Rotate (R)">⟳</button>' +
    '<button data-testid="ghost-remove" aria-label="Remove one" title="Remove one">−1</button>' +
    '<button class="no" data-testid="ghost-reject" aria-label="Reject">✗</button>' +
    '<button class="ok" data-testid="ghost-accept" aria-label="Accept">✓</button>';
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
  };
  let bg: BeltGhost | null = null;
  let bdrag: { id: number; end: 'from' | 'to' } | null = null;
  let beltArmed = false;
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
      const dz = Math.max(m.cell[1] - pt.y, 0, pt.y - (m.cell[1] + m.size[1]));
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
    beltArmed = false;
    bar.hidden = true;
    container.classList.remove('ghosting');
    stage.invalidate();
  };
  const drawBeltGhost = () => {
    if (!bg) return;
    clearBeltObj();
    const L = layoutNow();
    const c = checkBelt(L, ACTIVE, bg.from, bg.to, bg.replace);
    bg.why = c.why;
    let pts = c.pts;
    if (!pts && bg.from && bg.to) {
      const a = MACHINES.find((m) => m.id === bg!.from),
        b = MACHINES.find((m) => m.id === bg!.to);
      if (a && b) pts = [center(a), center(b)];
    }
    if (pts && pts.length > 1) {
      const tint = bg.why ? '#d0342c' : '#3aa655';
      const mat = new THREE.MeshStandardMaterial({
        color: tint,
        emissive: tint,
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const g = new THREE.Group();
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
        const alongX = a.z === pt.z;
        const seg = new THREE.Mesh(
          alongX ? G.rbox(len, 0.18, 0.44, 0.06) : G.rbox(0.44, 0.18, len, 0.06),
          mat,
        );
        seg.position.set((a.x + pt.x) / 2, pt.y, (a.z + pt.z) / 2);
        g.add(seg);
      });
      root.add(g);
      bg.obj = g;
    }
    const ok = !bg.why && !!bg.from && !!bg.to;
    bar.dataset.state = ok ? 'valid' : 'invalid';
    q('ghost-accept').disabled = !ok;
    let why = bg.why ?? '';
    if (ok && bg.from && bg.to) {
      // Expected rate: the line with this belt drawn (and the replaced one removed).
      const res = c.res!;
      const e = scopeState.edits;
      const routes = L.routes.filter((r) => !bg!.replace || beltKey(r.from, r.to) !== bg!.replace);
      const withIt = { ...L, routes: [...routes, { from: bg.from, to: bg.to, res, pts: pts! }] };
      try {
        const ln = connectedLine(ACTIVE, scopeState.effective, withIt, true);
        const bf = ln.belts.find((b) => b.from === bg!.from && b.to === bg!.to);
        why = bf ? 'Expected ' + rateText(bf.rate) : '';
      } catch {
        why = '';
      }
      void e;
    }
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
  const beginBeltTool = (e: PointerEvent | null) => {
    dropGhost();
    dropBelt();
    scopeState.panel = 'build';
    hud.close();
    bg = { from: null, to: null, obj: null, why: null, key: 0 };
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
    bg = { from: rt.from, to: rt.to, replace: key, obj: null, why: null, key: 0 };
    stage.controls.enabled = false;
    container.classList.add('ghosting');
    drawBeltGhost();
  };
  scopeState.beginBelt = beginBeltTool;
  const onBeltMove = (e: PointerEvent) => {
    if (!bg || !bdrag || e.pointerId !== bdrag.id) return;
    const id = stationAt(e.clientX, e.clientY);
    if (bdrag.end === 'to') {
      if (!bg.from) {
        if (id) bg.from = id;
      } else if (id && id !== bg.from) bg.to = id;
    } else if (id && id !== bg.to) bg.from = id;
    drawBeltGhost();
  };
  const onBeltUp = (e: PointerEvent) => {
    if (!bdrag || e.pointerId !== bdrag.id) return;
    bdrag = null;
    // Released before reaching a station (for example right after tapping the Belt icon): stay armed.
    if (bg && !bg.from) return;
    if (bg) drawBeltGhost();
  };
  globalThis.addEventListener?.('pointermove', onBeltMove);
  globalThis.addEventListener?.('pointerup', onBeltUp);
  globalThis.addEventListener?.('pointercancel', onBeltUp);
  dom.addEventListener(
    'pointerdown',
    (e) => {
      if (!bg || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const id = stationAt(e.clientX, e.clientY);
      if (beltArmed && !bg.from) {
        if (!id) return;
        bg.from = id;
        bdrag = { id: e.pointerId, end: 'to' };
      } else if (bg.from && bg.to) {
        // Grab the end nearer the finger to drag the belt again.
        const pt = floorAt(e.clientX, e.clientY, 0);
        const a = MACHINES.find((m) => m.id === bg!.from),
          b = MACHINES.find((m) => m.id === bg!.to);
        if (!pt || !a || !b) return;
        const ca = center(a),
          cb = center(b);
        const da = Math.hypot(pt.x - ca[0], pt.y - ca[1]),
          db = Math.hypot(pt.x - cb[0], pt.y - cb[1]);
        const onBelt = bg.obj ? ray.intersectObject(bg.obj, true).length > 0 : false;
        if (!onBelt && Math.min(da, db) > 1.6) return;
        bdrag = { id: e.pointerId, end: da < db ? 'from' : 'to' };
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
      const { from, to, replace } = bg;
      void scopeState.addBelt(from, to, replace).then((why) => {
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
      cellOf: (id: string) => built.get(id)?.m.cell ?? null,
      rotOf: (id: string) => built.get(id)?.m.rot ?? null,
      ids: () => [...built.keys()],
      // Camera pose, for the no-camera-animation test.
      cam: () =>
        [...stage.camera.position.toArray(), ...stage.controls.target.toArray()].map(
          (v) => Math.round(v * 1e4) / 1e4,
        ),
      damping: () => stage.controls.enableDamping,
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
        const others = ROUTES.filter((r) => r !== rt).flatMap(samples);
        let best: { x: number; y: number } | null = null,
          bd = -1;
        for (const pnt of samples(rt)) {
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
          ? { from: bg.from, to: bg.to, replace: bg.replace ?? null, why: bg.why, drawn: !!bg.obj }
          : null,
      belts: () => ROUTES.map((r) => beltKey(r.from, r.to)),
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
