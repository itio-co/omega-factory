import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  bboxOf,
  decodePolys,
  fillPolys,
  inPolys,
  lonLatToVec,
  vecToLonLat,
  type CountryRaw,
} from '../../demo/geo';

const dir = new URL('../../demo/public/data/', import.meta.url);
const countries = (
  JSON.parse(readFileSync(new URL('countries.json', dir), 'utf8')) as { c: CountryRaw[] }
).c.map((c) => {
  const polys = decodePolys(c.p);
  return { ...c, polys, bbox: polys.map(bboxOf) };
});
const at = (lon: number, lat: number) =>
  countries.find((c) => inPolys(c.polys, c.bbox, lon, lat))?.a;

describe('globe data', () => {
  it('maps lon/lat to the sphere and back', () => {
    const v = lonLatToVec(100.5, 13.75, 10);
    expect(v.length()).toBeCloseTo(10);
    const [lon, lat] = vecToLonLat(v);
    expect(lon).toBeCloseTo(100.5, 3);
    expect(lat).toBeCloseTo(13.75, 3);
  });
  it('finds countries by point', () => {
    expect(at(100.5, 13.75)).toBe('THA');
    expect(at(4.5, 51.9)).toBe('NLD');
    expect(at(-118.2, 34)).toBe('USA');
    expect(at(0, 0)).toBeUndefined();
  });
  it('ships a small country set and a Thailand region file with the six regions', () => {
    expect(countries.length).toBeGreaterThan(200);
    const th = JSON.parse(readFileSync(new URL('regions/THA.json', dir), 'utf8')) as {
      r: { n: string; t: string }[];
    };
    expect(th.r.map((r) => r.t).sort()).toEqual(
      [
        'ภาคกลาง',
        'ภาคตะวันตก',
        'ภาคตะวันออก',
        'ภาคตะวันออกเฉียงเหนือ',
        'ภาคใต้',
        'ภาคเหนือ',
      ].sort(),
    );
  });
  it('triangulates the world within a mobile-friendly budget', () => {
    const out = { pos: [] as number[], col: [] as number[] };
    for (const c of countries) fillPolys(c.polys, 10, [1, 1, 1], out, 3);
    const tris = out.pos.length / 9;
    expect(tris).toBeGreaterThan(5000);
    expect(tris).toBeLessThan(250000);
  });
});
