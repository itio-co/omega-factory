import * as THREE from 'three';

/** A ring is a flat [lon, lat, lon, lat, ...] array in degrees. A polygon is [outer, ...holes]. */
export type Poly = Float32Array[];
export type CountryRaw = { a: string; n: string; k: number; r: number; p: number[][][] };
export type RegionRaw = { n: string; t?: string; g: number; p: number[][][] };
export type Country = {
  a: string;
  n: string;
  continent: number;
  regionCount: number;
  polys: Poly[];
  bbox: Float32Array[]; // per polygon [minLon, minLat, maxLon, maxLat]
  range: [number, number]; // vertex range in the fill geometry
};
export type Region = {
  n: string;
  t?: string;
  polys: Poly[];
  bbox: Float32Array[];
  range: [number, number];
  centre: [number, number];
};

/** Delta-encoded int rings (0.01 degree units) to degrees. */
export function decodeRing(flat: number[], q = 100): Float32Array {
  const out = new Float32Array(flat.length);
  let x = 0,
    y = 0;
  for (let i = 0; i < flat.length; i += 2) {
    x = i ? x + flat[i] : flat[i];
    y = i ? y + flat[i + 1] : flat[i + 1];
    out[i] = x / q;
    out[i + 1] = y / q;
  }
  return out;
}
export const decodePolys = (raw: number[][][], q = 100): Poly[] =>
  raw.map((p) => p.map((r) => decodeRing(r, q)));
export function bboxOf(poly: Poly): Float32Array {
  const r = poly[0];
  let a = 1e9,
    b = 1e9,
    c = -1e9,
    d = -1e9;
  for (let i = 0; i < r.length; i += 2) {
    a = Math.min(a, r[i]);
    c = Math.max(c, r[i]);
    b = Math.min(b, r[i + 1]);
    d = Math.max(d, r[i + 1]);
  }
  return new Float32Array([a, b, c, d]);
}

const D2R = Math.PI / 180;
/** lon/lat degrees to a point on a sphere: lon 0 faces +z, east is +x, north is +y. */
export function lonLatToVec(lon: number, lat: number, r = 1, out = new THREE.Vector3()) {
  const cl = Math.cos(lat * D2R);
  return out.set(
    r * cl * Math.sin(lon * D2R),
    r * Math.sin(lat * D2R),
    r * cl * Math.cos(lon * D2R),
  );
}
export const vecToLonLat = (v: THREE.Vector3): [number, number] => [
  Math.atan2(v.x, v.z) / D2R,
  Math.asin(Math.max(-1, Math.min(1, v.y / v.length()))) / D2R,
];

function inRing(r: Float32Array, lon: number, lat: number) {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i],
      yi = r[i + 1],
      xj = r[j],
      yj = r[j + 1];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function inPoly(poly: Poly, lon: number, lat: number) {
  if (!inRing(poly[0], lon, lat)) return false;
  for (let h = 1; h < poly.length; h++) if (inRing(poly[h], lon, lat)) return false;
  return true;
}
export function inPolys(polys: Poly[], bbox: Float32Array[], lon: number, lat: number) {
  for (let i = 0; i < polys.length; i++) {
    const b = bbox[i];
    if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
    if (inPoly(polys[i], lon, lat)) return true;
  }
  return false;
}

export type Fill = { pos: number[]; col: number[] };
const tmp = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const cr = new THREE.Vector3(),
  e1 = new THREE.Vector3(),
  e2 = new THREE.Vector3();
/** Triangulates polygons in lon/lat, subdivides long edges, projects to the sphere. */
export function fillPolys(
  polys: Poly[],
  radius: number,
  color: [number, number, number],
  out: Fill,
  maxEdge = 3,
) {
  for (const poly of polys) {
    if (poly[0].length < 6) continue;
    const toV = (r: Float32Array) => {
      const a: THREE.Vector2[] = [];
      for (let i = 0; i < r.length; i += 2) a.push(new THREE.Vector2(r[i], r[i + 1]));
      return a;
    };
    const contour = toV(poly[0]);
    const holes = poly
      .slice(1)
      .filter((h) => h.length >= 6)
      .map(toV);
    let faces: number[][];
    try {
      faces = THREE.ShapeUtils.triangulateShape(contour, holes);
    } catch {
      continue;
    }
    const pts = contour.concat(...holes);
    const stack: THREE.Vector2[][] = faces.map((f) => [pts[f[0]], pts[f[1]], pts[f[2]]]);
    while (stack.length) {
      const t = stack.pop()!;
      const l01 = t[0].distanceTo(t[1]),
        l12 = t[1].distanceTo(t[2]),
        l20 = t[2].distanceTo(t[0]);
      const m = Math.max(l01, l12, l20);
      if (m > maxEdge) {
        const [a, b, c] = t;
        if (m === l01) {
          const mid = a.clone().add(b).multiplyScalar(0.5);
          stack.push([a, mid, c], [mid, b, c]);
        } else if (m === l12) {
          const mid = b.clone().add(c).multiplyScalar(0.5);
          stack.push([a, b, mid], [a, mid, c]);
        } else {
          const mid = c.clone().add(a).multiplyScalar(0.5);
          stack.push([a, b, mid], [mid, b, c]);
        }
        continue;
      }
      for (let k = 0; k < 3; k++) lonLatToVec(t[k].x, t[k].y, radius, tmp[k]);
      e1.subVectors(tmp[1], tmp[0]);
      e2.subVectors(tmp[2], tmp[0]);
      cr.crossVectors(e1, e2);
      const order = cr.dot(tmp[0]) > 0 ? [0, 1, 2] : [0, 2, 1];
      for (const k of order) {
        out.pos.push(tmp[k].x, tmp[k].y, tmp[k].z);
        out.col.push(color[0], color[1], color[2]);
      }
    }
  }
}

/** Ring outlines as LineSegments vertex pairs, subdivided so the line follows the sphere. */
export function outlinePolys(polys: Poly[], radius: number, out: number[], step = 2, holes = true) {
  const a = new THREE.Vector3(),
    b = new THREE.Vector3();
  for (const poly of polys)
    for (let h = 0; h < poly.length; h++) {
      if (h && !holes) break;
      const r = poly[h];
      const n = r.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const x0 = r[i * 2],
          y0 = r[i * 2 + 1],
          x1 = r[j * 2],
          y1 = r[j * 2 + 1];
        const len = Math.hypot(x1 - x0, y1 - y0);
        const seg = Math.max(1, Math.ceil(len / step));
        for (let s = 0; s < seg; s++) {
          lonLatToVec(x0 + ((x1 - x0) * s) / seg, y0 + ((y1 - y0) * s) / seg, radius, a);
          lonLatToVec(
            x0 + ((x1 - x0) * (s + 1)) / seg,
            y0 + ((y1 - y0) * (s + 1)) / seg,
            radius,
            b,
          );
          out.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
      }
    }
}
export function polyCentre(polys: Poly[], bbox: Float32Array[]): [number, number] {
  let best = 0,
    area = -1;
  bbox.forEach((b, i) => {
    const s = (b[2] - b[0]) * (b[3] - b[1]);
    if (s > area) {
      area = s;
      best = i;
    }
  });
  const b = bbox[best];
  return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
}
