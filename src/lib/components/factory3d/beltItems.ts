/**
 * Items on belts (owner, 2026-12-13, round 4): every built belt shows its items moving, at every time level. This
 * overrides decision 61 for conveyor items only; forklifts and other transport still follow it (movers.ts).
 *
 * The motion is a picture of the flow, not a per-item simulation: the belt moves at one constant visual speed, the
 * gap between items follows the belt's rate (items per second), so a busy belt is dense and a starved one nearly
 * empty, and a belt into a blocked station holds a touching queue in front of its input port.
 */
import { ITEM_SHAPES } from '../../game/model/schema';

/** Centre-to-centre gap of touching items, in world units (one grid cell is 1). */
export const ITEM_PITCH = 0.45;
/** Gap on the busiest belt of the line: a little air between items. */
export const BUSY_GAP = ITEM_PITCH * 1.4;
/** Belt speed at ×1, world units per real second. */
export const BELT_SPEED = 0.9;
/** The fastest the items may move on screen and still read as items (×4 and ×8 run at this). */
export const MAX_BELT_SPEED = 2.4;
/** Share of a backed-up belt's length that the queue fills, at most. */
export const QUEUE_SHARE = 0.4;

/**
 * Gap between items on a belt carrying `rate` items/s on a line whose busiest belt carries `maxRate`. Density follows
 * the square root of the rate share, the same law as the belt's width: the busiest belt gets BUSY_GAP, a belt at a
 * quarter of its rate twice that. Monotonic (a busier belt is always denser) and a slow belt still reads as flowing.
 * No rate, no items.
 */
export function itemGap(rate: number, maxRate: number): number {
  if (!(rate > 1e-9) || !(maxRate > 1e-9)) return Infinity;
  return BUSY_GAP * Math.sqrt(Math.max(1, maxRate / rate));
}

/** Visual belt speed at a simulation speed multiplier: faster with the speed, capped so items stay readable. */
export const beltSpeed = (mult: number) => Math.min(MAX_BELT_SPEED, BELT_SPEED * Math.max(0, mult));

/** Items a belt of this length can show at most (the instance budget): a full queue of touching items. */
export const itemBudget = (len: number) => Math.ceil(Math.max(0, len) / ITEM_PITCH) + 1;

/** Length of the touching queue in front of the input port on a backed-up belt (at least two items). */
export function queueLength(len: number, backed: boolean): number {
  if (!backed || len <= 0) return 0;
  const n = Math.max(2, Math.floor((len * QUEUE_SHARE) / ITEM_PITCH));
  return Math.min(len, n * ITEM_PITCH);
}

/**
 * Distances (from the belt's start) of the items on a belt, nearest the input port last. `travel` is how far the
 * belt has moved since it was built; the flowing items are spaced `gap` apart and slide with it, and a backed-up belt
 * ends in a still queue of touching items whose tail swallows the flowing items that reach it. Writes into `out`
 * (no allocation per frame) and returns how many it wrote.
 */
export function itemDistances(
  len: number,
  gap: number,
  travel: number,
  queue: number,
  out: Float32Array,
): number {
  let n = 0;
  if (!(len > 0) || !Number.isFinite(gap)) return 0;
  const flow = len - queue;
  const first = ((travel % gap) + gap) % gap;
  for (let d = first; d < flow && n < out.length; d += gap) out[n++] = d;
  // The queue: touching items from the input port back towards the start.
  for (let d = len - ITEM_PITCH / 2; d >= flow && n < out.length; d -= ITEM_PITCH) out[n++] = d;
  return n;
}

/** Item shapes, one instanced mesh each. A cargo picks one with `shape:` in the YAML, else by its phase. */
export { ITEM_SHAPES };
export type ItemShape = (typeof ITEM_SHAPES)[number];
export function shapeOf(cargo: { shape?: ItemShape; phase?: string } | undefined): ItemShape {
  if (cargo?.shape) return cargo.shape;
  return cargo?.phase === 'solid-bulk' ? 'chunk' : 'crate';
}
