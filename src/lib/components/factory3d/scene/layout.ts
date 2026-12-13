/**
 * Factory floor layout for the 3D board demo. The data comes from the YAML model (demo/data/factory.yaml);
 * this module exposes it as live bindings, so setFactoryLayout() switches the whole board to another model.
 * Units are grid cells (1 cell = 1 world unit). Grid lines sit on integers.
 */
import { DEFAULT_MODEL } from '../../../game/model/default';
import {
  crossingsIn,
  isGate,
  layoutIssues,
  sectionRect,
  type Belt,
  type Cable,
  type Kind,
  type Layout,
  type Machine,
  type Section,
  type Stock,
} from '../../../game/model/layoutRules';
export { isGate, sectionRect };
export type { Kind, Machine, Section, Stock, Belt, Cable };

export const CELL = 1;
export let INTERIOR: Layout['interior'];
export let GATE_SPAN: {
  inlet: { x: number; z0: number; z1: number };
  outlet: { x: number; z0: number; z1: number };
};
export let SECTIONS: Section[];
export let MACHINES: Machine[];
export let ROUTES: Belt[];
export let CABLES: Cable[];
export let CRATES: [string, number, number][];
export let STOCKS: Stock[];
export let FLOW: string[];
let current: Layout;
export function setFactoryLayout(l: Layout) {
  current = l;
  INTERIOR = l.interior;
  SECTIONS = l.sections;
  MACHINES = l.machines;
  ROUTES = l.routes;
  CABLES = l.cables;
  CRATES = l.crates;
  STOCKS = l.stocks;
  FLOW = l.flow;
  const g = (k: 'inlet' | 'outlet') => MACHINES.find((m) => m.gate === k);
  const span = (k: 'inlet' | 'outlet', x: number) => ({
    x,
    z0: (g(k)?.cell[1] ?? 0) - 1,
    z1: (g(k)?.cell[1] ?? 0) + 1,
  });
  GATE_SPAN = { inlet: span('inlet', INTERIOR.x0), outlet: span('outlet', INTERIOR.x1) };
}
setFactoryLayout(DEFAULT_MODEL.layout);

export const center = (m: Machine): [number, number] =>
  isGate(m) ? [m.cell[0], m.cell[1]] : [m.cell[0] + m.size[0] / 2, m.cell[1] + m.size[1] / 2];

/** Visible crate levels per slot for a stock quantity: fills slot by slot, level by level. */
export function stackLevels(qty: number, st: Stock): number[] {
  const per = st.cap / st.slots;
  const out: number[] = [];
  for (let i = 0; i < st.slots; i++) {
    const inSlot = Math.max(0, Math.min(per, qty - i * per));
    out.push(inSlot <= 0 ? 0 : Math.max(1, Math.ceil((inSlot / per) * st.levels - 1e-9)));
  }
  return out;
}

/**
 * Small deterministic stock simulation. Each storage fills from its incoming belt and drains to
 * its outgoing belt; machines stall when their input store is empty or their output store is full,
 * so the stacks rise and fall over time.
 */
export class StockSim {
  qty = new Map<string, number>();
  stalled = new Map<string, boolean>();
  constructor(public stocks: Stock[] = STOCKS) {
    for (const s of stocks) this.qty.set(s.id, s.id === 'raw' ? s.cap * 0.5 : s.cap * 0.35);
  }
  get(id: string) {
    return this.qty.get(id) ?? 0;
  }
  cap(id: string) {
    // A board without this storage (another pack) has no cap: nothing is added to a store that is not there.
    return this.stocks.find((s) => s.id === id)?.cap ?? 0;
  }
  step(dt: number) {
    const q = this.qty;
    const add = (id: string, v: number) => {
      if (!q.has(id)) return;
      q.set(id, Math.max(0, Math.min(this.cap(id), q.get(id)! + v)));
    };
    // Unload port delivers ore in batches, so raw storage fills while a batch arrives and drains between.
    const arriving = Math.sin(this.t * 0.18 + 1.2) > -0.1;
    if (arriving) add('raw', 4.2 * dt);
    // Smelter: 2 ore -> 1 ingot, into the WIP buffer.
    const smOk = q.get('raw')! > 0.01 && q.get('wip')! < this.cap('wip') - 0.01;
    this.stalled.set('sm', !smOk);
    if (smOk) {
      add('raw', -2.4 * dt);
      add('wip', 1.2 * dt);
    }
    // Press: ingot -> plate, needs ingots in the buffer.
    const prOk = q.get('wip')! > 0.01;
    this.stalled.set('pr', !prOk);
    if (prOk) add('wip', -1.1 * dt);
    // Assembler: plate -> frame, into finished storage; stalls when it is full.
    const asOk = prOk && q.get('fin')! < this.cap('fin') - 0.01;
    this.stalled.set('as', !asOk);
    if (asOk) add('fin', 0.5 * dt);
    // Load port ships frames out, in bursts so the finished store visibly drains.
    this.t += dt;
    const shipping = Math.sin(this.t * 0.25) > -0.2;
    this.shipping = shipping;
    if (shipping) add('fin', -0.9 * dt);
  }
  t = 0;
  shipping = true;
}

export const sectionById = (id: string | null) => SECTIONS.find((s) => s.id === id);
export const sectionAt = (x: number, z: number) =>
  SECTIONS.find((s) => {
    const r = sectionRect(s);
    return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
  });
/** Connection points: where a conveyor crosses from one plane to the next (centre of the corridor). */
export const crossings = (pts: [number, number][]) => crossingsIn(SECTIONS, pts);
/** Rule violations (errors only) of the current layout, as text. */
export const validateLayout = (): string[] =>
  layoutIssues(current)
    .filter((i) => i.level === 'error')
    .map((i) => i.msg);
