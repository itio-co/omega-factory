import * as THREE from 'three';
import {
  G,
  Hud,
  Palette,
  clamp01,
  detectQuality,
  easeInOutCubic,
  easeOutBack,
  fadeIn,
  goWithFade,
  mountRoot,
  pageUrl,
  part,
  type HudHost,
  type SheetAction,
  pageParams,
  onShared,
  shared,
} from './core';
import { RouteLayer } from './routeLayer';
import { MOVER_HIDE_BELOW, levelRate, moverOpacity } from '../movers';
import { view } from '../view.svelte';
import { quotient, type Arrow, type Obj } from '../../../game/model/category';
import { ACTIVE } from '../../../game/model/active';
import { SITE_UNITS, buildSite } from './siteLayer';
import {
  LEVELS,
  MAX_ALT,
  MIN_ALT,
  altOf,
  distOf,
  levelAt,
  levelIn,
  nearestLevel,
  snapAlt,
  type LevelId,
} from './levels';
import { CONTINENT_CENTRE, findNode, pathTo, pruneBelowPlace, type TreeNode } from './hierarchy';
import { demoTree } from './treeData';
import { ICONS } from './icons';
import { TreeView } from './tree';
import { scopeTree } from './treeScope';
import { scopeState } from '../scope.svelte';
import { NODES, EDGES, type NodeDef, type EdgeDef } from './worldData';
import { EDGE_ROUTES, MODE_NAME, HUBS, gcKm, hubById } from './routes';
import { THEMES, loadThemeId, saveThemeId, type ThemeId } from './themes';
import {
  bboxOf,
  decodePolys,
  fillPolys,
  inPolys,
  lonLatToVec,
  vecToLonLat,
  outlinePolys,
  polyCentre,
  type Country,
  type CountryRaw,
  type Fill,
  type Poly,
  type Region,
  type RegionRaw,
} from './geo';

/** Globe radius in world units. Everything else is sized from it. */
const R = 10;
const FOV = 38;
const LAND_R = R * 1.002;
const LINE_R = R * 1.0045;
const HL_R = R * 1.0035;
const D2R = Math.PI / 180;
const CONTINENTS = [
  'Africa',
  'Antarctica',
  'Asia',
  'Europe',
  'North America',
  'Oceania',
  'South America',
];
/** Site slab size on the map, in world units (the globe radius is 10). */
const SITE_S = 0.04;
/** Sites that have an enterable factory board in this demo. */
const smooth01 = (t: number) => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};
type Crumb = { level: LevelId; id: string; name: string; lon: number; lat: number };

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Flow depth of each node (suppliers 0), used by the logical layout. */
export function layers(nodes: { id: string }[], edges: { from: string; to: string }[]) {
  const depth = new Map(nodes.map((n) => [n.id, 0]));
  for (let i = 0; i < nodes.length; i++)
    for (const e of edges) depth.set(e.to, Math.max(depth.get(e.to)!, depth.get(e.from)! + 1));
  return depth;
}
/** Geography-free layout: layers along one axis, spread across the other, bent slightly into a soft sphere. */
export function logicalLayout(
  nodes: { id: string }[],
  edges: { from: string; to: string }[],
  portrait: boolean,
) {
  const depth = layers(nodes, edges);
  const maxD = Math.max(...depth.values());
  const byLayer = new Map<number, string[]>();
  for (const n of nodes) {
    const d = depth.get(n.id)!;
    byLayer.set(d, [...(byLayer.get(d) ?? []), n.id]);
  }
  const out = new Map<string, THREE.Vector3>();
  const gap = portrait ? 8.5 : 11;
  const spread = portrait ? 7.5 : 7.5;
  for (const [d, ids] of byLayer)
    ids.forEach((id, i) => {
      const main = (d - maxD / 2) * gap;
      const side = (i - (ids.length - 1) / 2) * spread;
      const x = portrait ? side : main;
      const y = portrait ? -main : side;
      out.set(id, new THREE.Vector3(x, y, -(x * x + y * y) * 0.012));
    });
  return out;
}

function model(type: string, p: Palette) {
  const g = new THREE.Group();
  const add = (m: THREE.Object3D) => (g.add(m), m);
  if (type === 'factory') {
    add(part(G.rbox(1.5, 0.14, 1.2, 0.06), p.mat('slabSide'), 0, 0.07, 0, false));
    add(part(G.rbox(1.15, 0.8, 0.85, 0.16), p.mat('a3'), 0, 0.5, 0, false));
    add(part(G.rbox(1.25, 0.16, 0.95, 0.07), p.mat('dark'), 0, 0.98, 0, false));
    add(part(G.cyl(0.11, 0.14, 0.7), p.mat('dark'), -0.4, 1.2, -0.2, false));
    add(
      part(
        G.rbox(0.34, 0.3, 0.05, 0.03),
        p.mat('glass', { emissive: 'glow', intensity: 0.3, rough: 0.2 }),
        0.2,
        0.55,
        0.44,
        false,
      ),
    );
  } else if (type === 'supplier') {
    add(part(G.rbox(1.3, 0.14, 1.3, 0.06), p.mat('slabSide'), 0, 0.07, 0, false));
    for (const [x, z, r] of [
      [-0.25, 0.1, 0.38],
      [0.28, -0.2, 0.3],
      [0.2, 0.35, 0.2],
    ]) {
      const m = add(part(G.ico(r), p.mat('ore', { rough: 0.9 }), x, r * 0.9 + 0.1, z, false));
      m.rotation.set(x, z, 0.4);
    }
  } else {
    add(part(G.rbox(1.3, 0.14, 1.3, 0.06), p.mat('slabSide'), 0, 0.07, 0, false));
    add(part(G.rbox(1.0, 0.7, 0.85, 0.12), p.mat('light'), 0, 0.5, 0, false));
    add(part(G.rbox(1.15, 0.16, 1.0, 0.07), p.mat('accent'), 0, 0.95, 0, false));
  }
  return g;
}

type NodeObj = {
  def: NodeDef;
  root: THREE.Group;
  phys: THREE.Vector3;
  normalQ: THREE.Quaternion;
  pop: number;
  country: string;
  label: HTMLElement;
  site: THREE.Group;
};
type EdgeObj = {
  def: EdgeDef;
  mesh: THREE.Mesh;
  curve: THREE.QuadraticBezierCurve3;
  len: number;
  packets: THREE.Mesh[];
};
type View = { lon: number; lat: number; dist: number };
type Tween = { t: number; dur: number; from: View; to: View; b0: number; b1: number };
type RegionState = {
  status: 'loading' | 'ready' | 'none';
  used: number;
  regions: Region[];
  fill?: THREE.Mesh;
  lines?: THREE.LineSegments;
  ranges: { s: number; e: number; shade: number }[];
};

const hubName = (id: string) => hubById(id).name;
const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

class Globe implements HudHost {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
  palette = new Palette(THEMES[loadThemeId()]);
  quality = detectQuality();
  playing = true;
  hud!: Hud;
  private sun = new THREE.DirectionalLight();
  private hemi = new THREE.HemisphereLight();
  private globeGroup = new THREE.Group();
  private net = new THREE.Group();
  private regionGroup = new THREE.Group();
  private labelLayer: HTMLElement;
  private ocean!: THREE.Mesh;
  private atmos!: THREE.Mesh;
  private land: THREE.Mesh | null = null;
  private borders: THREE.LineSegments | null = null;
  private borderMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.8 });
  private regionLineMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.9 });
  private hlFillMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  private hlLineMat = new THREE.LineBasicMaterial();
  private hl: THREE.Object3D[] = [];
  private ring: THREE.Mesh;
  private countries: Country[] = [];
  private countryColor: number[] = [];
  private regions = new Map<string, RegionState>();
  private hidden = new Set<string>();
  private nodes: NodeObj[] = [];
  private edges: EdgeObj[] = [];
  private pickables: THREE.Object3D[] = [];
  private edgePick: THREE.Object3D[] = [];
  private routes!: RouteLayer;
  private selSeg = 0;
  private level: LevelId = 1;
  private badges: { el: HTMLElement; key: string; ids: string[]; pos: THREE.Vector3 }[] = [];
  private crumbEl: HTMLElement;
  private crumbSig = '';
  private crumbs: Crumb[] = [];
  private snapT = 0;
  /** Logical view: discrete zoom. Expanded cluster ids, outermost first; everything else is collapsed. */
  logExpanded: string[] = [];
  get model() {
    return ACTIVE;
  }
  private clusters = new Map<
    string,
    {
      mesh: THREE.Object3D;
      label: HTMLElement;
      members: string[];
      name: string;
      pos: THREE.Vector3;
    }
  >();
  private aggGroup = new THREE.Group();
  private logTw: { t: number; from: Map<string, THREE.Vector3> } | null = null;
  private logCrumbSig = '';
  private nPtr = 0;
  /** Tree View sync: candidate row ids, deepest first. */
  onSync: (ids: string[]) => void = () => {};
  /** The map's hierarchy ends at a Place. */
  tree: TreeNode = pruneBelowPlace(demoTree());
  private logPos = new Map<string, THREE.Vector3>();
  private portrait = false;
  private mode: 'physical' | 'logical' = 'physical';
  private b = 0;
  private lastEdgeB = -1;
  private cam: View = { lon: 100.5, lat: 15, dist: 27 };
  private tDist = 27;
  private vLon = 0;
  private vLat = 0;
  private dragging = false;
  private tw: Tween | null = null;
  private saved: View | null = null;
  private sel: { kind: 'node' | 'edge' | 'geo'; id: string } | null = null;
  private dirty = true;
  private camDirty = true;
  private lodAt = 0;
  private lodWanted = true;
  private regionsOn = false;
  private phase = 0;
  private renders = 0;
  private w = 1;
  private h = 1;

  static create(container: HTMLElement) {
    try {
      const probe = document.createElement('canvas');
      if (!probe.getContext('webgl2') && !probe.getContext('webgl')) throw new Error('no webgl');
      return new Globe(container);
    } catch {
      container.innerHTML =
        '<div class="nogl"><strong>3D is not available</strong><span>This browser or device could not start WebGL. Try Chrome, or turn on hardware acceleration.</span></div>';
      return null;
    }
  }

  get theme() {
    return this.palette.theme;
  }

  private constructor(private container: HTMLElement) {
    const q = this.quality;
    this.renderer = new THREE.WebGLRenderer({
      antialias: !q.touch || q.dpr < 1.5,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(q.dpr);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.info.autoReset = false;
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);
    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'labels';
    container.appendChild(this.labelLayer);
    this.crumbEl = document.createElement('nav');
    this.crumbEl.className = 'crumbs';
    this.crumbEl.setAttribute('aria-label', 'Zoom level');
    container.appendChild(this.crumbEl);

    this.scene.add(this.hemi, this.sun, this.globeGroup, this.net);
    this.globeGroup.add(this.regionGroup);
    this.ocean = new THREE.Mesh(
      new THREE.SphereGeometry(R, 96, 64),
      new THREE.MeshStandardMaterial({ roughness: 0.55 }),
    );
    this.atmos = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.04, 64, 40),
      new THREE.MeshBasicMaterial({
        side: THREE.BackSide,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      }),
    );
    this.globeGroup.add(this.ocean, this.atmos);
    this.ring = part(
      G.torus(0.75, 0.05),
      this.palette.mat('ring', { emissive: 'ring', intensity: 0.6 }),
      0,
      0.05,
      0,
      false,
    );
    this.ring.rotation.x = Math.PI / 2;
    this.ring.visible = false;

    this.applyTheme();
    this.buildNodes();
    this.bindInput();
    new ResizeObserver(() => this.resize()).observe(container);
    document.addEventListener('visibilitychange', () => this.invalidate());
    if (pageParams().get('perf') === '1') this.perfReadout();
    this.resize();
    this.applyCamera();
    void this.loadCountries();
    requestAnimationFrame(this.frame);
  }

  // ---------- theme ----------
  setTheme(id: ThemeId) {
    this.palette.setTheme(THEMES[id]);
    saveThemeId(id);
    this.applyTheme();
    this.invalidate();
  }
  private applyTheme() {
    const t = this.palette.theme;
    const c = t.colors;
    this.scene.background = new THREE.Color(c.bg);
    this.sun.color.set(t.sun.color);
    this.sun.intensity = t.sun.intensity;
    this.hemi.color.set(t.hemi.sky);
    this.hemi.groundColor.set(t.hemi.ground);
    this.hemi.intensity = t.hemi.intensity;
    (this.ocean.material as THREE.MeshStandardMaterial).color.set(c.ocean);
    (this.atmos.material as THREE.MeshBasicMaterial).color.set(c.atmos);
    this.borderMat.color.set(c.border);
    this.regionLineMat.color.set(c.regionLine);
    this.hlFillMat.color.set(c.hl);
    this.hlLineMat.color.set(c.hl);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', c.bg);
    this.paintAll();
    this.routes?.recolour();
    for (const n of this.nodes)
      n.label.querySelector('i')!.setAttribute('style', 'background:' + this.dot(n.def));
  }
  private dot(d: NodeDef) {
    const c = this.palette.theme.colors;
    return d.type === 'factory' ? c.accent : d.type === 'supplier' ? c.ore : c.a1;
  }
  private landColor(idx: number, shade = 0) {
    const c = this.palette.color(['landA', 'landB', 'landC', 'landD'][idx % 4]);
    if (shade > 0) c.lerp(new THREE.Color('#ffffff'), shade);
    else if (shade < 0) c.lerp(new THREE.Color('#2c3a2c'), -shade);
    return c;
  }
  private paintRange(geo: THREE.BufferGeometry, s: number, e: number, c: THREE.Color) {
    const a = geo.getAttribute('color') as THREE.BufferAttribute;
    for (let i = s; i < e; i++) a.setXYZ(i, c.r, c.g, c.b);
    a.needsUpdate = true;
  }
  private paintAll() {
    if (this.land)
      this.countries.forEach((c, i) =>
        this.paintRange(
          this.land!.geometry,
          c.range[0],
          c.range[1],
          this.landColor(this.countryColor[i]),
        ),
      );
    for (const [code, st] of this.regions) {
      if (!st.fill) continue;
      const base = this.countryColor[this.countries.findIndex((c) => c.a === code)] ?? 0;
      st.ranges.forEach((r) =>
        this.paintRange(st.fill!.geometry, r.s, r.e, this.landColor(base, r.shade)),
      );
    }
  }

  // ---------- data ----------
  private async loadCountries() {
    const res = await fetch(new URL('./geo/countries.json', document.baseURI));
    const data = (await res.json()) as { q: number; c: CountryRaw[] };
    const fill: Fill = { pos: [], col: [] };
    const lines: number[] = [];
    this.countries = data.c.map((raw, i) => {
      const polys = decodePolys(raw.p, data.q);
      const start = fill.pos.length / 3;
      this.countryColor[i] = [...raw.a].reduce((s, ch) => s + ch.charCodeAt(0), 0) % 4;
      fillPolys(polys, LAND_R, [0, 0, 0], fill, 3);
      outlinePolys(polys, LINE_R, lines, 2);
      return {
        a: raw.a,
        n: raw.n,
        continent: raw.k,
        regionCount: raw.r,
        polys,
        bbox: polys.map(bboxOf),
        range: [start, fill.pos.length / 3] as [number, number],
      };
    });
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(fill.pos);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // Sphere normals are the unit position, so no per-triangle normal pass is needed.
    const nrm = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) {
      const l = Math.hypot(pos[i], pos[i + 1], pos[i + 2]) || 1;
      nrm[i] = pos[i] / l;
      nrm[i + 1] = pos[i + 1] / l;
      nrm[i + 2] = pos[i + 2] / l;
    }
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    this.land = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    );
    this.globeGroup.add(this.land);
    this.rebuildLandIndex();
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lines), 3));
    this.borders = new THREE.LineSegments(lg, this.borderMat);
    this.globeGroup.add(this.borders);
    this.paintAll();
    for (const n of this.nodes) n.country = this.countryAt(n.def.lon, n.def.lat)?.a ?? '';
    this.lodWanted = true;
    this.invalidate();
    console.info(
      'globe: ' + fill.pos.length / 9 + ' tris, ' + lines.length / 6 + ' border segments',
    );
  }
  private rebuildLandIndex() {
    if (!this.land) return;
    const idx: number[] = [];
    for (const c of this.countries) {
      if (this.hidden.has(c.a)) continue;
      for (let i = c.range[0]; i < c.range[1]; i++) idx.push(i);
    }
    this.land.geometry.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  }
  countryAt(lon: number, lat: number) {
    for (const c of this.countries) if (inPolys(c.polys, c.bbox, lon, lat)) return c;
    return null;
  }
  private regionAt(code: string, lon: number, lat: number) {
    const st = this.regions.get(code);
    if (st?.status !== 'ready') return null;
    return st.regions.find((r) => inPolys(r.polys, r.bbox, lon, lat)) ?? null;
  }

  private async loadRegions(c: Country) {
    const st: RegionState = { status: 'loading', used: performance.now(), regions: [], ranges: [] };
    this.regions.set(c.a, st);
    try {
      const res = await fetch(new URL('./geo/regions/' + c.a + '.json', document.baseURI));
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { r: RegionRaw[] };
      const fill: Fill = { pos: [], col: [] };
      const lines: number[] = [];
      data.r.forEach((raw, i) => {
        const polys = decodePolys(raw.p, 100);
        const bbox = polys.map(bboxOf);
        const s = fill.pos.length / 3;
        fillPolys(polys, LAND_R * 1.0002, [0, 0, 0], fill, 2);
        outlinePolys(polys, LINE_R * 0.9999, lines, 1);
        st.ranges.push({ s, e: fill.pos.length / 3, shade: [0.12, -0.08, 0.04, -0.14][i % 4] });
        st.regions.push({
          n: raw.n,
          t: raw.t,
          polys,
          bbox,
          range: [s, fill.pos.length / 3],
          centre: polyCentre(polys, bbox),
        });
      });
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(fill.pos);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const nrm = new Float32Array(pos.length);
      for (let i = 0; i < pos.length; i += 3) {
        const l = Math.hypot(pos[i], pos[i + 1], pos[i + 2]) || 1;
        nrm.set([pos[i] / l, pos[i + 1] / l, pos[i + 2] / l], i);
      }
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
      st.fill = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
      );
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lines), 3));
      st.lines = new THREE.LineSegments(lg, this.regionLineMat);
      this.regionGroup.add(st.fill, st.lines);
      st.status = 'ready';
      this.paintAll();
      this.lodWanted = true;
    } catch {
      st.status = 'none';
    }
    this.invalidate();
  }

  /** Countries near the middle of the screen, sampled on the sphere around the camera centre. */
  private visibleCountries() {
    const ha = Math.acos(R / this.cam.dist);
    const found = new Map<string, Country>();
    const lat0 = this.cam.lat * D2R,
      lon0 = this.cam.lon * D2R;
    const sample = (a: number, brg: number) => {
      const lat = Math.asin(
        Math.sin(lat0) * Math.cos(a) + Math.cos(lat0) * Math.sin(a) * Math.cos(brg),
      );
      const lon =
        lon0 +
        Math.atan2(
          Math.sin(brg) * Math.sin(a) * Math.cos(lat0),
          Math.cos(a) - Math.sin(lat0) * Math.sin(lat),
        );
      const c = this.countryAt(wrap(lon / D2R), lat / D2R);
      if (c) found.set(c.a, c);
    };
    sample(0, 0);
    for (const f of [0.35, 0.7]) for (let k = 0; k < 8; k++) sample(ha * f, (k * Math.PI) / 4);
    return [...found.values()];
  }
  private updateLod() {
    const alt = this.cam.dist / R - 1;
    const near = this.mode === 'physical' && this.b < 0.01;
    const want = near && (this.regionsOn ? alt < 1.1 : alt < 0.9);
    if (want) {
      const now = performance.now();
      for (const c of this.visibleCountries()) {
        const st = this.regions.get(c.a);
        if (st) st.used = now;
        else if (c.regionCount > 1) void this.loadRegions(c);
      }
      // Keep at most 12 region sets in memory.
      const ready = [...this.regions.entries()]
        .filter(([, s]) => s.status === 'ready')
        .sort((a, b) => a[1].used - b[1].used);
      while (ready.length > 12) {
        const [code, st] = ready.shift()!;
        for (const o of [st.fill, st.lines]) {
          if (!o) continue;
          this.regionGroup.remove(o);
          o.geometry.dispose();
        }
        this.regions.delete(code);
      }
    }
    this.regionsOn = want;
    this.regionGroup.visible = want;
    const next = new Set<string>();
    if (want) for (const [code, st] of this.regions) if (st.status === 'ready') next.add(code);
    if (next.size !== this.hidden.size || [...next].some((c) => !this.hidden.has(c))) {
      this.hidden = next;
      this.rebuildLandIndex();
    }
    for (const [code, st] of this.regions) {
      if (st.fill) st.fill.visible = st.lines!.visible = want;
      void code;
    }
    this.invalidate();
  }

  // ---------- nodes and edges ----------
  private buildNodes() {
    this.net.add(this.ring);
    NODES.forEach((def, i) => {
      const root = new THREE.Group();
      const m = model(def.type, this.palette);
      root.add(m);
      const proxy = new THREE.Mesh(
        new THREE.SphereGeometry(1.1, 8, 6),
        new THREE.MeshBasicMaterial(),
      );
      proxy.position.y = 0.6;
      proxy.visible = false;
      root.add(proxy);
      root.userData.pick = { kind: 'node', id: def.id };
      const phys = lonLatToVec(def.lon, def.lat, R * 1.004);
      const normalQ = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        phys.clone().normalize(),
      );
      const label = document.createElement('button');
      label.className = 'tag';
      label.innerHTML = '<i></i><span></span>';
      label.querySelector('span')!.textContent = def.name;
      label.querySelector('i')!.setAttribute('style', 'background:' + this.dot(def));
      label.addEventListener('click', () => this.selectNode(def.id));
      this.labelLayer.appendChild(label);
      this.net.add(root);
      this.pickables.push(root);
      const site = new THREE.Group();
      site.add(buildSite(def.type, this.palette));
      site.position.copy(phys);
      site.quaternion
        .copy(normalQ)
        .multiply(
          new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 1, 0),
            this.portBearing(def, phys, normalQ),
          ),
        );
      site.visible = false;
      this.net.add(site);
      this.nodes.push({
        def,
        root,
        phys,
        normalQ,
        pop: this.quality.reducedMotion ? 1 : -0.6 - i * 0.12,
        country: '',
        label,
        site,
      });
    });
    for (const def of EDGES) {
      const mesh = new THREE.Mesh(
        new THREE.BufferGeometry(),
        this.palette.mat(def.res, { rough: 0.5 }),
      );
      mesh.userData.pick = { kind: 'edge', id: def.from + '-' + def.to };
      this.net.add(mesh);
      this.edgePick.push(mesh);
      const packets: THREE.Mesh[] = [];
      const n = Math.max(2, Math.round(def.vol / 5));
      for (let k = 0; k < n; k++) {
        const pk = part(
          G.rbox(1, 1, 1, 0.25),
          this.palette.mat(def.res, { emissive: def.res, intensity: 0.25 }),
          0,
          0,
          0,
          false,
        );
        this.net.add(pk);
        packets.push(pk);
      }
      this.edges.push({ def, mesh, curve: new THREE.QuadraticBezierCurve3(), len: 1, packets });
    }
    this.buildBadges();
    this.routes = new RouteLayer(this.palette, R);
    this.net.add(this.routes.group);
    this.logPos = this.logLayout(this.portrait);
    this.updateNodes();
    this.rebuildEdges(true);
    this.syncRoutes();
  }
  /** Physical view draws the real routes; the logical view keeps the flow graph. The flow-kind filter hides a root. */
  syncRoutes() {
    const flow = this.b > 0.15;
    this.routes.group.visible = this.b < 0.999 && shared.flow.matter;
    this.routes.group.scale.setScalar(Math.max(0.001, 1 - this.b));
    const lg = this.mode === 'logical';
    for (const e of this.edges) {
      const v =
        flow &&
        shared.flow[e.def.root] &&
        !(lg && (this.clustered(e.def.from) || this.clustered(e.def.to)));
      e.mesh.visible = v;
      for (const p of e.packets) p.visible = v && this.moverAlpha > MOVER_HIDE_BELOW;
    }
    if (!this.aggGroup.parent) this.net.add(this.aggGroup);
    this.aggGroup.visible = lg && this.b > 0.5 && !this.logTw;
  }
  private zoomK() {
    return clamp01((this.cam.dist / R - 1 - 0.05) / 1.2);
  }
  private nodeScale() {
    const altU = Math.max(0, this.cam.dist - R);
    const low = THREE.MathUtils.lerp(0.04, 1, smooth01((altU - 0.15) / 1.05));
    const phys = (0.16 + 0.55 * this.zoomK()) * low;
    return THREE.MathUtils.lerp(phys, 1.9, this.b);
  }
  private posOf(n: NodeObj, out = new THREE.Vector3()) {
    const lp = this.logPos.get(n.def.id)!;
    const tw = this.logTw;
    const l = tw
      ? tw.from
          .get(n.def.id)!
          .clone()
          .lerp(lp, easeInOutCubic(clamp01(tw.t)))
      : lp;
    return out.copy(n.phys).lerp(l, this.b);
  }
  private updateNodes() {
    const s0 = this.nodeScale();
    const idq = new THREE.Quaternion();
    for (const n of this.nodes) {
      const k = clamp01(n.pop);
      this.posOf(n, n.root.position);
      n.root.quaternion.copy(n.normalQ).slerp(idq, this.b);
      const hide =
        this.mode === 'logical' && this.clustered(n.def.id) ? this.b * tw1(this.logTw) : 0;
      n.root.scale.setScalar(Math.max(0.001, easeOutBack(k) * s0 * (1 - hide)));
      n.root.visible = k > 0 && (this.b > 0.5 || this.cam.dist - R > 0.45);
    }
    this.updateSites();
    const kc = this.mode === 'logical' ? this.b * tw1(this.logTw) : 0;
    for (const c of this.clusters.values()) {
      c.mesh.position.copy(c.pos);
      c.mesh.scale.setScalar(Math.max(0.001, kc * 1.2));
      c.mesh.visible = kc > 0.01;
    }
  }
  /** The 3D site block replaces the node model when the camera is close. */
  private updateSites() {
    const altU = this.cam.dist - R;
    const on = this.mode === 'physical' && this.b < 0.01 && altU < 1.0;
    const dir = lonLatToVec(this.cam.lon, this.cam.lat, 1);
    const k = clamp01((1.0 - altU) / 0.4);
    for (const n of this.nodes) {
      const near = on && n.pop > 0.5 && n.phys.clone().normalize().dot(dir) > 0.9;
      n.site.visible = near;
      if (near) n.site.scale.setScalar(Math.max(1e-4, (SITE_S / SITE_UNITS) * k));
    }
  }
  private nodeById(id: string) {
    return this.nodes.find((n) => n.def.id === id)!;
  }
  private makeCurve(e: EdgeObj) {
    const a = this.nodeById(e.def.from),
      b = this.nodeById(e.def.to);
    const p0 = this.posOf(a),
      p1 = this.posOf(b);
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    const angle = a.phys.angleTo(b.phys);
    const lift = 0.4 + R * 0.28 * angle;
    const chordR = mid.length();
    const cR = Math.max(chordR, 2 * (R + lift) - chordR);
    const ctrl = mid.clone().lerp(mid.clone().normalize().multiplyScalar(cR), 1 - this.b);
    return new THREE.QuadraticBezierCurve3(p0, ctrl, p1);
  }
  private rebuildEdges(force = false) {
    if (!force && Math.abs(this.b - this.lastEdgeB) < 0.004) return;
    this.lastEdgeB = this.b;
    for (const e of this.edges) {
      e.curve = this.makeCurve(e);
      e.len = e.curve.getLength();
      const r = THREE.MathUtils.lerp(0.03 + 0.006 * e.def.vol, 0.1 + 0.022 * e.def.vol, this.b);
      e.mesh.geometry.dispose();
      e.mesh.geometry = new THREE.TubeGeometry(e.curve, 48, r, 6, false);
    }
  }
  private moverAlpha = 0;
  private placePackets(dt: number) {
    this.phase += this.playing ? dt : 0;
    const pos = new THREE.Vector3(),
      tan = new THREE.Vector3();
    const size = THREE.MathUtils.lerp(0.12 + 0.2 * this.zoomK(), 0.55, this.b);
    if (this.routes.group.visible) {
      // Movers vs routes (decision 61): ships, trucks, trains and planes show individually only in the Physical view,
      // at close zoom, when time is slow enough; otherwise only the routes (thickness = volume, colour = congestion).
      const target = moverOpacity({
        physical: this.mode === 'physical' && this.b < 0.01,
        deepZoom: this.level >= 5,
        time: view.time,
        simSecondsPerSecond: levelRate(view.time),
        speed: 1.5,
        routeLength: 5,
        frameSeconds: Math.min(0.05, dt || 1 / 60),
      });
      this.moverAlpha += (target - this.moverAlpha) * Math.min(1, dt * 6);
      this.routes.setMoverAlpha(this.moverAlpha > MOVER_HIDE_BELOW ? this.moverAlpha : 0);
      const rootEl = mountRoot().matches?.('[data-testid=factory3d]')
        ? (mountRoot() as HTMLElement)
        : mountRoot().querySelector<HTMLElement>('[data-testid=factory3d]');
      if (rootEl)
        rootEl.dataset.movers =
          target > MOVER_HIDE_BELOW && this.routes.group.visible ? 'on' : 'off';
      this.routes.place(this.phase, 0.22 + 0.34 * this.zoomK());
    }
    if (this.b <= 0.15) return;
    for (const e of this.edges) {
      const speed = THREE.MathUtils.lerp(2.2, 3.2, this.b);
      e.packets.forEach((pk, k) => {
        const u = ((((this.phase * speed) / e.len + k / e.packets.length) % 1) + 1) % 1;
        e.curve.getPointAt(u, pos);
        e.curve.getTangentAt(u, tan);
        pk.position.copy(pos);
        pk.lookAt(pos.x + tan.x, pos.y + tan.y, pos.z + tan.z);
        pk.scale.setScalar(
          size * Math.min(1, u / 0.05, (1 - u) / 0.05) * clamp01(this.nodeById(e.def.from).pop),
        );
      });
    }
  }

  // ---------- logical view: discrete levels (quotient by the Space hierarchy) ----------
  /** The unit a site shows as: its group at the first collapsed tier, or the site itself. */
  unitOf(id: string) {
    const n = this.nodeById(id);
    const path = [
      'world',
      'cont:' + n.def.place.continent,
      'country:' + n.def.place.cc,
      'region:' + n.def.place.cc + ':' + n.def.place.region,
      'city:' + n.def.place.city,
      'site:' + id,
    ];
    let i = 1;
    while (i < path.length - 1 && this.logExpanded.includes(path[i])) i++;
    const gid = path[i];
    const members = NODES.filter((x) => {
      const p = [
        'world',
        'cont:' + x.place.continent,
        'country:' + x.place.cc,
        'region:' + x.place.cc + ':' + x.place.region,
        'city:' + x.place.city,
      ];
      return p.includes(gid);
    });
    return members.length > 1 ? gid : 'site:' + id;
  }
  private groupName(gid: string) {
    const [k, ...rest] = gid.split(':');
    if (k === 'country') return NODES.find((n) => n.place.cc === rest[0])?.place.country ?? rest[0];
    if (k === 'region') return rest.slice(1).join(':');
    return rest.join(':');
  }
  /** Logical positions: the quotient graph laid out by flow depth; members of a cluster sit at the cluster. */
  private logLayout(portrait: boolean) {
    const C = this.model.C;
    const pf = (o: { path: string[]; id: string }) => {
      const site = o.path.find((p) => p.startsWith('site:'));
      return site && NODES.some((n) => 'site:' + n.id === site) ? this.unitOf(site.slice(5)) : o.id;
    };
    const q = quotient(
      C,
      pf as (o: Obj) => string,
      (m) => m.layer === 'flow' && m.root === 'matter',
    );
    const units = [...new Set(NODES.map((n) => this.unitOf(n.id)))].map((id) => ({ id }));
    const uedges = q.arrows.filter(
      (a) => units.some((u) => u.id === a.from) && units.some((u) => u.id === a.to),
    );
    const lay = logicalLayout(units, uedges, portrait);
    this.lastArrows = uedges;
    const out = new Map<string, THREE.Vector3>();
    for (const n of NODES) out.set(n.id, lay.get(this.unitOf(n.id))!.clone());
    // cluster objects
    const want = new Set(units.map((u) => u.id).filter((u) => !u.startsWith('site:')));
    for (const [gid, c] of this.clusters)
      if (!want.has(gid)) {
        this.net.remove(c.mesh);
        c.label.remove();
        this.clusters.delete(gid);
        this.clusterPick = this.clusterPick.filter((p) => p !== c.mesh);
      }
    for (const gid of want) {
      const members = NODES.filter((n) => this.unitOf(n.id) === gid).map((n) => n.id);
      let c = this.clusters.get(gid);
      if (!c) {
        const mesh = new THREE.Group();
        mesh.add(part(G.rbox(2.4, 1.1, 2.4, 0.3), this.palette.mat('a1'), 0, 0.55, 0));
        mesh.add(part(G.rbox(1.6, 0.5, 1.6, 0.2), this.palette.mat('light'), 0, 1.3, 0));
        mesh.userData.pick = { kind: 'cluster', id: gid };
        mesh.scale.setScalar(0.001);
        this.net.add(mesh);
        this.clusterPick.push(mesh);
        const label = document.createElement('button');
        label.className = 'tag';
        label.innerHTML = '<i></i><span></span>';
        label.addEventListener('click', () => this.expandCluster(gid));
        this.labelLayer.appendChild(label);
        c = { mesh, label, members, name: this.groupName(gid), pos: new THREE.Vector3() };
        this.clusters.set(gid, c);
      }
      c.members = members;
      c.label.querySelector('span')!.textContent = c.name + ' · ' + members.length;
      c.pos.copy(lay.get(gid)!);
    }
    return out;
  }
  private lastArrows: Arrow[] = [];
  private clusterPick: THREE.Object3D[] = [];
  /** Rebuild aggregated edges between units that are not both single sites. */
  private rebuildAgg() {
    for (const o of [...this.aggGroup.children]) {
      this.aggGroup.remove(o);
      (o as THREE.Mesh).geometry?.dispose();
    }
    for (const a of this.lastArrows) {
      if (a.from.startsWith('site:') && a.to.startsWith('site:')) continue;
      const p0 = this.unitPos(a.from),
        p1 = this.unitPos(a.to);
      if (!p0 || !p1) continue;
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      mid.z += 0.6;
      const curve = new THREE.QuadraticBezierCurve3(p0, mid, p1);
      const cargo = this.model.C.mors.find((m) => m.id === a.mors[0])?.cargo ?? 'ore';
      const role = this.model.cargo.find((c) => c.id === cargo)?.color ?? 'ore';
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, 0.1 + 0.018 * a.rate, 6, false),
        this.palette.mat(role, { rough: 0.5 }),
      );
      mesh.userData.arrow = a;
      this.aggGroup.add(mesh);
    }
  }
  private unitPos(u: string) {
    if (u.startsWith('site:')) return this.logPos.get(u.slice(5))?.clone();
    return this.clusters.get(u)?.pos.clone();
  }
  /** Re-run the quotient for the current expansion and tween everything to its new place. */
  relayoutLogical(animate = true) {
    const from = new Map<string, THREE.Vector3>();
    for (const n of this.nodes)
      from.set(n.def.id, this.logPos.get(n.def.id)?.clone() ?? new THREE.Vector3());
    this.logPos = this.logLayout(this.portrait);
    this.rebuildAgg();
    this.logTw = animate && !this.quality.reducedMotion ? { t: 0, from } : null;
    this.updateNodes();
    this.rebuildEdges(true);
    this.syncRoutes();
    this.logCrumbSig = '';
    if (this.mode === 'logical') this.logicalCrumbs();
    this.invalidate();
  }
  expandCluster(gid: string) {
    if (this.logExpanded.includes(gid)) return;
    this.logExpanded.push(gid);
    this.relayoutLogical();
  }
  /** Breadcrumb: keep the first n expansions. */
  collapseTo(n: number) {
    this.logExpanded = this.logExpanded.slice(0, n);
    this.relayoutLogical();
  }
  private logicalCrumbs() {
    const sig = this.logExpanded.join('>');
    if (sig === this.logCrumbSig) return;
    this.logCrumbSig = sig;
    this.crumbEl.hidden = false;
    this.crumbEl.innerHTML = '';
    const items = [
      { name: '', n: 0 },
      ...this.logExpanded.map((g2, i) => ({ name: this.groupName(g2), n: i + 1 })),
    ];
    items.forEach((it, i) => {
      const b = document.createElement('button');
      b.className = i === items.length - 1 ? 'on' : '';
      if (i === 0) {
        b.innerHTML = ICONS.network;
        b.setAttribute('aria-label', 'All');
      } else b.textContent = it.name;
      b.addEventListener('click', () => this.collapseTo(it.n));
      this.crumbEl.appendChild(b);
    });
    this.onSync([...this.logExpanded].reverse().concat('world'));
  }
  /** Members of a cluster are drawn as the cluster in the logical view. */
  private clustered(id: string) {
    return !this.unitOf(id).startsWith('site:');
  }

  // ---------- zoom levels ----------
  /** Camera distance at which a level settles (the site level backs off a little on a portrait phone). */
  private levelDist(l: LevelId) {
    return distOf(snapAlt(l) * (l === 6 && this.portrait ? 1.7 : 1), R);
  }
  private zoomToward(lon: number, lat: number, level: LevelId, dur = 0.8) {
    if (this.mode !== 'physical') return;
    this.flyTo({ lon, lat, dist: this.levelDist(level) }, dur);
  }
  private snapNow() {
    if (this.mode !== 'physical' || this.b > 0.01) return;
    const target = this.levelDist(nearestLevel(altOf(this.tDist, R)));
    if (Math.abs(target - this.tDist) < 1e-4) return;
    this.tDist = target;
    this.camDirty = true;
    this.lodWanted = true;
    this.invalidate();
  }
  /** Direction on the globe from a site towards its nearest port, so the road and rail spurs point at it. */
  private portBearing(def: NodeDef, phys: THREE.Vector3, q: THREE.Quaternion) {
    let best: [number, number] | null = null;
    let bd = Infinity;
    for (const h of HUBS) {
      if (h.type !== 'port') continue;
      const d = gcKm([def.lon, def.lat], [h.lon, h.lat]);
      if (d < bd) ((bd = d), (best = [h.lon, h.lat]));
    }
    if (!best) return 0;
    const t = lonLatToVec(best[0], best[1], R * 1.004).sub(phys);
    const n = phys.clone().normalize();
    t.addScaledVector(n, -t.dot(n));
    const x = new THREE.Vector3(1, 0, 0).applyQuaternion(q),
      z = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    return Math.atan2(t.dot(x), t.dot(z));
  }
  private buildBadges() {
    const mk = (key: string, ids: string[], label: number, onClick: () => void) => {
      const el = document.createElement('button');
      el.className = 'badge';
      el.textContent = String(label);
      el.setAttribute('aria-label', 'Zoom in');
      el.addEventListener('click', onClick);
      this.labelLayer.appendChild(el);
      const pos = new THREE.Vector3();
      for (const id of ids)
        pos.add(
          lonLatToVec(NODES.find((n) => n.id === id)!.lon, NODES.find((n) => n.id === id)!.lat, 1),
        );
      pos.normalize().multiplyScalar(R * 1.02);
      this.badges.push({ el, key, ids, pos });
    };
    const groups = new Map<string, string[]>();
    for (const n of NODES) {
      for (const key of ['cont:' + n.place.continent, 'country:' + n.place.cc]) {
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(n.id);
      }
    }
    for (const [key, ids] of groups)
      mk(key, ids, ids.length, () => {
        const b = this.badges.find((x) => x.key === key)!;
        const [lon, lat] = vecToLonLat(b.pos);
        this.zoomToward(lon, lat, levelIn(this.level));
      });
  }
  private refreshLevel() {
    const physical = this.mode === 'physical' && this.b < 0.5;
    const alt = altOf(this.cam.dist, R);
    let L: LevelId = physical ? levelAt(alt) : 1;
    // hysteresis: only change level once clearly inside the new band (no jitter at a boundary)
    if (physical && L !== this.level && (levelAt(alt * 1.06) !== L || levelAt(alt / 1.06) !== L))
      L = this.level;
    if (L !== this.level) {
      this.level = L;
      this.routes.setDetail(L >= 3);
    }
    if (this.mode === 'logical') this.logicalCrumbs();
    else this.updateCrumbs(physical);
  }
  /** World > Continent > Country > Region > City > Site, as far as the camera centre resolves. */
  private updateCrumbs(physical: boolean) {
    const crumbs: Crumb[] = [
      {
        level: 1,
        id: 'world',
        name: 'World',
        lon: this.initialView().lon,
        lat: this.initialView().lat,
      },
    ];
    const cands: string[] = [];
    if (physical && this.level >= 2) {
      const { lon, lat } = this.cam;
      const c = this.countryAt(lon, lat);
      if (c) {
        const cont = CONTINENTS[c.continent] ?? 'Asia';
        const cc = CONTINENT_CENTRE[cont] ?? [lon, lat];
        crumbs.push({ level: 2, id: 'cont:' + cont, name: cont, lon: cc[0], lat: cc[1] });
        if (this.level >= 3) {
          const [clon, clat] = polyCentre(c.polys, c.bbox);
          crumbs.push({ level: 3, id: 'country:' + c.a, name: c.n, lon: clon, lat: clat });
        }
        // nearest site decides the city and site crumbs
        const dir = lonLatToVec(lon, lat, 1);
        let near: NodeObj | null = null;
        let bd = Infinity;
        for (const n of this.nodes) {
          const d = Math.acos(Math.min(1, n.phys.clone().normalize().dot(dir)));
          if (d < bd) ((bd = d), (near = n));
        }
        const reg = this.level >= 4 && this.regionsOn ? this.regionAt(c.a, lon, lat) : null;
        const nearCity = near && this.level >= 5 && bd < 0.03 ? near : null;
        const nearSite = near && this.level >= 6 && bd < 0.012 ? near : null;
        const nearPlace =
          near && this.level >= 4 && bd < 0.06 && near.def.place.cc === c.a
            ? near.def.place.region
            : null;
        if (this.level >= 4) {
          const rn = nearPlace ?? reg?.n;
          if (rn)
            crumbs.push({
              level: 4,
              id: 'region:' + c.a + ':' + rn,
              name: rn,
              lon: reg?.centre[0] ?? lon,
              lat: reg?.centre[1] ?? lat,
            });
        }
        if (nearCity)
          crumbs.push({
            level: 5,
            id: 'city:' + nearCity.def.place.city,
            name: nearCity.def.place.city,
            lon: nearCity.def.lon,
            lat: nearCity.def.lat,
          });
        if (nearSite)
          crumbs.push({
            level: 6,
            id: 'site:' + nearSite.def.id,
            name: nearSite.def.name,
            lon: nearSite.def.lon,
            lat: nearSite.def.lat,
          });
      }
    }
    const sig = physical + '|' + this.level + '|' + crumbs.map((x) => x.id).join('>');
    if (sig === this.crumbSig) return;
    this.crumbSig = sig;
    this.crumbs = crumbs;
    this.crumbEl.hidden = !physical;
    this.crumbEl.innerHTML = '';
    crumbs.forEach((cr, i) => {
      const b = document.createElement('button');
      b.className = i === crumbs.length - 1 ? 'on' : '';
      if (i === 0) {
        b.innerHTML = ICONS.globe;
        b.setAttribute('aria-label', 'World');
      } else b.textContent = cr.name;
      b.addEventListener('click', () => this.zoomToward(cr.lon, cr.lat, cr.level));
      this.crumbEl.appendChild(b);
    });
    for (const cr of [...crumbs].reverse()) cands.push(cr.id);
    if (physical) this.onSync(cands);
  }
  private nodeActions(id: string): SheetAction[] {
    return this.openable(id)
      ? [{ icon: 'enter', label: 'Open place', run: () => this.enterBoard(id) }]
      : [];
  }
  /** A Place whose kind has an inside view (YAML place kind `inside: board`) and whose board exists. */
  private openable(id: string) {
    const d = this.nodes.find((n) => n.def.id === id)?.def;
    if (!d) return false;
    return (
      ACTIVE.world.placeKinds.find((k) => k.id === d.type)?.inside === 'board' &&
      ACTIVE.factory.site === id
    );
  }
  /** Leave the map for the Place: the Place View opens (site plot; a building and level then open its Floor Plan). */
  enterBoard(id: string) {
    goWithFade(pageUrl('place', { from: 'world', site: id }));
  }
  /** Nearest site in screen space, so a small site block is easy to tap. */
  private nodeHit(cx: number, cy: number, w: number, h: number) {
    const v = new THREE.Vector3(),
      cd = this.camera.position.clone().normalize();
    let best: string | null = null;
    let bd = this.quality.touch ? 30 : 18;
    for (const n of this.nodes) {
      if (!n.root.visible && !n.site.visible) continue;
      if (n.phys.clone().normalize().dot(cd) < R / this.cam.dist + 0.02) continue;
      v.copy(n.phys).project(this.camera);
      if (v.z >= 1) continue;
      const d = Math.hypot((v.x * 0.5 + 0.5) * w - cx, (-v.y * 0.5 + 0.5) * h - cy);
      if (d < bd) ((bd = d), (best = n.def.id));
    }
    return best;
  }
  /** Open the page already at a row (for example coming back from the board). */
  focusAfterLoad(n: TreeNode) {
    this.intro = false;
    const go = () => {
      if (!this.countries.length) return void setTimeout(go, 50);
      const n0 = n.kind === 'factory' ? (findNode(this.tree, 'site:' + n.ref) ?? n) : n;
      const site = this.nodes.find((x) => x.def.id === n0.ref);
      if (site && n0.kind === 'site') {
        this.cam = { lon: site.def.lon, lat: site.def.lat, dist: this.levelDist(6) };
        this.tDist = this.cam.dist;
        this.camDirty = true;
        this.lodWanted = true;
      }
      this.goTo(n0, true);
    };
    go();
  }
  /** Tree View and URL: fly to a row of the shared hierarchy at its zoom level. */
  goTo(n: TreeNode, instant = false) {
    const dur = instant ? 0 : 0.9;
    // A Place is the leaf of the map: choosing one opens its inside view (unless we are only restoring the view).
    if ((n.kind === 'site' || n.kind === 'factory') && !instant && this.openable(n.ref!))
      return this.enterBoard(n.ref!);
    if (this.mode !== 'physical') {
      if (n.kind === 'site' || n.kind === 'factory') this.selectNode(n.ref!, { noZoom: true });
      return;
    }
    switch (n.kind) {
      case 'world':
        this.select(null);
        this.flyTo(this.initialView(), dur);
        break;
      case 'site':
      case 'factory':
        this.selectNode(n.ref!, { level: 6, noZoom: false, instant });
        break;
      case 'continent':
      case 'country':
      case 'region':
      case 'city': {
        this.select(null);
        let lon = n.lon ?? 0,
          lat = n.lat ?? 0;
        if (n.kind === 'country') {
          const c = this.countries.find((x) => x.a === n.ref);
          if (c) [lon, lat] = polyCentre(c.polys, c.bbox);
        }
        this.zoomToward(lon, lat, n.level!, dur);
        break;
      }
      case 'route':
      case 'leg': {
        const so = this.routes.segs.find((s) => s.edge === n.ref && s.idx === (n.seg ?? 0));
        if (!so) break;
        const m = so.pts[Math.floor(so.pts.length / 2)];
        const [lon, lat] = vecToLonLat(m);
        this.selectEdge(n.ref!, n.seg ?? 0);
        this.zoomToward(lon, lat, so.seg.km > 1500 ? 2 : 4, dur);
        break;
      }
      case 'hub': {
        const h = HUBS.find((x) => x.id === n.ref);
        if (!h) break;
        this.selectHub(h.id);
        this.zoomToward(h.lon, h.lat, 4, dur);
        break;
      }
      default:
        break;
    }
  }

  // ---------- camera ----------
  private limits() {
    return this.mode === 'physical'
      ? { min: distOf(MIN_ALT, R), max: distOf(MAX_ALT, R) }
      : { min: 14, max: this.logicalFit() * 1.5 };
  }
  private logicalFit() {
    const lay = this.logLayout(this.portrait);
    let hx = 4,
      hy = 4;
    for (const v of lay.values()) {
      hx = Math.max(hx, Math.abs(v.x));
      hy = Math.max(hy, Math.abs(v.y));
    }
    hx += 5;
    hy += 4.5;
    const t = Math.tan((FOV * D2R) / 2);
    return Math.max(hy / t, hx / (t * (this.w / this.h)));
  }
  private initialView(): View {
    return this.mode === 'physical'
      ? { lon: 100.5, lat: 15, dist: 27 }
      : { lon: 0, lat: 0, dist: this.logicalFit() };
  }
  private applyCamera() {
    const c = this.cam;
    c.lat = Math.max(-85, Math.min(85, c.lat));
    c.lon = wrap(c.lon);
    lonLatToVec(c.lon, c.lat, c.dist, this.camera.position);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 0, 0);
    const surface = THREE.MathUtils.lerp(R, 0, this.b);
    this.camera.near = Math.max(0.004, Math.min(4, (c.dist - surface) * 0.2));
    this.camera.far = c.dist + R * 2 + 60;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    this.sun.position
      .copy(this.camera.position)
      .addScaledVector(right, -c.dist * 0.5)
      .addScaledVector(up, c.dist * 0.6);
    this.camDirty = false;
  }
  private flyTo(to: View, dur = 0.9, b1 = this.b) {
    const from = { ...this.cam };
    const t = { ...to };
    let d = t.lon - from.lon;
    d = ((((d + 180) % 360) + 360) % 360) - 180;
    t.lon = from.lon + d;
    if (this.quality.reducedMotion) {
      this.cam = { ...to };
      this.tDist = to.dist;
      this.setBlend(b1);
      this.camDirty = true;
      this.invalidate();
      return;
    }
    this.tw = { t: 0, dur, from, to: t, b0: this.b, b1 };
    this.vLon = this.vLat = 0;
    this.invalidate();
  }
  fit(animate: boolean) {
    this.select(null);
    const v = this.initialView();
    if (animate) this.flyTo(v, 0.9);
    else {
      this.cam = { ...v };
      this.tDist = v.dist;
      this.camDirty = true;
    }
    this.invalidate();
  }
  setView(next: 'physical' | 'logical') {
    if (next === this.mode) return;
    this.select(null);
    this.hud.close();
    if (next === 'logical') {
      this.saved = { ...this.cam };
      this.mode = 'logical';
      this.logPos = this.logLayout(this.portrait);
      this.rebuildAgg();
      this.flyTo({ lon: 0, lat: 0, dist: this.logicalFit() }, 0.6, 1);
    } else {
      this.mode = 'physical';
      this.flyTo(this.saved ?? this.initialView(), 0.6, 0);
    }
    this.lodWanted = true;
  }
  private setBlend(b: number) {
    this.b = b;
    this.globeGroup.scale.setScalar(Math.max(0.001, 1 - b));
    this.globeGroup.visible = b < 0.999;
    this.updateNodes();
    this.rebuildEdges((b === 0 || b === 1) && b !== this.lastEdgeB);
    this.syncRoutes();
  }

  private update(dt: number) {
    let moving = false;
    if (this.logTw) {
      this.logTw.t += dt / 0.55;
      if (this.logTw.t >= 1) this.logTw = null;
      this.updateNodes();
      this.rebuildEdges(true);
      this.syncRoutes();
      moving = true;
    }
    if (this.tw) {
      const tw = this.tw;
      tw.t = Math.min(1, tw.t + dt / tw.dur);
      const k = easeInOutCubic(tw.t);
      this.cam.lon = THREE.MathUtils.lerp(tw.from.lon, tw.to.lon, k);
      this.cam.lat = THREE.MathUtils.lerp(tw.from.lat, tw.to.lat, k);
      this.cam.dist = THREE.MathUtils.lerp(tw.from.dist, tw.to.dist, k);
      this.tDist = this.cam.dist;
      this.setBlend(THREE.MathUtils.lerp(tw.b0, tw.b1, k));
      if (tw.t >= 1) {
        this.tw = null;
        this.lodWanted = true;
      }
      this.camDirty = true;
      return true;
    }
    if (!this.dragging && (Math.abs(this.vLon) > 0.03 || Math.abs(this.vLat) > 0.03)) {
      this.cam.lon += this.vLon * dt;
      this.cam.lat += this.vLat * dt;
      const f = Math.exp(-dt * 3.2);
      this.vLon *= f;
      this.vLat *= f;
      this.camDirty = moving = true;
      this.lodWanted = true;
    }
    if (Math.abs(this.tDist - this.cam.dist) > 0.0015 * this.cam.dist) {
      this.cam.dist += (this.tDist - this.cam.dist) * (1 - Math.exp(-dt * 14));
      this.camDirty = moving = true;
      this.lodWanted = true;
      this.updateNodes();
    }
    return moving;
  }

  // ---------- input ----------
  /** Radians of globe rotation per screen pixel, so the ground follows the finger at any zoom. */
  private pxRad() {
    const t = Math.tan((FOV * D2R) / 2);
    const alt = this.mode === 'physical' ? Math.max(0.05, this.cam.dist - R) : this.cam.dist;
    return (2 * (alt / R) * t) / this.h;
  }
  private bindInput() {
    const el = this.renderer.domElement;
    const ptrs = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    let down: { x: number; y: number; t: number } | null = null;
    let last = { x: 0, y: 0, t: 0 };
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.nPtr = ptrs.size;
      if (ptrs.size === 1) {
        down = { x: e.clientX, y: e.clientY, t: performance.now() };
        last = { x: e.clientX, y: e.clientY, t: performance.now() };
        this.dragging = true;
        this.vLon = this.vLat = 0;
      } else if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
        down = null;
      }
    });
    el.addEventListener('pointermove', (e) => {
      const p = ptrs.get(e.pointerId);
      if (!p || this.tw) return;
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0 && d > 0) this.zoomBy(pinch / d, true);
        pinch = d;
        return;
      }
      if (ptrs.size !== 1) return;
      const pr = this.pxRad();
      const cl = this.mode === 'physical' ? Math.max(0.2, Math.cos(this.cam.lat * D2R)) : 1;
      const dLon = (-dx * pr) / cl / D2R,
        dLat = (dy * pr) / D2R;
      this.cam.lon += dLon;
      this.cam.lat += dLat;
      const now = performance.now();
      const dt = Math.max(0.008, (now - last.t) / 1000);
      this.vLon = this.vLon * 0.5 + (dLon / dt) * 0.5;
      this.vLat = this.vLat * 0.5 + (dLat / dt) * 0.5;
      last = { x: e.clientX, y: e.clientY, t: now };
      this.camDirty = true;
      this.lodWanted = true;
      this.invalidate();
    });
    const end = (e: PointerEvent) => {
      ptrs.delete(e.pointerId);
      this.nPtr = ptrs.size;
      if (ptrs.size === 0) {
        this.dragging = false;
        if (performance.now() - last.t > 90) this.vLon = this.vLat = 0;
        if (down) {
          const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
          if (moved < 8 && performance.now() - down.t < 600) this.onTap(e.clientX, e.clientY);
        }
        down = null;
      } else if (ptrs.size === 1) {
        this.vLon = this.vLat = 0;
        pinch = 0;
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this.tw) return;
        this.zoomBy(Math.exp(e.deltaY * 0.0013), false);
      },
      { passive: false },
    );
  }
  /** factor > 1 zooms out. Physical zoom works on altitude so it eases in towards the ground. */
  private zoomBy(factor: number, instant: boolean) {
    const { min, max } = this.limits();
    const base = this.mode === 'physical' ? R : 0;
    const alt = this.tDist - base;
    const next = Math.max(min, Math.min(max, base + alt * factor));
    this.tDist = next;
    if (instant) this.cam.dist = next;
    this.camDirty = true;
    this.lodWanted = true;
    this.updateNodes();
    this.invalidate();
  }
  private onTap(cx: number, cy: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(
        ((cx - rect.left) / rect.width) * 2 - 1,
        -((cy - rect.top) / rect.height) * 2 + 1,
      ),
      this.camera,
    );
    const sphere = new THREE.Vector3();
    const onGlobe =
      this.mode === 'physical' &&
      this.b < 0.01 &&
      ray.ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), R), sphere) !== null;
    const sphereDist = onGlobe ? sphere.distanceTo(this.camera.position) : Infinity;
    const list =
      this.b > 0.99 ? [...this.pickables, ...this.edgePick, ...this.clusterPick] : this.pickables;
    for (const hit of ray.intersectObjects(list, true)) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.pick) o = o.parent;
      if (!o || hit.distance > sphereDist + 0.4) continue;
      const pick = o.userData.pick as { kind: 'node' | 'edge' | 'cluster'; id: string };
      if (pick.kind === 'cluster') this.expandCluster(pick.id);
      else if (pick.kind === 'node') this.selectNode(pick.id);
      else this.selectEdge(pick.id, 0);
      return;
    }
    if (onGlobe) {
      const id = this.nodeHit(cx - rect.left, cy - rect.top, rect.width, rect.height);
      if (id) return this.selectNode(id);
    }
    const rh = onGlobe
      ? this.routes.hit(
          this.camera,
          cx - rect.left,
          cy - rect.top,
          rect.width,
          rect.height,
          this.quality.touch ? 26 : 14,
        )
      : null;
    if (rh?.kind === 'seg') return this.selectEdge(rh.edge, rh.seg);
    if (rh?.kind === 'hub') return this.selectHub(rh.id);
    if (onGlobe) {
      const lat = Math.asin(sphere.y / R) / D2R;
      const lon = Math.atan2(sphere.x, sphere.z) / D2R;
      this.selectGeo(lon, lat);
    } else this.select(null);
  }

  // ---------- selection ----------
  private clearHighlight() {
    for (const o of this.hl) {
      this.globeGroup.remove(o);
      (o as THREE.Mesh).geometry?.dispose();
    }
    this.hl = [];
  }
  select(s: { kind: 'node' | 'edge' | 'geo'; id: string } | null) {
    this.sel = s;
    this.ring.visible = false;
    this.routes.highlight(s?.kind === 'edge' && this.b < 0.5 ? s.id : null, this.selSeg);
    if (!s || s.kind !== 'geo') this.clearHighlight();
    if (!s) this.hud?.close();
    this.invalidate();
  }
  private selectNode(
    id: string,
    opts: { level?: LevelId; noZoom?: boolean; instant?: boolean } = {},
  ) {
    if (this.openable(id) && !opts.noZoom && opts.level === undefined) {
      this.enterBoard(id);
      return;
    }
    const n = this.nodeById(id);
    this.select({ kind: 'node', id });
    this.ring.visible = true;
    const flows = EDGES.filter((e) => e.to === id).reduce((s, e) => s + e.vol, 0);
    const out = EDGES.filter((e) => e.from === id).reduce((s, e) => s + e.vol, 0);
    const rows: [string, string][] = [...n.def.rows];
    if (flows) rows.push(['In', flows + '/min']);
    if (out) rows.push(['Out', out + '/min']);
    const where = this.countries.find((c) => c.a === n.country)?.n;
    if (where) rows.push(['Country', where]);
    this.hud.open(
      n.def.name,
      'good',
      ACTIVE.world.placeKinds.find((k) => k.id === n.def.type)?.name ?? 'Place',
      rows,
      n.def.note,
      this.nodeActions(id),
    );
    if (this.mode === 'physical' && !opts.noZoom)
      this.zoomToward(
        n.def.lon,
        n.def.lat,
        opts.level ?? levelIn(this.level),
        opts.instant ? 0 : 0.8,
      );
  }
  private selectEdge(key: string, segIdx: number) {
    const [from, to] = key.split('-');
    const e = EDGES.find((x) => x.from === from && x.to === to)!;
    const route = EDGE_ROUTES[key];
    this.selSeg = segIdx;
    this.select({ kind: 'edge', id: key });
    if (this.b > 0.5 || !route) {
      this.hud.open(
        ACTIVE.cargo.find((c) => c.id === e.res)?.kind === 'raw'
          ? 'Supply route'
          : 'Transport link',
        'good',
        'Moving',
        [
          ['From', this.nodeById(from).def.name],
          ['To', this.nodeById(to).def.name],
          ['Cargo', cap(e.res)],
          ['Volume', e.vol + '/min'],
        ],
      );
      return;
    }
    const seg = route.segs[segIdx];
    const name = (id: string) => hubName(id);
    const km = (v: number) => Math.round(v / 10) * 10;
    const rows: [string, string][] = [
      ['Mode', MODE_NAME[seg.mode]],
      [
        seg.mode === 'sea' ? 'Ports' : seg.mode === 'air' ? 'Airports' : 'Between',
        name(seg.hubs[0]) + ' → ' + name(seg.hubs[seg.hubs.length - 1]),
      ],
    ];
    if (seg.via.length) rows.push(['Via', seg.via.join(', ')]);
    rows.push(['Distance', km(seg.km).toLocaleString('en-US') + ' km']);
    rows.push(['Route', route.modes.map((m) => MODE_NAME[m]).join(' → ')]);
    rows.push(['Hops', String(route.hubs.length - 1)]);
    rows.push(['Cargo', cap(e.res) + ' · ' + e.vol + '/min']);
    const chain = route.hubs.map(name);
    this.hud.open(MODE_NAME[seg.mode] + ' route', 'good', 'Moving', rows, chain.join(' → '));
  }
  private selectHub(id: string) {
    const h = HUBS.find((x) => x.id === id)!;
    this.selSeg = 0;
    this.select({ kind: 'geo', id: 'hub:' + id });
    const uses = Object.values(EDGE_ROUTES).filter((r) => r.hubs.includes(id)).length;
    const kind = h.type === 'port' ? 'Port' : h.type === 'airport' ? 'Airport' : 'Rail hub';
    this.hud.open(h.name, 'idle', kind, [['Routes', String(uses)]]);
  }
  private selectGeo(lon: number, lat: number) {
    const c = this.countryAt(lon, lat);
    this.clearHighlight();
    if (!c) {
      this.select(null);
      return;
    }
    const reg = this.regionsOn ? this.regionAt(c.a, lon, lat) : null;
    this.select({ kind: 'geo', id: reg ? c.a + ':' + reg.n : c.a });
    const polys: Poly[] = reg ? reg.polys : c.polys;
    const fill: Fill = { pos: [], col: [] };
    fillPolys(polys, HL_R, [0, 0, 0], fill, 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(fill.pos, 3));
    const lines: number[] = [];
    outlinePolys(polys, HL_R * 1.001, lines, 1);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    const mesh = new THREE.Mesh(g, this.hlFillMat);
    mesh.renderOrder = 2;
    const ln = new THREE.LineSegments(lg, this.hlLineMat);
    ln.renderOrder = 3;
    this.globeGroup.add(mesh, ln);
    this.hl = [mesh, ln];
    const here = this.nodes.filter((n) => n.country === c.a).map((n) => n.def.name);
    if (reg) {
      const rows: [string, string][] = [['Country', c.n]];
      if (reg.t) rows.unshift(['Local', reg.t]);
      if (here.length) rows.push(['Sites', here.join(', ')]);
      this.hud.open(reg.n, 'idle', 'Region', rows);
      this.zoomToward(reg.centre[0], reg.centre[1], levelIn(this.level));
    } else {
      const rows: [string, string][] = [];
      if (c.regionCount > 1) rows.push(['Regions', String(c.regionCount)]);
      if (here.length) rows.push(['Sites', here.join(', ')]);
      this.hud.open(
        c.n,
        'idle',
        'Country',
        rows,
        c.regionCount > 1 ? 'Zoom in to see its regions.' : '',
      );
      const [clon, clat] = polyCentre(c.polys, c.bbox);
      this.zoomToward(clon, clat, levelIn(this.level));
    }
  }

  // ---------- frame ----------
  invalidate() {
    this.dirty = true;
  }
  private resize() {
    const w = this.container.clientWidth,
      h = this.container.clientHeight;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    const portrait = w / h < 0.9;
    if (portrait !== this.portrait) {
      this.portrait = portrait;
      this.logPos = this.logLayout(portrait);
      this.rebuildAgg();
      if (this.mode === 'logical') {
        this.updateNodes();
        this.rebuildEdges(true);
        this.cam.dist = this.tDist = this.logicalFit();
      }
    }
    this.camDirty = true;
    this.invalidate();
  }
  private last = performance.now();
  private intro = true;
  private disposed = false;
  /** Stop rendering and release the GPU context (the app unmounts the map). */
  dispose() {
    this.disposed = true;
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
  private frame = (now: number) => {
    if (this.disposed) return;
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (document.hidden) return;
    let need = this.dirty;
    this.dirty = false;
    if (this.intro && this.countries.length && this.mode === 'physical' && !this.tw) {
      this.intro = false;
      if (!this.quality.reducedMotion) {
        this.cam = { lon: 40, lat: 22, dist: 58 };
        this.tDist = 58;
        this.flyTo({ lon: 100.5, lat: 15, dist: 27 }, 1.8);
      }
    }
    if (this.snapT > 0 && this.nPtr === 0 && !this.tw) {
      this.snapT -= dt;
      if (this.snapT <= 0) this.snapNow();
    }
    if (this.update(dt)) need = true;
    let popping = false;
    for (const n of this.nodes) {
      if (!this.countries.length) break;
      if (n.pop < 1) {
        n.pop = Math.min(1, n.pop + dt / 0.55);
        popping = true;
      }
    }
    if (popping) {
      this.updateNodes();
      need = true;
    }
    if (this.lodWanted && now - this.lodAt > 160 && this.countries.length) {
      this.lodAt = now;
      this.lodWanted = false;
      this.refreshLevel();
      this.updateLod();
      need = true;
    }
    if (this.playing && !this.quality.reducedMotion) need = true;
    if (!need && !this.camDirty) return;
    if (this.camDirty) {
      this.applyCamera();
      this.updateSites();
    }
    this.placePackets(dt);
    const pulse = 1 + 0.06 * Math.sin(now / 280);
    this.ring.scale.setScalar(this.nodeScale() * pulse * 1.0);
    if (this.sel?.kind === 'node') {
      const n = this.nodeById(this.sel.id);
      this.ring.position.copy(n.root.position);
      this.ring.quaternion
        .copy(n.root.quaternion)
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
    }
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    this.renders++;
    this.placeLabels();
  };
  private placeLabels() {
    for (const c of this.clusters.values()) {
      const p = c.mesh.position.clone();
      p.y += 2.2 * c.mesh.scale.x;
      p.project(this.camera);
      const on = c.mesh.visible && c.mesh.scale.x > 0.5;
      c.label.style.opacity = on ? '1' : '0';
      c.label.style.pointerEvents = on ? 'auto' : 'none';
      c.label.style.transform =
        'translate(' +
        ((p.x * 0.5 + 0.5) * this.w).toFixed(1) +
        'px,' +
        ((-p.y * 0.5 + 0.5) * this.h).toFixed(1) +
        'px)';
    }
    const v = new THREE.Vector3(),
      up = new THREE.Vector3(),
      cd = this.camera.position.clone().normalize();
    const physical = this.mode === 'physical' && this.b < 0.5;
    for (const n of this.nodes) {
      const onSite = n.site.visible;
      up.set(0, 1, 0).applyQuaternion(n.root.quaternion);
      v.copy(n.root.position).addScaledVector(up, onSite ? SITE_S * 0.9 : 1.7 * n.root.scale.x);
      const facing =
        this.b > 0.5
          ? true
          : n.root.position.clone().normalize().dot(cd) > R / this.cam.dist + 0.02;
      v.project(this.camera);
      const show =
        v.z < 1 &&
        facing &&
        (onSite || (n.root.visible && n.root.scale.x > 0.05)) &&
        (this.b > 0.5 || this.level >= 3 || this.sel?.id === n.def.id);
      n.label.style.opacity = show ? '1' : '0';
      n.label.style.pointerEvents = show ? 'auto' : 'none';
      n.label.style.transform =
        'translate(' +
        ((v.x * 0.5 + 0.5) * this.w).toFixed(1) +
        'px,' +
        ((-v.y * 0.5 + 0.5) * this.h).toFixed(1) +
        'px) translate(-50%, -100%)';
    }
    // Cluster badges: counts per continent (World) or country (Continent).
    for (const b of this.badges) {
      const want = physical && (b.key.startsWith('cont:') ? this.level === 1 : this.level === 2);
      v.copy(b.pos).project(this.camera);
      const facing = b.pos.clone().normalize().dot(cd) > R / this.cam.dist + 0.02;
      const show = want && facing && v.z < 1;
      b.el.style.opacity = show ? '1' : '0';
      b.el.style.pointerEvents = show ? 'auto' : 'none';
      b.el.style.transform =
        'translate(' +
        ((v.x * 0.5 + 0.5) * this.w).toFixed(1) +
        'px,' +
        ((-v.y * 0.5 + 0.5) * this.h).toFixed(1) +
        'px) translate(-50%, -50%)';
    }
  }
  private perfReadout() {
    const el = document.createElement('div');
    el.className = 'perf';
    mountRoot().appendChild(el);
    let lastRenders = 0;
    setInterval(() => {
      const fps = (this.renders - lastRenders) * 2;
      lastRenders = this.renders;
      const i = this.renderer.info.render;
      el.textContent =
        (fps ? fps + ' fps' : 'idle') +
        ' · ' +
        i.calls +
        ' calls · ' +
        (i.triangles / 1000).toFixed(1) +
        'k tris · dpr ' +
        this.renderer.getPixelRatio() +
        ' · ' +
        this.quality.tier;
    }, 500);
  }
}

export function startGlobe(container: HTMLElement) {
  const g = Globe.create(container);
  if (!g) return null;
  const hud = new Hud(g, 'world', [
    'Tap a country, region, site or route for details',
    'Pinch to zoom: world, continent, country, region, city, place; it settles on a level',
    'Zoom: world, region, area, place. A place is the last level: tap one to open its inside view',
    'Tree icon lists everything; tap a row to fly there',
    'Globe icon: real places · network icon: flow layout',
  ]);
  g.hud = hud;
  hud.setStats([
    ['bolt', '2 factories'],
    ['coin', '3,480'],
  ]);
  const initial = pageParams().get('view') === 'logical' ? 'logical' : 'physical';
  hud.addViews('physical');
  hud.onView = (v) => g.setView(v);
  hud.onClose = () => g.select(null);
  fadeIn();
  const tree = new TreeView(
    g.tree,
    (n) =>
      n.kind === 'group' || (n.kind === 'item' && !n.ref)
        ? undefined
        : n.kind === 'component' || n.kind === 'section' || n.kind === 'item'
          ? goWithFade(
              pageUrl('board', {
                from: 'world',
                site: 'f1',
                focus: n.kind === 'item' ? 'cmp:' + n.ref : n.id,
              }),
            )
          : g.goTo(n),
    (open) => {
      if (open) {
        hud.close();
        scopeState.flame = false;
      }
    },
    (r, grouping) => scopeTree(r, grouping, { kind: 'world' }, ACTIVE, scopeState.scope),
    () => ACTIVE.systems,
  );
  hud.onOpen = () => {
    scopeState.flame = false;
  };
  scopeState.closeSheet = () => hud.close();
  scopeState.closeTree = () => tree.toggle(false);
  hud.addTool('tree', 'Tree view', () => tree.toggle());
  g.onSync = (ids) => tree.setCurrent(ids);
  // Shared filter and System picker: redraw routes; a picked System flies to its boundary.
  let sys = shared.system;
  const offShared = onShared(() => {
    g.syncRoutes();
    g.invalidate();
    if (shared.system && shared.system !== sys) {
      sys = shared.system;
      const at = ACTIVE.systems.find((s) => s.id === sys)?.boundary?.[0];
      const node = at ? (findNode(g.tree, at) ?? findNode(g.tree, 'site:' + at)) : null;
      if (node) g.goTo(node);
    }
  });
  const dispose = g.dispose.bind(g);
  g.dispose = () => {
    offShared();
    tree.dispose();
    dispose();
  };
  const focus = pageParams().get('focus');
  const fnode = focus ? findNode(g.tree, focus) : null;
  if (fnode) g.focusAfterLoad(fnode);
  if (initial === 'logical') {
    hud.setView('logical');
    g.setView('logical');
  }
  return g;
}

const tw1 = (tw: { t: number } | null) => (tw ? easeInOutCubic(clamp01(tw.t)) : 1);
