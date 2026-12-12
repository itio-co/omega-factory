import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Palette } from './core';
import { lonLatToVec } from './geo';
import { EDGE_ROUTES, MODES, usedHubs, type Mode, type Segment } from './routes';
import { MOVER_HIDE_BELOW } from '../movers';
import { EDGES } from './worldData';

/**
 * The World map's Physical routes: real roads, sea lanes, rail corridors and air arcs, one tube per segment,
 * one small instanced vehicle mesh per mode (4 draw calls for every vehicle), and one instanced marker mesh
 * for ports, airports and rail hubs. Tap targets are found in screen space, so thin lines are easy to hit.
 */
const ALT: Record<Mode, number> = { sea: 1.003, road: 1.0055, rail: 1.0058, air: 1.006 };
const WIDTH: Record<Mode, number> = { sea: 0.032, road: 0.026, rail: 0.03, air: 0.02 };
const SPEED: Record<Mode, number> = { sea: 0.9, road: 0.45, rail: 0.8, air: 1.5 };
const MAX_VEHICLES: Record<Mode, number> = { sea: 4, road: 1, rail: 3, air: 2 };
export const MODE_ROLE: Record<Mode, string> = {
  road: 'modeRoad',
  sea: 'modeSea',
  rail: 'modeRail',
  air: 'modeAir',
};

/** A polyline on the globe that can be asked for a point and a heading by distance travelled. */
class Track extends THREE.Curve<THREE.Vector3> {
  cum: number[] = [0];
  len: number;
  constructor(public pts: THREE.Vector3[]) {
    super();
    for (let i = 1; i < pts.length; i++)
      this.cum.push(this.cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    this.len = this.cum[this.cum.length - 1] || 1e-6;
    this.arcLengthDivisions = Math.min(400, pts.length * 2);
  }
  getPoint(t: number, target = new THREE.Vector3()) {
    return this.at(t * this.len, target);
  }
  at(s: number, pos: THREE.Vector3, tan?: THREE.Vector3) {
    let lo = 0,
      hi = this.cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] <= s) lo = mid;
      else hi = mid;
    }
    const a = this.pts[lo],
      b = this.pts[hi];
    const span = this.cum[hi] - this.cum[lo] || 1e-6;
    const k = Math.min(1, Math.max(0, (s - this.cum[lo]) / span));
    pos.copy(a).lerp(b, k);
    if (tan) tan.copy(b).sub(a).normalize();
    return pos;
  }
}

function trackFor(seg: Segment, R: number) {
  const n = seg.pts.length;
  let km = 0;
  const lens = [0];
  const v = seg.pts.map(([lon, lat]) => lonLatToVec(lon, lat, 1, new THREE.Vector3()));
  for (let i = 1; i < n; i++) lens.push((km += v[i].distanceTo(v[i - 1])));
  const peak = seg.mode === 'air' ? Math.min(1, km / 1.5) * 0.1 : 0;
  const pts = v.map((p, i) => {
    const t = km ? lens[i] / km : 0;
    return p.multiplyScalar(R * (ALT[seg.mode] + peak * Math.pow(Math.sin(Math.PI * t), 0.8)));
  });
  return new Track(pts);
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r: number, len: number, x: number, y: number, z: number) =>
  new THREE.CylinderGeometry(r, r, len, 8).rotateX(Math.PI / 2).translate(x, y, z);
/** Small vehicles, about one unit long, nose along +z. */
function vehicleGeo(mode: Mode) {
  const parts: THREE.BufferGeometry[] = [];
  if (mode === 'road') {
    parts.push(box(0.5, 0.45, 0.32, 0, 0.3, 0.55), box(0.55, 0.6, 0.75, 0, 0.38, -0.2));
  } else if (mode === 'sea') {
    parts.push(
      box(0.5, 0.22, 1.1, 0, 0.12, -0.1),
      new THREE.ConeGeometry(0.25, 0.42, 4)
        .rotateX(Math.PI / 2)
        .rotateZ(Math.PI / 4)
        .translate(0, 0.12, 0.66),
      box(0.32, 0.3, 0.26, 0, 0.38, -0.4),
      box(0.4, 0.14, 0.4, 0, 0.3, 0.1),
    );
  } else if (mode === 'rail') {
    parts.push(
      box(0.4, 0.4, 0.5, 0, 0.26, 0.6),
      box(0.38, 0.34, 0.5, 0, 0.23, 0.05),
      box(0.38, 0.34, 0.5, 0, 0.23, -0.5),
    );
  } else {
    parts.push(
      cyl(0.1, 0.9, 0, 0.12, 0),
      box(1.0, 0.03, 0.22, 0, 0.12, 0.05),
      box(0.36, 0.03, 0.14, 0, 0.14, -0.4),
      box(0.03, 0.18, 0.16, 0, 0.22, -0.4),
    );
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()))!;
  g.computeVertexNormals();
  return g;
}

type SegObj = {
  edge: string;
  idx: number;
  seg: Segment;
  track: Track;
  mesh: THREE.Mesh;
  /** Route style: radius from volume per time, congestion 0..1 from colour. */
  radius: number;
  cong: number;
  arrows: THREE.Mesh[];
  pts: THREE.Vector3[];
};
type Vehicle = { so: SegObj; off: number };
export type RouteHit = { kind: 'seg'; edge: string; seg: number } | { kind: 'hub'; id: string };

export class RouteLayer {
  group = new THREE.Group();
  segs: SegObj[] = [];
  hubs = usedHubs();
  private meshes = {} as Record<Mode, THREE.InstancedMesh>;
  private vehicles: Record<Mode, Vehicle[]> = { road: [], sea: [], rail: [], air: [] };
  private hubMesh: THREE.InstancedMesh;
  private hubPos: THREE.Vector3[] = [];
  private hl: THREE.Mesh | null = null;
  private hlMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });

  constructor(
    private palette: Palette,
    private R: number,
  ) {
    for (const [edge, r] of Object.entries(EDGE_ROUTES))
      r.segs.forEach((seg, idx) => {
        const track = trackFor(seg, R);
        const mesh = new THREE.Mesh(
          new THREE.TubeGeometry(
            track,
            Math.max(2, Math.min(480, track.pts.length - 1)),
            WIDTH[seg.mode],
            4,
            false,
          ),
          palette.mat(MODE_ROLE[seg.mode], { rough: 0.5 }),
        );
        mesh.frustumCulled = false;
        mesh.material = (mesh.material as THREE.MeshStandardMaterial).clone();
        this.group.add(mesh);
        const arrows: THREE.Mesh[] = [];
        for (const f of [0.3, 0.7]) {
          const at = track.getPoint(f),
            tan = track.getTangent(f).normalize();
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 8), mesh.material);
          cone.position.copy(at);
          cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
          cone.frustumCulled = false;
          arrows.push(cone);
          this.group.add(cone);
        }
        const so: SegObj = {
          edge,
          idx,
          seg,
          track,
          mesh,
          pts: track.pts,
          radius: WIDTH[seg.mode],
          cong: 0,
          arrows,
        };
        this.segs.push(so);
        const n = Math.max(1, Math.min(MAX_VEHICLES[seg.mode], Math.round(track.len / 5)));
        for (let k = 0; k < n; k++) this.vehicles[seg.mode].push({ so, off: k / n });
      });
    for (const m of MODES) {
      const im = new THREE.InstancedMesh(
        vehicleGeo(m),
        palette.mat(MODE_ROLE[m], { emissive: MODE_ROLE[m], intensity: 0.25, rough: 0.5 }),
        Math.max(1, this.vehicles[m].length),
      );
      im.count = this.vehicles[m].length;
      im.frustumCulled = false;
      this.meshes[m] = im;
      this.group.add(im);
    }
    this.hubMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.1, 10, 8),
      new THREE.MeshStandardMaterial({ roughness: 0.4 }),
      this.hubs.length,
    );
    this.hubMesh.frustumCulled = false;
    this.hubs.forEach((h) =>
      this.hubPos.push(lonLatToVec(h.lon, h.lat, R * 1.0075, new THREE.Vector3())),
    );
    this.group.add(this.hubMesh);
    this.recolour();
    this.place(0, 0.5);
  }

  /** Opacity of individual vehicles (ships, trucks, trains, planes) under the movers-vs-routes rule. */
  moverAlpha = 1;
  setMoverAlpha(a: number) {
    this.moverAlpha = a;
    for (const m of MODES) this.meshes[m].visible = a > MOVER_HIDE_BELOW;
  }
  /**
   * Routes are the default picture: thickness = volume per time of the flow on the segment, colour = congestion
   * (green free, amber busy, red congested). Congestion is the share of the busiest segment's volume, a stand-in
   * until capacity per lane is content.
   */
  styleRoutes() {
    const vol = (edge: string) => EDGES.find((e) => e.from + '-' + e.to === edge)?.vol ?? 0;
    const vols = this.segs.map((s) => vol(s.edge));
    const top = Math.max(1e-9, ...vols);
    this.segs.forEach((so, i) => {
      const v = vols[i];
      so.cong = v / top;
      const r = WIDTH[so.seg.mode] * (0.6 + 1.2 * Math.sqrt(so.cong));
      if (Math.abs(r - so.radius) > 1e-4) {
        so.radius = r;
        so.mesh.geometry.dispose();
        so.mesh.geometry = new THREE.TubeGeometry(so.track, 48, r, 5, false);
      }
      const mat = so.mesh.material as THREE.MeshStandardMaterial;
      mat.color.set(so.cong < 0.5 ? '#4f9d69' : so.cong < 0.8 ? '#d9a12b' : '#c0392b');
      for (const a of so.arrows) a.visible = so.mesh.visible;
    });
  }

  /** World and Continent levels show the main trunk routes only; closer levels show everything. */
  setDetail(full: boolean) {
    for (const so of this.segs) {
      so.mesh.visible = full || so.seg.km >= 800;
      for (const a of so.arrows) a.visible = so.mesh.visible;
    }
    this.styleRoutes();
    this.hubMesh.visible = full;
  }

  get vehicleCount() {
    return MODES.reduce((s, m) => s + this.vehicles[m].length, 0);
  }

  recolour() {
    const col = new THREE.Color();
    this.hubs.forEach((h, i) => {
      const m: Mode = h.type === 'port' ? 'sea' : h.type === 'airport' ? 'air' : 'rail';
      this.hubMesh.setColorAt(i, col.copy(this.palette.color(MODE_ROLE[m])));
    });
    if (this.hubMesh.instanceColor) this.hubMesh.instanceColor.needsUpdate = true;
    this.hlMat.color.copy(this.palette.color('hl'));
  }

  /** Move the vehicles. size is the vehicle scale in world units. */
  place(phase: number, size: number) {
    const pos = new THREE.Vector3(),
      tan = new THREE.Vector3(),
      up = new THREE.Vector3(),
      right = new THREE.Vector3(),
      m = new THREE.Matrix4();
    for (const mode of MODES) {
      const list = this.vehicles[mode];
      list.forEach((v, i) => {
        const u = ((((phase * SPEED[mode]) / v.so.track.len + v.off) % 1) + 1) % 1;
        v.so.track.at(u * v.so.track.len, pos, tan);
        up.copy(pos).normalize();
        tan.addScaledVector(up, -tan.dot(up));
        if (tan.lengthSq() < 1e-12) tan.set(0, 0, 1);
        tan.normalize();
        right.crossVectors(up, tan);
        const s =
          size *
            Math.min(1, u / 0.04, (1 - u) / 0.04) *
            (mode === 'air' ? 0.9 : 1) *
            (v.so.mesh.visible ? this.moverAlpha : 0) +
          1e-4;
        m.makeBasis(
          right.multiplyScalar(s),
          up.clone().multiplyScalar(s),
          tan.clone().multiplyScalar(s),
        );
        m.setPosition(pos.addScaledVector(up, 0.02 * s));
        this.meshes[mode].setMatrixAt(i, m);
      });
      this.meshes[mode].instanceMatrix.needsUpdate = true;
    }
    const hs = size * 0.55 + 0.05;
    this.hubPos.forEach((p, i) => {
      m.makeScale(hs, hs, hs).setPosition(p);
      this.hubMesh.setMatrixAt(i, m);
    });
    this.hubMesh.instanceMatrix.needsUpdate = true;
  }

  highlight(edge: string | null, idx = 0) {
    if (this.hl) {
      this.group.remove(this.hl);
      this.hl.geometry.dispose();
      this.hl = null;
    }
    const so = edge ? this.segs.find((s) => s.edge === edge && s.idx === idx) : null;
    if (!so) return;
    this.hl = new THREE.Mesh(
      new THREE.TubeGeometry(
        so.track,
        Math.max(2, Math.min(480, so.pts.length - 1)),
        WIDTH[so.seg.mode] * 2.6,
        6,
        false,
      ),
      this.hlMat,
    );
    this.hl.renderOrder = 2;
    this.hl.frustumCulled = false;
    this.group.add(this.hl);
  }

  /** Nearest hub or route line to a tap, in screen pixels, on the visible side of the globe. */
  hit(
    camera: THREE.PerspectiveCamera,
    cx: number,
    cy: number,
    w: number,
    h: number,
    px: number,
  ): RouteHit | null {
    const cam = camera.position;
    const v = new THREE.Vector3();
    const R2 = this.R * this.R;
    const proj = (p: THREE.Vector3) => {
      if (p.dot(cam) < R2) return null;
      v.copy(p).project(camera);
      return v.z < 1 ? ([(v.x * 0.5 + 0.5) * w, (-v.y * 0.5 + 0.5) * h] as const) : null;
    };
    let best: RouteHit | null = null;
    let bd = px;
    this.hubPos.forEach((p, i) => {
      const s = proj(p);
      if (!s) return;
      const d = Math.hypot(s[0] - cx, s[1] - cy);
      if (d < Math.min(bd, px * 0.75)) ((bd = d), (best = { kind: 'hub', id: this.hubs[i].id }));
    });
    if (best) return best;
    for (const so of this.segs) {
      let prev: readonly [number, number] | null = null;
      for (const p of so.pts) {
        const s = proj(p);
        if (s && prev) {
          const dx = s[0] - prev[0],
            dy = s[1] - prev[1];
          const l2 = dx * dx + dy * dy || 1e-6;
          const t = Math.max(0, Math.min(1, ((cx - prev[0]) * dx + (cy - prev[1]) * dy) / l2));
          const d = Math.hypot(prev[0] + dx * t - cx, prev[1] + dy * t - cy);
          if (d < bd) ((bd = d), (best = { kind: 'seg', edge: so.edge, seg: so.idx }));
        }
        prev = s;
      }
    }
    return best;
  }
}
