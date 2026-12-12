/**
 * Movers vs routes (decision 61). Default rendering of every mover (forklifts, trucks, AGVs, people, conveyor packets,
 * globe shipments) is its route. Individual movers show only in the Physical view, at deep zoom, when time runs slowly
 * enough that a mover travels at most MOVER_MAX_FRACTION of its route per frame. Coarse time levels show routes and
 * averages only. Movers are seeded samples of the flow rate, never stored objects.
 */
import { littlesLaw, secondsOf, TIME_LEVELS, type TimeLevel } from '../../game/model/time';

/** A mover may travel at most this fraction of its route per frame and still be drawn individually. */
export const MOVER_MAX_FRACTION = 0.05;
/** Below this opacity the movers are gone and only the route remains. */
export const MOVER_HIDE_BELOW = 0.02;
/** Coarse time levels: routes plus averages, no movers. */
export const COARSE_LEVELS: readonly TimeLevel[] = ['shift', 'day', 'month', 'year'];
export const isCoarse = (l: TimeLevel) => COARSE_LEVELS.includes(l);

export type MoverView = {
  physical: boolean;
  deepZoom: boolean;
  time: TimeLevel;
  /** Seconds of simulated time per real second at the current time level and speed. */
  simSecondsPerSecond: number;
  /** The mover's speed along the route, in route-length units per simulated second. */
  speed: number;
  routeLength: number;
  frameSeconds: number;
};
/** Fraction of the route a mover covers in one frame. */
export const frameFraction = (v: MoverView) =>
  (v.speed * v.simSecondsPerSecond * v.frameSeconds) / Math.max(1e-9, v.routeLength);

/** Opacity 0..1 of individual movers: 1 below 60% of the limit, fading to 0 at the limit. */
export function moverOpacity(v: MoverView): number {
  if (!v.physical || !v.deepZoom || isCoarse(v.time)) return 0;
  const f = frameFraction(v) / MOVER_MAX_FRACTION;
  if (f <= 0.6) return 1;
  if (f >= 1) return 0;
  return (1 - f) / 0.4;
}
/** How much faster time runs at a level, relative to the second level. */
export const levelRate = (l: TimeLevel) => secondsOf(l) / secondsOf('s');
export { TIME_LEVELS };
/** Deterministic PRNG (mulberry32) for seeded samples of movers. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A string seed from ids. */
export const seedOf = (s: string) =>
  [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
/** Sampled offsets 0..1 of movers along a route, Poisson-like count from the expected number, deterministic per seed. */
export function sampleMovers(expected: number, seed: string, max = 64): number[] {
  const rnd = seeded(seedOf(seed));
  // Poisson count by Knuth's method
  let k = 0,
    p = Math.exp(-Math.max(0, expected)),
    s = p;
  const u = rnd();
  while (u > s && k < max) {
    k++;
    p *= expected / k;
    s += p;
  }
  return Array.from({ length: Math.min(k, max) }, () => rnd()).sort((a, b) => a - b);
}

/**
 * Where a transporter is at time t, computed on demand (decision 62): nothing per vehicle is stored.
 * pos(t) = route point at the distance travelled since departure, from the speed profile, plus seeded jitter.
 * Logic only: this is the engine's true position. In-game actors learn it only from tracking messages (latency, loss).
 */
export type Trip = {
  /** Departure time, seconds. */
  depart: number;
  /** Route length. */
  length: number;
  /** Constant cruise speed, route units per second. */
  speed: number;
  /** Seeded noise amplitude as a fraction of the route (0 = none). */
  jitter?: number;
  seed?: string;
  /** Loop back and forth instead of stopping at the end. */
  loop?: boolean;
};
/** Distance along the route at time t (0 before departure). */
export function distanceAt(trip: Trip, t: number): number {
  const dt = Math.max(0, t - trip.depart);
  let d = dt * trip.speed;
  if (trip.jitter) {
    const rnd = seeded(seedOf((trip.seed ?? '') + ':' + trip.depart));
    d *= 1 + (rnd() - 0.5) * 2 * trip.jitter;
  }
  if (trip.loop) {
    const cyc = d % (2 * trip.length);
    return cyc <= trip.length ? cyc : 2 * trip.length - cyc;
  }
  return Math.min(trip.length, d);
}
/** Position along a polyline route at time t, by arc length. */
export function posAt<P extends readonly number[]>(trip: Trip, route: P[], t: number): number[] {
  const d = distanceAt(trip, t);
  let acc = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      b = route[i];
    const seg = Math.hypot(...b.map((v, k) => v - a[k]));
    if (acc + seg >= d || i === route.length - 1) {
      const u = seg > 0 ? Math.min(1, (d - acc) / seg) : 0;
      return a.map((v, k) => v + (b[k] - v) * u);
    }
    acc += seg;
  }
  return [...route[0]];
}

/**
 * A route is a rate with aggregated units (decision 63): the in-transit stock on it is rate x transit time
 * (Little's law). Unit counts are conserved across nodes and routes; per-vehicle positions are a derived view.
 */
export const inTransit = (ratePerSecond: number, transitSeconds: number) =>
  littlesLaw({ throughput: ratePerSecond, leadTime: transitSeconds }).wip;
/** Units on a route at time t, from the trips that departed and have not arrived: departures in (t - transit, t]. */
export function inTransitFromTrips(departures: number[], transitSeconds: number, t: number) {
  return departures.filter((d) => d <= t && d + transitSeconds > t).length;
}
