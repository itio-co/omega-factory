import * as THREE from 'three';
import { G, part, type Palette } from './core';

/** Width of the site slab in its own units; the globe scales it to a real size on the map. */
export const SITE_UNITS = 6.4;
type Add = (o: THREE.Object3D) => void;

const strip = (
  p: Palette,
  role: string,
  x: number,
  z0: number,
  z1: number,
  w: number,
  y = 0.235,
) => {
  const len = Math.abs(z1 - z0);
  return part(G.rbox(w, 0.03, len, 0.01), p.mat(role), x, y, (z0 + z1) / 2, false);
};
/** A dock matching the board's Unload/Load Port: a platform with a bay door and bumpers. */
function dock(p: Palette, add: Add, x: number, z: number, dir: 1 | -1) {
  add(part(G.rbox(0.6, 0.22, 1.1, 0.05), p.mat('metal'), x, 0.31, z, false));
  add(part(G.rbox(0.1, 0.5, 0.8, 0.03), p.mat('dark'), x - dir * 0.28, 0.55, z, false));
  add(part(G.rbox(0.12, 0.12, 0.2, 0.03), p.mat('accent'), x + dir * 0.3, 0.3, z - 0.4, false));
  add(part(G.rbox(0.12, 0.12, 0.2, 0.03), p.mat('accent'), x + dir * 0.3, 0.3, z + 0.4, false));
}
function railSpur(p: Palette, add: Add, x: number, z0: number, z1: number) {
  add(strip(p, 'corridor', x, z0, z1, 0.5, 0.225));
  for (const dx of [-0.14, 0.14]) add(strip(p, 'dark', x + dx, z0, z1, 0.05, 0.25));
}
function roadSpur(p: Palette, add: Add, x: number, z0: number, z1: number) {
  add(strip(p, 'dark', x, z0, z1, 0.5, 0.235));
  add(strip(p, 'light', x, z0 + 0.3, z1 - 0.3, 0.04, 0.255));
}

/**
 * A simple 3D site block, nose along +z (towards the port): slab and yard, the walled factory with its
 * Unload Port (west) and Load Port (east), crates in the yard, and a road and a rail spur running to the port.
 */
export function buildSite(type: 'factory' | 'supplier' | 'market', p: Palette): THREE.Group {
  const g = new THREE.Group();
  const add: Add = (o) => g.add(o);
  add(part(G.rbox(SITE_UNITS, 0.2, SITE_UNITS, 0.06), p.mat('slabSide'), 0, 0.1, 0, false));
  add(part(G.rbox(6.0, 0.04, 6.0, 0.02), p.mat('floor'), 0, 0.22, 0, false));
  if (type === 'factory') {
    const wall = (w: number, d: number, x: number, z: number) =>
      add(part(G.rbox(w, 0.8, d, 0.04), p.mat('light'), x, 0.6, z, false));
    wall(3.8, 0.18, 0, -1.7);
    wall(3.8, 0.18, 0, 0.9);
    for (const sx of [-1.9, 1.9]) {
      wall(0.18, 0.8, sx, -1.3);
      wall(0.18, 0.6, sx, 0.6);
    }
    const tiles: [string, number][] = [
      ['planeA', -1.2],
      ['planeB', 0],
      ['planeC', 1.2],
    ];
    for (const [role, x] of tiles)
      add(part(G.rbox(1.0, 0.06, 2.3, 0.03), p.mat(role), x, 0.27, -0.4, false));
    add(part(G.rbox(0.55, 0.45, 0.55, 0.08), p.mat('a1'), -1.2, 0.52, -0.9, false));
    add(part(G.rbox(0.55, 0.5, 0.55, 0.08), p.mat('a2'), 0, 0.55, -0.1, false));
    add(part(G.rbox(0.55, 0.45, 0.55, 0.08), p.mat('a3'), 1.2, 0.52, -0.8, false));
    add(part(G.cyl(0.14, 0.18, 1.0, 10), p.mat('metal'), 1.0, 1.0, -1.2, false));
    dock(p, add, -2.25, -0.4, -1);
    dock(p, add, 2.25, -0.4, 1);
    roadSpur(p, add, -2.75, -0.4, 6.4);
    add(strip(p, 'dark', -2.5, -0.4, -0.4, 0.5));
    railSpur(p, add, 2.75, -0.4, 6.4);
    for (const [x, z] of [
      [-1.3, 1.8],
      [-0.6, 1.8],
      [1.0, 1.8],
    ] as [number, number][])
      add(part(G.rbox(0.5, 0.5, 0.5, 0.07), p.mat(x < 0 ? 'ore' : 'frame'), x, 0.5, z, false));
  } else if (type === 'supplier') {
    for (const [x, z, s] of [
      [-1.2, -0.8, 1],
      [0.2, -1.2, 1.3],
      [-0.2, 0.6, 0.8],
    ] as [number, number, number][])
      add(part(G.cone(0.8 * s, 1.1 * s), p.mat('ore'), x, 0.22 + 0.55 * s, z, false));
    add(part(G.rbox(1.2, 0.5, 0.7, 0.06), p.mat('a3'), 1.6, 0.5, -0.2, false));
    railSpur(p, add, 2.75, -0.4, 6.4);
    roadSpur(p, add, -2.75, -0.4, 6.4);
  } else {
    add(part(G.rbox(3.0, 0.9, 1.9, 0.08), p.mat('a1'), 0.2, 0.67, -0.6, false));
    add(part(G.rbox(3.2, 0.14, 2.1, 0.05), p.mat('accent'), 0.2, 1.17, -0.6, false));
    dock(p, add, -1.8, -0.6, -1);
    roadSpur(p, add, -2.75, -0.6, 6.4);
    add(strip(p, 'dark', -2.3, -0.6, -0.6, 0.5));
    for (const x of [-1.2, 0, 1.2])
      add(part(G.rbox(0.8, 0.04, 0.5, 0.01), p.mat('light'), x, 0.25, 1.8, false));
  }
  return g;
}
