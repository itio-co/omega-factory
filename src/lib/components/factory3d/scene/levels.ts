/**
 * Semantic zoom levels of the World map (Physical view). Pure maths, unit tested.
 * Altitude ratio a = camera distance / globe radius - 1. Each level owns a band of altitudes and a snap altitude.
 */
export type LevelId = 1 | 2 | 3 | 4 | 5 | 6;
export type LevelDef = { id: LevelId; key: string; name: string; max: number; snap: number };
/** From the top. max = upper altitude bound of the band; snap = where the camera settles. */
export const LEVELS: LevelDef[] = [
  { id: 1, key: 'world', name: 'World', max: Infinity, snap: 1.9 },
  { id: 2, key: 'continent', name: 'Continent', max: 1.35, snap: 0.95 },
  { id: 3, key: 'country', name: 'Country', max: 0.6, snap: 0.38 },
  { id: 4, key: 'region', name: 'Region', max: 0.22, snap: 0.13 },
  { id: 5, key: 'city', name: 'City', max: 0.07, snap: 0.04 },
  { id: 6, key: 'place', name: 'Place', max: 0.02, snap: 0.0075 },
];
export const MIN_ALT = 0.005;
export const MAX_ALT = 2.8;
export const altOf = (dist: number, R: number) => dist / R - 1;
export const distOf = (alt: number, R: number) => R * (1 + alt);

/** The level whose band holds this altitude. */
export function levelAt(alt: number): LevelId {
  let id: LevelId = 1;
  for (const l of LEVELS) if (alt < l.max) id = l.id;
  return id;
}
/** Nearest level in log-altitude, i.e. the one the camera should settle on after a free pinch. */
export function nearestLevel(alt: number): LevelId {
  const a = Math.log(Math.max(MIN_ALT, alt));
  let best: LevelId = 1;
  let bd = Infinity;
  for (const l of LEVELS) {
    const d = Math.abs(Math.log(l.snap) - a);
    if (d < bd) ((bd = d), (best = l.id));
  }
  return best;
}
export const snapAlt = (id: LevelId) => LEVELS[id - 1].snap;
export const clampLevel = (n: number): LevelId =>
  Math.max(1, Math.min(6, Math.round(n))) as LevelId;
/** One level in (never past the Place level: the map ends at a Place). */
export const levelIn = (id: LevelId): LevelId => clampLevel(id + 1);
export const levelOut = (id: LevelId): LevelId => clampLevel(id - 1);
/** Fraction 0..1 of the way through the level band (0 = top of the band). Handy for fades. */
export function bandPos(alt: number): number {
  const id = levelAt(alt);
  const hi = id === 1 ? MAX_ALT : LEVELS[id - 1].max;
  const lo = id === 6 ? MIN_ALT : LEVELS[id].max;
  return Math.max(
    0,
    Math.min(1, (Math.log(hi) - Math.log(Math.max(alt, lo))) / (Math.log(hi) - Math.log(lo))),
  );
}
