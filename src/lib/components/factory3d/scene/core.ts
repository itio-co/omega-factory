import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { THEMES, loadThemeId, saveThemeId, type Theme, type ThemeId } from './themes';
import { ICONS } from './icons';

export type Quality = {
  touch: boolean;
  dpr: number;
  shadowMap: number;
  gtao: boolean;
  reducedMotion: boolean;
  tier: 'mobile' | 'desktop';
  /** No GPU: WebGL runs in software (SwiftShader, llvmpipe), as on CI and GPU-less machines. */
  software?: boolean;
};

/** Software WebGL: canvas pixel budget (about 590x590). */
const SOFT_PIXELS = 350_000;

/** True when WebGL has no GPU behind it (SwiftShader, llvmpipe, other software rasterisers). */
export function isSoftwareGl(r: THREE.WebGLRenderer): boolean {
  try {
    const gl = r.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    return /swiftshader|llvmpipe|softpipe|software/i.test(name);
  } catch {
    return false;
  }
}

/** DPR cap 1.5 on touch, GTAO only on desktop, reduced motion respected. */
export function detectQuality(): Quality {
  const params = pageParams();
  const touch =
    params.get('tier') === 'mobile' ||
    (params.get('tier') !== 'desktop' && matchMedia('(pointer: coarse)').matches);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  return {
    touch,
    dpr: Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2),
    shadowMap: touch ? 1024 : 2048,
    gtao: !touch && cores >= 4 && params.get('gtao') !== '0',
    reducedMotion,
    tier: touch ? 'mobile' : 'desktop',
  };
}

export const easeOutBack = (x: number) => {
  const c1 = 1.70158,
    c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
export const easeInOutCubic = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Shared materials by colour role, so a theme switch repaints everything. */
export class Palette {
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  constructor(public theme: Theme) {}
  mat(
    role: string,
    opts: { emissive?: string; intensity?: number; rough?: number; metal?: number } = {},
  ) {
    const key = role + '|' + JSON.stringify(opts);
    let m = this.mats.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        roughness: opts.rough ?? 0.7,
        metalness: opts.metal ?? 0,
      });
      m.userData = { role, emissive: opts.emissive, intensity: opts.intensity ?? 0.7 };
      this.mats.set(key, m);
      this.paint(m);
    }
    return m;
  }
  private paint(m: THREE.MeshStandardMaterial) {
    const c = this.theme.colors;
    m.color.set(c[m.userData.role as string] ?? '#ff00ff');
    if (m.userData.emissive) {
      m.emissive.set(c[m.userData.emissive as string] ?? '#000000');
      m.emissiveIntensity = m.userData.intensity as number;
    }
  }
  color(role: string) {
    return new THREE.Color(this.theme.colors[role] ?? '#ff00ff');
  }
  setTheme(theme: Theme) {
    this.theme = theme;
    for (const m of this.mats.values()) this.paint(m);
  }
}

const geos = new Map<string, THREE.BufferGeometry>();
export function cached(key: string, make: () => THREE.BufferGeometry) {
  let g = geos.get(key);
  if (!g) geos.set(key, (g = make()));
  return g;
}
export const G = {
  // ponytail: rounding under ~3 cm is invisible at board zoom, so those are plain boxes (12 triangles, not ~600);
  // software WebGL frame time tracks the triangle count. Raise the segments if close-ups ever need smoother corners.
  rbox: (w: number, h: number, d: number, r = Math.min(w, h, d) * 0.22) =>
    cached('rb' + [w, h, d, r], () =>
      r < 0.035 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, r),
    ),
  cyl: (rt: number, rb: number, h: number, s = 20) =>
    cached('cy' + [rt, rb, h, s], () => new THREE.CylinderGeometry(rt, rb, h, s)),
  torus: (r: number, t: number) =>
    cached('to' + [r, t], () => new THREE.TorusGeometry(r, t, 12, 40)),
  ico: (r: number) => cached('ic' + r, () => new THREE.IcosahedronGeometry(r, 0)),
  sphere: (r: number) => cached('sp' + r, () => new THREE.SphereGeometry(r, 16, 12)),
  cone: (r: number, h: number) => cached('co' + [r, h], () => new THREE.ConeGeometry(r, h, 16)),
};
export function part(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  shadow = true,
) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

type Animator = (dt: number, t: number) => boolean;
type Pick = { type: string; id: string };
type Label = { el: HTMLElement; obj: THREE.Object3D; lift: number; prio: number };

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
  controls: OrbitControls;
  palette: Palette;
  quality = detectQuality();
  sun = new THREE.DirectionalLight();
  hemi = new THREE.HemisphereLight();
  root = new THREE.Group();
  labels: Label[] = [];
  animators: Animator[] = [];
  pickables: THREE.Object3D[] = [];
  onPick: (pick: Pick | null) => void = () => {};
  onTheme: () => void = () => {};
  playing = true;
  private dirty = true;
  private composer: { render(): void; setSize(w: number, h: number): void } | null = null;
  private renders = 0;
  private lastInput = performance.now();
  private fitSph = new THREE.Spherical();
  private panBox: { w: number; d: number } | null = null;
  private zoomRange = { min: 0.4, max: 1.3 };
  private labelLayer: HTMLElement;
  private extent = { w: 24, d: 14 };
  portrait = false;

  static create(container: HTMLElement): Stage | null {
    try {
      const probe = document.createElement('canvas');
      if (!probe.getContext('webgl2') && !probe.getContext('webgl')) throw new Error('no webgl');
      return new Stage(container);
    } catch {
      container.innerHTML =
        '<div class="nogl"><strong>3D is not available</strong><span>This browser or device could not start WebGL. Try Chrome, or turn on hardware acceleration.</span></div>';
      return null;
    }
  }

  private constructor(private container: HTMLElement) {
    const q = this.quality;
    this.palette = new Palette(THEMES[loadThemeId()]);
    this.renderer = new THREE.WebGLRenderer({
      antialias: !q.touch || q.dpr < 1.5,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(q.dpr);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;
    // No GPU (software WebGL): every pixel and pass is CPU work, so skip the ambient-occlusion pass and render
    // at 1x. A slow frame would otherwise starve the page's input and UI (seconds per tap). ?quality=full keeps all.
    const url = new URLSearchParams(location.search);
    if (isSoftwareGl(this.renderer) && url.get('quality') !== 'full') {
      q.software = true;
      q.gtao = false;
      q.dpr = 1;
      q.shadowMap = Math.min(q.shadowMap, 1024);
      this.renderer.setPixelRatio(1);
      // The shadow pass is redrawn every few frames (below), not every frame.
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }
    container.appendChild(this.renderer.domElement);
    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'labels';
    container.appendChild(this.labelLayer);

    this.scene.add(this.root);
    this.scene.add(this.hemi);
    this.sun.position.set(-9, 18, 11);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
    const s = this.sun.shadow.camera;
    s.left = -17;
    s.right = 17;
    s.top = 17;
    s.bottom = -17;
    s.near = 2;
    s.far = 60;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 4;
    this.scene.add(this.sun);
    this.applyTheme();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    // No camera animation (owner, 2026-12-13): no damping or inertia, no idle rotation.
    this.controls.enableDamping = false;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 95;
    this.controls.maxPolarAngle = 1.47;
    this.controls.autoRotate = false;
    this.controls.addEventListener('start', () => {
      this.lastInput = performance.now();
    });
    this.controls.addEventListener('change', () => this.invalidate());

    this.bindPicking();
    new ResizeObserver(() => this.resize()).observe(container);
    document.addEventListener('visibilitychange', () => this.invalidate());
    if (q.gtao) void this.enableGtao();
    if (pageParams().get('perf') === '1') this.perfReadout();
    requestAnimationFrame(this.frame);
  }

  get theme() {
    return this.palette.theme;
  }
  setTheme(id: ThemeId) {
    this.palette.setTheme(THEMES[id]);
    saveThemeId(id);
    this.applyTheme();
    this.onTheme();
    this.invalidate();
  }
  private applyTheme() {
    const t = this.palette.theme;
    this.scene.background = new THREE.Color(t.colors.bg);
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.set(t.colors.bg);
    else this.scene.fog = new THREE.Fog(t.colors.bg, 70, 160);
    this.sun.color.set(t.sun.color);
    this.sun.intensity = t.sun.intensity;
    this.hemi.color.set(t.hemi.sky);
    this.hemi.groundColor.set(t.hemi.ground);
    this.hemi.intensity = t.hemi.intensity;
  }

  invalidate() {
    this.dirty = true;
  }

  /** Keep the camera inside the board: pan target within a box (board units), zoom within a range of the fitted distance. */
  limitView(box: { w: number; d: number }, min: number, max: number) {
    this.panBox = box;
    this.zoomRange = { min, max };
    this.applyZoomRange();
  }
  private applyZoomRange() {
    if (!this.panBox) return;
    this.controls.minDistance = this.fitSph.radius * this.zoomRange.min;
    this.controls.maxDistance = this.fitSph.radius * this.zoomRange.max;
  }

  private focusTo = new THREE.Vector3();
  /** Move the orbit target to a board point at once (camera moves with it), keeping the zoom. */
  focusOn(x: number, y: number, z: number) {
    this.focusTo.set(x, y, z);
    const d = this.focusTo.clone().sub(this.controls.target);
    this.camera.position.add(d);
    this.controls.target.copy(this.focusTo);
    // Clamp now, not at the next drawn frame: a paced (software) loop draws seconds later, and the pose must not move then.
    this.keepInBox();
    this.invalidate();
  }
  /** Pan target (and camera with it) back inside the board's box; true when it moved. */
  private keepInBox() {
    if (!this.panBox) return false;
    const hw = this.portrait ? this.panBox.d : this.panBox.w;
    const hd = this.portrait ? this.panBox.w : this.panBox.d;
    const tg = this.controls.target;
    const nx = Math.max(-hw, Math.min(hw, tg.x)),
      nz = Math.max(-hd, Math.min(hd, tg.z));
    if (nx === tg.x && nz === tg.z) return false;
    this.camera.position.x += nx - tg.x;
    this.camera.position.z += nz - tg.z;
    tg.x = nx;
    tg.z = nz;
    return true;
  }
  /** Board extent in world units (width along x, depth along z) for camera fitting. */
  setExtent(w: number, d: number) {
    this.extent = { w, d };
    this.resize();
  }

  label(obj: THREE.Object3D, text: string, dot: string, lift: number, pick?: Pick, prio?: number) {
    const el = document.createElement('button');
    el.className = 'tag';
    el.innerHTML = '<i></i><span></span>';
    (el.querySelector('i') as HTMLElement).style.background = dot;
    (el.querySelector('span') as HTMLElement).textContent = text;
    if (pick) el.addEventListener('click', () => this.onPick(pick));
    else el.tabIndex = -1;
    this.labelLayer.appendChild(el);
    this.labels.push({ el, obj, lift, prio: prio ?? (pick?.type === 'machine' ? 0 : 1) });
    return el;
  }

  /** Fit the whole board. Always instant: camera changes do not animate. */
  fit(_animate = false) {
    const w = this.container.clientWidth || 1,
      h = this.container.clientHeight || 1;
    const aspect = w / h;
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    // On a portrait phone the board's long side runs up the screen.
    const across = this.portrait ? this.extent.d : this.extent.w;
    const along = this.portrait ? this.extent.w : this.extent.d;
    const polar = 0.86;
    const dist = Math.max(
      (across / 2 + 1.2) / Math.tan(hfov / 2),
      (along * Math.cos(polar) * 0.5 + along * 0.32 + 1.5) / Math.tan(vfov / 2),
    );
    const azimuth = this.portrait ? -0.35 : -0.5;
    this.fitSph.set(dist, polar, azimuth);
    this.applyZoomRange();
    this.scene.fog = new THREE.Fog(this.palette.theme.colors.bg, dist * 1.5, dist * 3);
    this.controls.target.set(0, 0, 0);
    this.placeCamera(this.fitSph);
    this.invalidate();
  }
  private placeCamera(s: THREE.Spherical) {
    this.camera.position.setFromSpherical(s).add(this.controls.target);
    this.camera.lookAt(this.controls.target);
  }

  private resize() {
    const w = this.container.clientWidth,
      h = this.container.clientHeight;
    if (!w || !h) return;
    // Software WebGL: every presented frame is read back into the software compositor, which blocks the page in
    // proportion to the canvas pixels. Keep the canvas near SOFT_PIXELS (phones stay at 1x, big windows go softer).
    if (this.quality.software) {
      this.quality.dpr = Math.min(1, Math.sqrt(SOFT_PIXELS / (w * h)));
      this.renderer.setPixelRatio(this.quality.dpr);
    }
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
    const portrait = w / h < 0.9;
    if (portrait !== this.portrait) {
      this.portrait = portrait;
      this.root.rotation.y = portrait ? Math.PI / 2 : 0;
      this.fit(false);
    }
    this.invalidate();
  }

  private async enableGtao() {
    try {
      const [{ EffectComposer }, { RenderPass }, { GTAOPass }, { OutputPass }] = await Promise.all([
        import('three/examples/jsm/postprocessing/EffectComposer.js'),
        import('three/examples/jsm/postprocessing/RenderPass.js'),
        import('three/examples/jsm/postprocessing/GTAOPass.js'),
        import('three/examples/jsm/postprocessing/OutputPass.js'),
      ]);
      // The board may have been replaced while the passes loaded.
      if (this.disposed) return;
      const w = this.container.clientWidth,
        h = this.container.clientHeight;
      const composer = new EffectComposer(this.renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const gtao = new GTAOPass(this.scene, this.camera, w, h);
      gtao.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.2, thickness: 1.2, scale: 1 });
      gtao.blendIntensity = 0.85;
      composer.addPass(gtao);
      composer.addPass(new OutputPass());
      composer.setSize(w, h);
      this.composer = composer;
      this.invalidate();
    } catch {
      this.composer = null;
    }
  }

  private bindPicking() {
    const el = this.renderer.domElement;
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number; t: number; f: number } | null = null;
    el.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY, t: e.timeStamp, f: this.renders };
      this.lastInput = performance.now();
    });
    el.addEventListener('pointerup', (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      // A tap is short in time, or spans at most two frames: on a loaded device (CI, a slow phone) one
      // software-rendered frame can take longer than the whole tap, and the press must not become a hold.
      const quick = e.timeStamp - down.t < 600 || this.renders - down.f <= 2;
      down = null;
      if (moved > 8 || !quick) return;
      const rect = el.getBoundingClientRect();
      const p = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      ray.setFromCamera(p, this.camera);
      for (const hit of ray.intersectObjects(this.pickables, true)) {
        let o: THREE.Object3D | null = hit.object;
        while (o && !o.userData.pick) o = o.parent;
        if (o) {
          this.onPick(o.userData.pick as Pick);
          return;
        }
      }
      this.onPick(null);
    });
  }

  private last = performance.now();
  private disposed = false;
  /** Stop rendering and release the GPU context (the app unmounts the board). */
  dispose() {
    this.disposed = true;
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
  /** Frame pacing: after a slow frame the loop rests as long as that frame took (see the end of frame()). */
  private restUntil = 0;
  /** Main-thread milliseconds of the last drawn frame (animators, render, labels). */
  frameMs = 0;
  /** Software WebGL: when the last frame finished rendering, and the frame spacing (ms) its presentation sets. */
  private renderEnd = 0;
  softInterval = 100;
  private frame = (now: number) => {
    if (this.disposed) return;
    requestAnimationFrame(this.frame);
    // A slow device (software WebGL, an old phone) draws at most half the time: taps, scrolling and the panels
    // get the other half instead of waiting seconds behind back-to-back frames. A fast device never rests.
    const start = performance.now();
    if (start < this.restUntil) return;
    // Software WebGL: at most 10 frames a second, the rest of the CPU is the page's.
    if (this.quality.software) {
      // How long presenting the last frame held the main thread: from the end of its render to this callback.
      if (this.renderEnd) {
        const held = start - this.renderEnd;
        this.renderEnd = 0;
        this.softInterval = Math.min(2000, Math.max(100, 0.7 * this.softInterval + 0.3 * 2 * held));
      }
      // Draw again only after twice that: the page keeps at least half of its main thread.
      if (now - this.last < this.softInterval) return;
    }
    // dt is capped against jumps; software frames are paced (a few a second), so their cap is the pacing's.
    const dt = Math.min(this.quality.software ? 0.5 : 0.05, (now - this.last) / 1000);
    this.last = now;
    if (document.hidden) return;
    let need = this.dirty;
    this.dirty = false;
    if (this.controls.enabled && this.controls.update(dt)) need = true;
    if (this.keepInBox()) need = true;
    const t = now / 1000;
    for (const a of this.animators) if (a(dt, t)) need = true;
    if (!need) return;
    this.renderer.info.reset();
    if (this.quality.software && this.renders % 8 === 0) this.renderer.shadowMap.needsUpdate = true;
    const t0 = performance.now();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    // A device that cannot afford the ambient-occlusion pass (three slow frames in a row) drops it.
    if (this.composer) {
      this.slowFrames = performance.now() - t0 > 120 ? this.slowFrames + 1 : 0;
      if (this.slowFrames >= 3) {
        this.composer = null;
        this.invalidate();
      }
    }
    this.renders++;
    this.placeLabels();
    this.frameMs = performance.now() - start;
    if (this.quality.software) this.renderEnd = performance.now();
    this.restUntil = this.frameMs > 40 ? performance.now() + this.frameMs : 0;
  };

  private slowFrames = 0;
  private v = new THREE.Vector3();
  private placeLabels() {
    const w = this.container.clientWidth,
      h = this.container.clientHeight;
    const shown: { l: Label; x: number; y: number; z: number }[] = [];
    for (const l of this.labels) {
      l.obj.getWorldPosition(this.v);
      this.v.y += l.lift * l.obj.scale.y;
      this.v.project(this.camera);
      const x = (this.v.x * 0.5 + 0.5) * w,
        y = (-this.v.y * 0.5 + 0.5) * h;
      // A label whose point is off the stage is hidden, not clipped at the edge.
      const visible =
        this.v.z < 1 &&
        l.obj.visible &&
        l.obj.scale.y > 0.6 &&
        x >= 0 &&
        x <= w &&
        y >= 0 &&
        y <= h;
      if (visible) shown.push({ l, x, y, z: this.v.z });
      else {
        l.el.style.opacity = '0';
        l.el.style.pointerEvents = 'none';
      }
    }
    // Declutter: stations first, then nearer ones; a label that would cover one already placed stays hidden
    // (it still shows when its station is tapped), so two labels never overlap. A label near a side edge is
    // slid inside the stage (phones: no "ut" or "Circ…" cut at the edge).
    shown.sort((a, b) => a.l.prio - b.l.prio || a.z - b.z);
    const placed: [number, number, number, number][] = [];
    const M = 4;
    // Read every size first, then write each label once: a style write between reads restarts the fade, and
    // a label written visible then hidden in one frame would flicker over the one it yields to.
    const sizes = shown.map(({ l }) => [l.el.offsetWidth || 90, l.el.offsetHeight || 22]);
    shown.forEach(({ l, x, y: y0 }, i) => {
      const lw = Math.min(sizes[i][0], w - 2 * M),
        lh = sizes[i][1];
      const cx = Math.min(Math.max(x, lw / 2 + M), w - lw / 2 - M);
      const y = Math.max(y0, lh + M);
      l.el.style.transform =
        'translate(' + cx.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%, -100%)';
      const r: [number, number, number, number] = [cx - lw / 2, y - lh, cx + lw / 2, y];
      const hidden = placed.some((p) => r[0] < p[2] && p[0] < r[2] && r[1] < p[3] && p[1] < r[3]);
      l.el.style.opacity = hidden ? '0' : '1';
      l.el.style.pointerEvents = hidden ? 'none' : '';
      if (!hidden) placed.push(r);
    });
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
        this.quality.tier +
        (this.quality.software ? ' · software' : '') +
        (this.composer ? ' · GTAO' : '');
    }, 500);
  }
}

/** Minimal HUD shared by both pages: icon-only top bar, stats pill, tap-only detail sheet. */
export type SheetRow = [string, string];
export interface HudHost {
  playing: boolean;
  readonly theme: Theme;
  setTheme(id: ThemeId): void;
  fit(animate: boolean): void;
  invalidate(): void;
}
/** URL of one of the demo pages, keeping theme/perf params and dropping focus state. */
/** 'board' is the Floor Plan view (the factory board), 'place' the Place View (site plot), 'world' the map. */
export function pageUrl(page: 'board' | 'place' | 'world', extra: Record<string, string> = {}) {
  const q = pageParams();
  for (const k of ['focus', 'from', 'level']) q.delete(k);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  const s = q.toString();
  return (
    './' +
    (page === 'board' ? 'index.html' : page === 'place' ? 'place.html' : 'world.html') +
    (s ? '?' + s : '')
  );
}
/** Go to another demo page at once. View changes do not animate (owner, 2026-12-13). */
export function goWithFade(url: string) {
  if (navHook) return navHook(url);
  location.href = url;
}
/** Kept for the scenes that call it on arrival: no fade, view changes do not animate. */
export function fadeIn() {}

export type SheetAction = { icon: keyof typeof ICONS; label: string; run: () => void };
export class Hud {
  onView: (v: 'physical' | 'logical') => void = () => {};
  onClose: () => void = () => {};
  onOpen: () => void = () => {};
  private views: HTMLElement | null = null;
  private top!: HTMLElement;
  private sheet: HTMLElement;
  private help: HTMLElement;
  private stats: HTMLElement;
  private playBtn: HTMLButtonElement;
  constructor(
    private stage: HudHost,
    page: 'board' | 'world',
    helpLines: string[],
  ) {
    const top = document.createElement('header');
    top.className = 'hud-top';
    top.innerHTML =
      '<div class="brand"><b>Ω</b><span>' +
      (page === 'board' ? 'Floor plan' : 'World') +
      '</span></div>' +
      '<nav class="seg" aria-label="Pages">' +
      '<a href="./index.html' +
      qs() +
      '" class="' +
      (page === 'board' ? 'on' : '') +
      '" aria-label="Floor plan">' +
      ICONS.board +
      '</a><a href="./place.html' +
      qs() +
      '" aria-label="Place View">' +
      ICONS.building +
      '</a><a href="./world.html' +
      qs() +
      '" class="' +
      (page === 'world' ? 'on' : '') +
      '" aria-label="World map">' +
      ICONS.globe +
      '</a></nav>' +
      '<div class="tools">' +
      '<button class="icon" data-act="play" aria-label="Pause"></button>' +
      '<button class="icon" data-act="theme" aria-label="Switch theme">' +
      ICONS.palette +
      '</button>' +
      '<button class="icon" data-act="fit" aria-label="Reset view">' +
      ICONS.fit +
      '</button>' +
      '<button class="icon" data-act="help" aria-label="Help" aria-expanded="false">' +
      ICONS.info +
      '</button></div>';
    mountRoot().appendChild(top);
    this.top = top;
    // A game Scenario stays on its one Floor Plan: the Place View and World map buttons are not there.
    if (navLock)
      top.querySelectorAll('nav.seg a:not([aria-label="Floor plan"])').forEach((a) => a.remove());
    // In the app the page switcher swaps views in place.
    top.querySelectorAll<HTMLAnchorElement>('nav.seg a').forEach(
      (a) =>
        (a.onclick = (e) => {
          if (!navHook) return;
          e.preventDefault();
          navHook(a.getAttribute('href')!);
        }),
    );
    const from = pageParams().get('from');
    if (page === 'board' && !navLock && (from === 'world' || from === 'place')) {
      const back = document.createElement('a');
      back.className = 'back';
      back.setAttribute(
        'aria-label',
        from === 'place' ? 'Back to the Place View' : 'Back to the site on the map',
      );
      back.innerHTML = ICONS.back;
      back.href =
        from === 'place'
          ? pageUrl('place', { site: pageParams().get('site') ?? 'f1' })
          : pageUrl('world', {
              focus: 'site:' + (pageParams().get('site') ?? 'f1'),
              level: '6',
            });
      back.onclick = (e) => {
        e.preventDefault();
        goWithFade(back.href + (back.href.includes('?') ? '&' : '?') + 'from=board');
      };
      top.insertBefore(back, top.firstChild);
    }
    this.playBtn = top.querySelector('[data-act=play]') as HTMLButtonElement;
    this.syncPlay();
    this.playBtn.onclick = () => {
      stage.playing = !stage.playing;
      this.syncPlay();
      stage.invalidate();
    };
    (top.querySelector('[data-act=theme]') as HTMLButtonElement).onclick = () => {
      const ids = Object.keys(THEMES) as ThemeId[];
      stage.setTheme(ids[(ids.indexOf(stage.theme.id) + 1) % ids.length]);
      this.toast(stage.theme.name);
    };
    (top.querySelector('[data-act=fit]') as HTMLButtonElement).onclick = () => stage.fit(true);
    const helpBtn = top.querySelector('[data-act=help]') as HTMLButtonElement;

    this.help = document.createElement('div');
    this.help.className = 'pop help';
    this.help.hidden = true;
    this.help.innerHTML = '<ul>' + helpLines.map((l) => '<li>' + l + '</li>').join('') + '</ul>';
    mountRoot().appendChild(this.help);
    helpBtn.onclick = () => {
      this.help.hidden = !this.help.hidden;
      helpBtn.setAttribute('aria-expanded', String(!this.help.hidden));
    };

    this.stats = document.createElement('div');
    this.stats.className = 'hud-stats';
    mountRoot().appendChild(this.stats);
    const refresh = setInterval(() => {
      if (!this.stats.isConnected) clearInterval(refresh);
      else if (liveStats()) this.setStats([]);
    }, 1000);

    this.sheet = document.createElement('section');
    this.sheet.className = 'sheet';
    this.sheet.setAttribute('aria-live', 'polite');
    mountRoot().appendChild(this.sheet);
  }
  /** Physical / Logical switch for the world page (icons only, under the top bar). */
  addViews(initial: 'physical' | 'logical') {
    const v = document.createElement('nav');
    v.className = 'seg viewseg';
    v.setAttribute('aria-label', 'World view');
    v.innerHTML =
      '<button data-v="physical" aria-label="Physical view (globe)">' +
      ICONS.globe +
      '</button><button data-v="logical" aria-label="Logical view (network)">' +
      ICONS.network +
      '</button>';
    mountRoot().appendChild(v);
    this.views = v;
    this.setView(initial);
    v.querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', () => {
        const next = b.dataset.v as 'physical' | 'logical';
        this.setView(next);
        this.onView(next);
      }),
    );
  }
  setView(v: 'physical' | 'logical') {
    this.views
      ?.querySelectorAll('button')
      .forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  }
  private syncPlay() {
    this.playBtn.innerHTML = this.stage.playing ? ICONS.pause : ICONS.play;
    this.playBtn.setAttribute('aria-label', this.stage.playing ? 'Pause' : 'Play');
  }
  /** Add an icon button at the start of the tool group. */
  addTool(icon: keyof typeof ICONS, label: string, run: () => void) {
    const b = document.createElement('button');
    b.className = 'icon';
    b.setAttribute('aria-label', label);
    b.innerHTML = ICONS[icon];
    b.onclick = run;
    this.top.querySelector('.tools')!.prepend(b);
    return b;
  }
  setStats(items: [keyof typeof ICONS, string][]) {
    // In the app the real game supplies the numbers (credits, flow rate); standalone pages show demo values.
    const l = liveStats();
    if (l)
      items = [
        ['bolt', l.rate.toFixed(1) + '/s'],
        ['coin', Math.round(l.credits).toLocaleString()],
      ];
    this.stats.innerHTML = items
      .map(([icon, text]) => '<span>' + ICONS[icon] + '<b>' + text + '</b></span>')
      .join('');
  }
  open(
    title: string,
    tone: 'good' | 'warn' | 'idle',
    status: string,
    rows: SheetRow[],
    note = '',
    actions: SheetAction[] = [],
  ) {
    this.help.hidden = true;
    this.onOpen();
    this.sheet.innerHTML =
      '<div class="grab"></div><header><strong></strong><em class="' +
      tone +
      '"></em><button class="icon close" aria-label="Close">' +
      ICONS.close +
      '</button></header><dl></dl>' +
      (note ? '<details><summary>More</summary><p></p></details>' : '');
    (this.sheet.querySelector('strong') as HTMLElement).textContent = title;
    (this.sheet.querySelector('em') as HTMLElement).textContent = status;
    const dl = this.sheet.querySelector('dl') as HTMLElement;
    for (const [k, v] of rows) {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      dl.append(dt, dd);
    }
    if (note) (this.sheet.querySelector('p') as HTMLElement).textContent = note;
    if (actions.length) {
      const bar = document.createElement('div');
      bar.className = 'acts';
      for (const a of actions) {
        const b = document.createElement('button');
        b.innerHTML = ICONS[a.icon] + '<span></span>';
        b.querySelector('span')!.textContent = a.label;
        b.onclick = a.run;
        bar.appendChild(b);
      }
      this.sheet.appendChild(bar);
    }
    (this.sheet.querySelector('.close') as HTMLButtonElement).onclick = () => {
      this.close();
      this.onClose();
    };
    this.sheet.classList.add('open');
  }
  close() {
    this.sheet.classList.remove('open');
  }
  toast(text: string) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = text;
    mountRoot().appendChild(t);
    setTimeout(() => t.remove(), 1400);
  }
}

// ---------- embedding: where the HUD mounts and how page navigation is handled ----------
let root: HTMLElement | null = null;
let navHook: ((url: string) => void) | null = null;
/** A game Scenario is active: the player stays on its one Floor Plan (no Place View, no World map). */
let navLock = false;
export const setNavLock = (v: boolean) => {
  navLock = v;
};
export const navLocked = () => navLock;
/** The element the HUD, sheets and labels mount into: the page body in the standalone pages, an overlay in the app. */
const qs = () => {
  const s = pageParams().toString();
  return s ? '?' + s : '';
};
export const mountRoot = () => root ?? document.body;
export function setMountRoot(el: HTMLElement | null) {
  root = el;
}
/** In the app, page links (world.html / index.html?...) switch views in place instead of loading a page. */
export function setNavHook(fn: ((url: string) => void) | null) {
  navHook = fn;
}

let params: URLSearchParams | null = null;
/** The page's query (focus, site, view...): location.search on the standalone pages, set by the app overlay. */
export const pageParams = () => params ?? new URLSearchParams(location.search);
export function setPageParams(p: URLSearchParams | null) {
  params = p;
}

// ---------- shared view state for map, board and Tree View ----------
export type Grouping = 'place' | 'stage' | 'role' | 'mode' | 'origin' | 'bom' | 'used';
export const GROUPINGS: { id: Grouping; name: string }[] = [
  { id: 'place', name: 'Place' },
  { id: 'stage', name: 'Stage' },
  { id: 'role', name: 'Role' },
  { id: 'mode', name: 'Transport' },
  { id: 'origin', name: 'Inner / outer' },
  { id: 'bom', name: 'Made of' },
  { id: 'used', name: 'Used in' },
];
/** Flow-kind filter (the three roots), active System and Tree grouping, shared by every 3D view. */
export const shared = {
  flow: { matter: true, energy: true, information: true } as Record<
    'matter' | 'energy' | 'information',
    boolean
  >,
  system: null as string | null,
  grouping: 'place' as Grouping,
};
const subs = new Set<() => void>();
export function onShared(fn: () => void) {
  subs.add(fn);
  return () => void subs.delete(fn);
}
export function setShared(patch: Partial<typeof shared>) {
  Object.assign(shared, patch);
  for (const fn of [...subs]) fn();
}

// ---------- live game numbers (the app shell feeds the HUD from the running engine; read-only) ----------
export type Live = { credits: number; rate: number };
let live: (() => Live) | null = null;
export const setLive = (fn: (() => Live) | null) => {
  live = fn;
};
export const liveStats = () => live?.() ?? null;
