import { describe, expect, it } from 'vitest';
import {
  MOVER_MAX_FRACTION,
  distanceAt,
  frameFraction,
  moverOpacity,
  posAt,
  inTransit,
  inTransitFromTrips,
  sampleMovers,
  type MoverView,
} from './movers';

const base: MoverView = {
  physical: true,
  deepZoom: true,
  time: 's',
  simSecondsPerSecond: 1,
  speed: 0.2,
  routeLength: 1,
  frameSeconds: 1 / 60,
};

describe('movers vs routes', () => {
  it('shows movers only when slow, physical and zoomed in', () => {
    expect(MOVER_MAX_FRACTION).toBe(0.05);
    expect(moverOpacity(base)).toBe(1);
    expect(moverOpacity({ ...base, physical: false })).toBe(0);
    expect(moverOpacity({ ...base, deepZoom: false })).toBe(0);
  });
  it('coarse time levels show routes only', () => {
    for (const time of ['shift', 'day', 'month', 'year'] as const)
      expect(moverOpacity({ ...base, time })).toBe(0);
    expect(moverOpacity({ ...base, time: 'h' })).toBe(1);
  });
  it('fades out as the mover covers more than the allowed fraction per frame', () => {
    const at = (simSecondsPerSecond: number) => moverOpacity({ ...base, simSecondsPerSecond });
    expect(frameFraction({ ...base, simSecondsPerSecond: 15 })).toBeCloseTo(0.05);
    expect(at(9)).toBe(1); // 0.03 per frame
    expect(at(12)).toBeGreaterThan(0);
    expect(at(12)).toBeLessThan(1);
    expect(at(15)).toBe(0);
    expect(at(60)).toBe(0);
  });
  it('samples movers deterministically from the rate', () => {
    expect(sampleMovers(4, 'forklift:1')).toEqual(sampleMovers(4, 'forklift:1'));
    expect(sampleMovers(0, 'x')).toEqual([]);
  });
});

describe('position on demand', () => {
  const trip = { depart: 10, length: 100, speed: 5 };
  it('is at the start before departure and moves at the speed', () => {
    expect(distanceAt(trip, 0)).toBe(0);
    expect(distanceAt(trip, 14)).toBe(20);
    expect(
      posAt(
        trip,
        [
          [0, 0],
          [50, 0],
          [50, 50],
        ],
        14,
      ),
    ).toEqual([20, 0]);
    expect(
      posAt(
        trip,
        [
          [0, 0],
          [50, 0],
          [50, 50],
        ],
        24,
      ),
    ).toEqual([50, 20]);
    expect(
      posAt(
        trip,
        [
          [0, 0],
          [50, 0],
          [50, 50],
        ],
        1000,
      ),
    ).toEqual([50, 50]);
  });
  it('loops back and forth, and the same inputs give the same answer (no stored state)', () => {
    const loop = { ...trip, loop: true };
    expect(distanceAt(loop, 10 + 30)).toBe(50);
    expect(distanceAt(loop, 10 + 40)).toBe(0 + 0);
    const noisy = { ...trip, jitter: 0.1, seed: 'fk1' };
    expect(distanceAt(noisy, 20)).toBe(distanceAt(noisy, 20));
    expect(Math.abs(distanceAt(noisy, 20) - 50)).toBeLessThanOrEqual(5);
  });
  it('in-transit stock is rate x transit time and matches the trips under way', () => {
    expect(inTransit(2, 30)).toBe(60);
    // 2 trips per second for a long time; a 30 s transit leaves 60 trips under way
    const dep = Array.from({ length: 400 }, (_, i) => i * 0.5);
    expect(inTransitFromTrips(dep, 30, 150)).toBe(60);
  });
});
