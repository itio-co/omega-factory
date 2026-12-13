import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

// A smoke test for the demo globe with a stub DOM and a stub WebGL renderer: no browser needed.
class Fake {
  style: Record<string, string> = {};
  children: Fake[] = [];
  dataset: Record<string, string> = {};
  listeners: Record<string, ((e: unknown) => void)[]> = {};
  classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
  clientWidth = 400;
  clientHeight = 800;
  hidden = false;
  innerHTML = '';
  textContent = '';
  className = '';
  onclick: unknown = null;
  tabIndex = 0;
  addEventListener(t: string, f: (e: unknown) => void) {
    (this.listeners[t] ??= []).push(f);
  }
  fire(t: string, e: Record<string, unknown> = {}) {
    for (const f of this.listeners[t] ?? []) f({ preventDefault() {}, pointerId: 1, ...e });
  }
  appendChild(c: Fake) {
    this.children.push(c);
    return c;
  }
  remove() {}
  append(...c: Fake[]) {
    this.children.push(...c);
  }
  querySelector() {
    return new Fake();
  }
  querySelectorAll() {
    return [] as Fake[];
  }
  setAttribute() {}
  setPointerCapture() {}
  prepend() {}
  insertBefore() {}
  closest() {
    return null;
  }
  scrollIntoView() {}
  firstChild = null;
  offsetWidth = 0;
  getContext() {
    return {};
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 400, height: 800 };
  }
}
vi.mock('three', async (orig) => {
  const t = await orig<typeof import('three')>();
  class StubRenderer {
    domElement = new Fake();
    info = { autoReset: true, reset() {}, render: { calls: 0, triangles: 0 } };
    renders = 0;
    setPixelRatio() {}
    setSize() {}
    getPixelRatio() {
      return 1;
    }
    render() {
      this.renders++;
    }
  }
  return { ...t, WebGLRenderer: StubRenderer };
});

describe('globe smoke test', () => {
  it('loads, zooms to regions, picks, and switches views without throwing', async () => {
    const frames: ((t: number) => void)[] = [];
    const body = new Fake();
    vi.stubGlobal('document', {
      body,
      hidden: false,
      baseURI: 'http://x/',
      createElement: () => new Fake(),
      querySelector: () => null,
      addEventListener() {},
    });
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    vi.stubGlobal('location', { search: '?theme=skylab', href: 'http://x/world.html' });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
      },
    );
    vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => frames.push(f));
    vi.stubGlobal('fetch', async (u: URL) => {
      const path = 'public/' + u.pathname.replace(/^\//, '');
      try {
        const txt = readFileSync(path, 'utf8');
        return { ok: true, json: async () => JSON.parse(txt) };
      } catch {
        return { ok: false, json: async () => ({}) };
      }
    });
    const { startGlobe } = await import('../../demo/globe');
    const container = new Fake();
    const g = startGlobe(container as unknown as HTMLElement) as unknown as Record<string, any>;
    expect(g).toBeTruthy();
    let now = 1000;
    const step = async (n: number) => {
      for (let i = 0; i < n; i++) {
        now += 16;
        const batch = frames.splice(0);
        for (const f of batch) f(now);
        if (i % 10 === 0) await new Promise((r) => setTimeout(r, 1));
      }
    };
    await step(30);
    await new Promise((r) => setTimeout(r, 300));
    await step(150);
    expect(g.countries.length).toBeGreaterThan(200);
    expect(g.land).toBeTruthy();
    expect(g.nodes.every((n: any) => n.country !== '')).toBe(true);
    expect(g.nodes.find((n: any) => n.def.id === 'f1').country).toBe('THA');

    // zoom in over Thailand: wheel up many times
    const canvas = g.renderer.domElement as Fake;
    for (let i = 0; i < 40; i++) canvas.fire('wheel', { deltaY: -200 });
    await step(120);
    await new Promise((r) => setTimeout(r, 200));
    await step(60);
    const tha = g.regions.get('THA');
    expect(tha?.status).toBe('ready');
    expect(g.regionsOn).toBe(true);
    expect(g.hidden.has('THA')).toBe(true);
    expect(g.cam.dist).toBeLessThan(10 * 1.2);

    // tap the middle of the screen: a region of Thailand or a node
    canvas.fire('pointerdown', { clientX: 200, clientY: 400 });
    canvas.fire('pointerup', { clientX: 200, clientY: 400 });
    await step(5);
    expect(g.sel).toBeTruthy();

    // Physical -> Logical -> Physical
    g.setView('logical');
    await step(60);
    expect(g.b).toBe(1);
    expect(g.globeGroup.visible).toBe(false);
    expect(g.routes.group.visible).toBe(false);
    // discrete zoom: starts at continents; a cluster per multi-site continent, member edges folded into aggregates
    expect(g.logExpanded).toEqual([]);
    expect(g.clusters.size).toBeGreaterThan(0);
    expect(g.aggGroup.children.length).toBeGreaterThan(0);
    const asia = [...g.clusters.keys()].find((k: string) => k === 'cont:Asia');
    expect(asia).toBeTruthy();
    expect(g.edges.find((e: any) => e.def.from === 'f1' && e.def.to === 'f2').mesh.visible).toBe(
      false,
    );
    // tap-to-expand one level, then the breadcrumb steps back
    g.expandCluster('cont:Asia');
    await step(60);
    expect(g.logExpanded).toEqual(['cont:Asia']);
    expect(g.clusters.has('cont:Asia')).toBe(false);
    expect(g.logCrumbSig).toBe('cont:Asia');
    g.collapseTo(0);
    await step(60);
    expect(g.clusters.has('cont:Asia')).toBe(true);
    // expanding everything shows every site and every flow
    const all = new Set<string>();
    for (const n of g.nodes)
      for (const k of [
        'cont:' + n.def.place.continent,
        'country:' + n.def.place.cc,
        'region:' + n.def.place.cc + ':' + n.def.place.region,
        'city:' + n.def.place.city,
      ])
        all.add(k);
    g.logExpanded = [...all];
    g.relayoutLogical(false);
    await step(5);
    expect(g.clusters.size).toBe(0);
    expect(g.edges.every((e: any) => e.mesh.visible)).toBe(true);
    const pos = g.nodes.map((n: any) => n.root.position.toArray());
    expect(pos.flat().every((v: number) => Number.isFinite(v))).toBe(true);
    canvas.fire('pointerdown', { clientX: 10, clientY: 10 });
    canvas.fire('pointerup', { clientX: 10, clientY: 10 });
    g.setView('physical');
    await step(60);
    expect(g.b).toBe(0);
    expect(g.globeGroup.visible).toBe(true);
    // physical view: real routes with instanced vehicles, great-circle arcs hidden
    expect(g.routes.group.visible).toBe(true);
    expect(g.edges.some((e: any) => e.mesh.visible)).toBe(false);
    expect(g.routes.vehicleCount).toBeGreaterThan(8);
    const modes = new Set(g.routes.segs.map((s: any) => s.seg.mode));
    expect(modes.size).toBe(4);
    // tap a route line in screen space and read the sheet
    const so = g.routes.segs.find((s: any) => s.seg.mode === 'sea' && s.edge === 'f1-f2');
    const mid = so.pts[Math.floor(so.pts.length / 2)].clone();
    const ll: [number, number] = [
      Math.atan2(mid.x, mid.z) / (Math.PI / 180),
      Math.asin(mid.y / mid.length()) / (Math.PI / 180),
    ];
    g.tw = null;
    g.cam.lon = ll[0];
    g.cam.lat = ll[1];
    g.cam.dist = g.tDist = 24;
    g.applyCamera();
    g.camera.updateMatrixWorld(true);
    const p = mid.clone().project(g.camera);
    const hit = g.routes.hit(
      g.camera,
      (p.x * 0.5 + 0.5) * g.w,
      (-p.y * 0.5 + 0.5) * g.h,
      g.w,
      g.h,
      14,
    );
    expect(hit).toEqual({ kind: 'seg', edge: 'f1-f2', seg: 1 });
    g.selectEdge('f1-f2', 1);
    expect(g.sel).toEqual({ kind: 'edge', id: 'f1-f2' });
    g.selectHub('rotterdam');
    expect(g.sel.id).toBe('hub:rotterdam');
    // zoom levels: band by altitude, snap after a free pinch, crumbs and tree sync
    g.cam.lon = 100.5;
    g.cam.lat = 13.75;
    g.cam.dist = g.tDist = 10 * 1.04;
    g.lodWanted = true;
    g.refreshLevel();
    expect(g.level).toBe(5);
    expect(g.crumbs.map((c: any) => c.name)).toContain('Thailand');
    expect(g.crumbs.at(-1).name).toBe('Bangkok');
    const synced: string[][] = [];
    g.onSync = (ids: string[]) => synced.push(ids);
    g.crumbSig = '';
    g.refreshLevel();
    expect(synced.at(-1)![0]).toBe('city:Bangkok');
    // continuous zoom in the physical view: no snap back to a level after a pinch
    const before = g.tDist;
    g.zoomBy(1.5, true);
    await step(40);
    expect(g.snapT).toBeLessThanOrEqual(0);
    expect(g.tDist - 10).toBeCloseTo((before - 10) * 1.5, 3);
    // hysteresis: right at a band edge the level holds
    g.level = 5;
    g.cam.dist = g.tDist = g.levelDist(5);
    g.refreshLevel();
    expect(g.level).toBe(5);
    // the site block replaces the node model when close
    g.cam.dist = g.tDist = g.levelDist(6);
    g.updateNodes();
    expect(g.nodes.find((n: any) => n.def.id === 'f1').site.visible).toBe(true);
    expect(g.nodes.find((n: any) => n.def.id === 'f1').root.visible).toBe(false);
    // a Place is the leaf of the map: selecting one with an inside view leaves the map for its board
    const { setNavHook } = await import('../../demo/core');
    const navs: string[] = [];
    setNavHook((u) => void navs.push(u));
    g.selectNode('f1');
    expect(navs.at(-1)).toMatch(/^\.\/place\.html\?.*site=f1/);
    // a Place without an inside view stays on the map and zooms one level in
    g.cam.dist = g.tDist = g.levelDist(1);
    g.level = 1;
    const plain = g.nodes.find((n: any) => n.def.id !== 'f1').def.id;
    g.selectNode(plain);
    expect(navs).toHaveLength(1);
    // camera moves land at once (no animation): the camera is already at the next level
    expect(g.tw).toBeNull();
    expect(g.cam.dist).toBeCloseTo(g.levelDist(2), 5);
    // nothing below a Place on the map's tree
    const below = (n: any): number =>
      n.kind === 'site'
        ? n.children.length
        : n.children.reduce((s: number, c: any) => s + below(c), 0);
    expect(below(g.tree)).toBe(0);
    setNavHook(null);
    g.tw = null;
    g.setTheme('diorama');
    await step(5);
    expect(g.renderer.renders).toBeGreaterThan(50);
  });
});
