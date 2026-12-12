import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  EDGE_ROUTES,
  HUBS,
  LANES,
  MODES,
  PLACES,
  gcKm,
  gcPoints,
  narrowLanes,
  nodeLL,
  seaRoute,
  type LL,
} from '../../demo/routes';
import { bboxOf, decodePolys, inPolys, type CountryRaw } from '../../demo/geo';

const dir = new URL('../../demo/public/data/', import.meta.url);
const countries = (
  JSON.parse(readFileSync(new URL('countries.json', dir), 'utf8')) as { c: CountryRaw[] }
).c.map((c) => {
  const polys = decodePolys(c.p);
  return { polys, bbox: polys.map(bboxOf) };
});
const onLand = ([lon, lat]: LL) => countries.some((c) => inPolys(c.polys, c.bbox, lon, lat));
const ports = HUBS.filter((h) => h.type === 'port');
/** Ports sit on the coast, and the simplified polygons cover some harbour approaches: allow a small radius. */
const inHarbour = (p: LL) => ports.some((h) => gcKm(p, [h.lon, h.lat]) <= (h.harbourKm ?? 0));
const landHits = (pts: LL[]) => pts.filter((p) => onLand(p) && !inHarbour(p));

describe('sea lanes', () => {
  it('no non-narrow lane crosses land', () => {
    const bad: string[] = [];
    for (const l of LANES) {
      if (l.narrow) continue;
      const hits = landHits(gcPoints(nodeLL(l.a), nodeLL(l.b), 0.1));
      if (hits.length)
        bad.push(l.a + '-' + l.b + ' @ ' + hits[0].map((v) => v.toFixed(2)).join(','));
    }
    expect(bad).toEqual([]);
  });
  it('lists only a few short canals and straits as exempt', () => {
    const n = narrowLanes();
    expect(n.length).toBeLessThanOrEqual(16);
    for (const l of n) expect(l.km).toBeLessThan(460);
  });
  it('waypoints are open water', () => {
    const bad = new Set<string>();
    for (const l of LANES)
      for (const id of [l.a, l.b]) if (onLand(nodeLL(id)) && !inHarbour(nodeLL(id))) bad.add(id);
    // the Suez Canal and Panama Canal waypoints are canal water inside the coarse land polygons
    for (const id of ['suez', 'said', 'gulf_s1', 'gulf_s2', 'pan_balboa', 'pan_colon'])
      bad.delete(id);
    expect([...bad]).toEqual([]);
  });
  it('routes every demo sea leg over water only', () => {
    let legs = 0;
    for (const r of Object.values(EDGE_ROUTES))
      for (const l of r.legs.filter((x) => x.mode === 'sea')) {
        legs++;
        const bad = landHits(l.pts);
        // canal stretches are the only allowed land hits, and they are named
        const canal = (p: LL) =>
          (p[0] > 32 && p[0] < 34 && p[1] > 27.5 && p[1] < 31.6) ||
          (p[0] > -80.1 && p[0] < -79.4 && p[1] > 8.7 && p[1] < 9.5);
        expect(bad.filter((p) => !canal(p)).slice(0, 2), r.id).toEqual([]);
      }
    expect(legs).toBeGreaterThanOrEqual(4);
  });
  it('goes through the real chokepoints', () => {
    const eu = seaRoute('laem_chabang', 'rotterdam');
    for (const c of [
      'Malacca Strait',
      'Bab-el-Mandeb',
      'Suez Canal',
      'Strait of Gibraltar',
      'Dover Strait',
    ])
      expect(eu.via).toContain(c);
    const cape = seaRoute('laem_chabang', 'rotterdam', ['suez']);
    expect(cape.via).toContain('Cape of Good Hope');
    expect(cape.via).not.toContain('Suez Canal');
    expect(cape.km).toBeGreaterThan(eu.km);
    expect(seaRoute('osaka_port', 'newark').via).toContain('Panama Canal');
    expect(eu.km).toBeGreaterThan(15000);
    expect(eu.km).toBeLessThan(26000);
  });
});

describe('edge routes', () => {
  it('cover all four modes, start and end at the world nodes', () => {
    const modes = new Set(Object.values(EDGE_ROUTES).flatMap((r) => r.modes));
    for (const m of MODES) expect(modes.has(m)).toBe(true);
    for (const r of Object.values(EDGE_ROUTES)) {
      const [a, b] = r.id.split('-');
      const first = r.legs[0].pts[0];
      const last = r.legs.at(-1)!.pts.at(-1)!;
      expect(gcKm(first, [PLACES[a].lon, PLACES[a].lat])).toBeLessThan(1);
      expect(gcKm(last, [PLACES[b].lon, PLACES[b].lat])).toBeLessThan(1);
      for (let i = 1; i < r.legs.length; i++)
        expect(gcKm(r.legs[i - 1].pts.at(-1)!, r.legs[i].pts[0])).toBeLessThan(1);
    }
  });
  it('land legs stay on the right side of the map: road and rail are on land', () => {
    for (const r of Object.values(EDGE_ROUTES))
      for (const l of r.legs.filter((x) => x.mode === 'road' || x.mode === 'rail')) {
        const off = l.pts.filter((p) => !onLand(p) && !inHarbour(p));
        // coarse polygons: allow up to 12% of samples (coastal hubs, lakes) but no long sea runs
        expect(off.length / l.pts.length, r.id + ' ' + l.from + '>' + l.to).toBeLessThan(0.12);
      }
  });
  it('air arcs are great circles between real airports', () => {
    const air = Object.values(EDGE_ROUTES).flatMap((r) => r.legs.filter((l) => l.mode === 'air'));
    expect(air.length).toBeGreaterThan(0);
    for (const l of air) expect(l.km).toBeGreaterThan(8000);
  });
});
