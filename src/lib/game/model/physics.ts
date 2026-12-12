/**
 * Physical rules shared by the validator and (later) the simulation: dimensioned quantities, matter phases
 * and containers, packaging and capacity fit, measurement, energy supply, and the (M, E, I) process bundle.
 * Matter, Energy and Information travel together: every process carries all three channels, any may be empty.
 */

// ---------- dimensions ----------
export const DIMS = [
  'mass',
  'volume',
  'length',
  'area',
  'energy',
  'power',
  'time',
  'count',
  'money',
  'data',
] as const;
export type Dim = (typeof DIMS)[number];
/** unit -> [dimension, factor to SI base (kg, m3, m, m2, J, W, s, pcs, money unit)] */
export const UNITS: Record<string, [Dim, number]> = {
  g: ['mass', 0.001],
  kg: ['mass', 1],
  t: ['mass', 1000],
  L: ['volume', 0.001],
  m3: ['volume', 1],
  Nm3: ['volume', 1],
  mm: ['length', 0.001],
  m: ['length', 1],
  km: ['length', 1000],
  m2: ['area', 1],
  J: ['energy', 1],
  kJ: ['energy', 1e3],
  MJ: ['energy', 1e6],
  GJ: ['energy', 1e9],
  kWh: ['energy', 3.6e6],
  MWh: ['energy', 3.6e9],
  W: ['power', 1],
  kW: ['power', 1e3],
  MW: ['power', 1e6],
  s: ['time', 1],
  min: ['time', 60],
  h: ['time', 3600],
  d: ['time', 86400],
  day: ['time', 86400],
  shift: ['time', 28800],
  month: ['time', 2629746],
  year: ['time', 31556952],
  pcs: ['count', 1],
  unit: ['count', 1],
  USD: ['money', 1],
  THB: ['money', 1],
  B: ['data', 1],
  kB: ['data', 1e3],
  MB: ['data', 1e6],
  GB: ['data', 1e9],
  TB: ['data', 1e12],
  PB: ['data', 1e15],
};
export type Qty = { v: number; dim: Dim; per?: Dim };
export class DimError extends Error {}

/** "1.2 t/h" -> { v: 1200/3600, dim: 'mass', per: 'time' }. Throws DimError on an unknown unit. */
export function parseQty(s: string | number): Qty {
  if (typeof s === 'number') return { v: s, dim: 'count' };
  const m = /^\s*(-?[\d.]+(?:e-?\d+)?)\s*([A-Za-z0-9]+)?(?:\s*\/\s*([A-Za-z]+))?\s*$/.exec(s);
  if (!m) throw new DimError('cannot read quantity "' + s + '"');
  const v = parseFloat(m[1]);
  if (!m[2]) return { v, dim: 'count' };
  const u = UNITS[m[2]];
  if (!u) throw new DimError('unknown unit "' + m[2] + '"');
  if (!m[3]) return { v: v * u[1], dim: u[0] };
  const p = UNITS[m[3]];
  if (!p) throw new DimError('unknown unit "' + m[3] + '"');
  return { v: (v * u[1]) / p[1], dim: u[0], per: p[0] };
}
export const sameDim = (a: Qty, b: Qty) => a.dim === b.dim && a.per === b.per;
/** Add quantities; mixing dimensions is an error. */
export function addQty(qs: Qty[]): Qty {
  if (!qs.length) return { v: 0, dim: 'count' };
  for (const q of qs)
    if (!sameDim(q, qs[0])) throw new DimError('cannot add ' + show(q) + ' to ' + show(qs[0]));
  return { ...qs[0], v: qs.reduce((s, q) => s + q.v, 0) };
}
const show = (q: Qty) => q.dim + (q.per ? '/' + q.per : '');

/** What a material is made of, for conversions: density kg/m3, unit mass kg/pcs. */
export type Material = { density?: number; unitMass?: number; unitVolume?: number };
/** Convert between mass, volume and count. Mass<->volume needs density; count<->mass needs a unit mass. */
export function convert(q: Qty, to: Dim, mat: Material = {}): Qty {
  if (q.dim === to) return q;
  const SI = (kg: number): Qty => ({ ...q, v: kg, dim: 'mass' });
  let kg: number;
  if (q.dim === 'mass') kg = q.v;
  else if (q.dim === 'volume') {
    if (mat.density) kg = q.v * mat.density;
    else if (mat.unitMass && mat.unitVolume) kg = (q.v / mat.unitVolume) * mat.unitMass;
    else throw new DimError('volume to ' + to + ' needs a density');
  } else if (q.dim === 'count') {
    if (!mat.unitMass) throw new DimError('count to ' + to + ' needs a unit mass');
    kg = q.v * mat.unitMass;
  } else throw new DimError('cannot convert ' + q.dim + ' to ' + to);
  if (to === 'mass') return SI(kg);
  if (to === 'volume') {
    if (mat.density) return { ...q, v: kg / mat.density, dim: 'volume' };
    if (mat.unitMass && mat.unitVolume)
      return { ...q, v: (kg / mat.unitMass) * mat.unitVolume, dim: 'volume' };
    throw new DimError(q.dim + ' to volume needs a density');
  }
  if (to === 'count') {
    if (!mat.unitMass) throw new DimError(q.dim + ' to count needs a unit mass');
    return { ...q, v: kg / mat.unitMass, dim: 'count' };
  }
  throw new DimError('cannot convert ' + q.dim + ' to ' + to);
}

// ---------- matter phases and containers ----------
export const PHASES = ['solid-discrete', 'solid-bulk', 'liquid', 'gas'] as const;
export type Phase = (typeof PHASES)[number];
/** The counting dimension of each phase: pieces, tonnes, litres/m3, Nm3 at a stated basis. */
export const PHASE_DIM: Record<Phase, Dim> = {
  'solid-discrete': 'count',
  'solid-bulk': 'mass',
  liquid: 'volume',
  gas: 'volume',
};
export const CONTAINERS: Record<string, Phase[]> = {
  pallet: ['solid-discrete'],
  warehouse: ['solid-discrete'],
  container: ['solid-discrete'],
  belt: ['solid-discrete'],
  silo: ['solid-bulk'],
  'bulk-carrier': ['solid-bulk'],
  conveyor: ['solid-bulk'],
  tank: ['liquid'],
  pipe: ['liquid'],
  tanker: ['liquid'],
  pipeline: ['gas'],
  'pressure-vessel': ['gas'],
  'lng-carrier': ['gas'],
};
export const CONTAINER_IDS = Object.keys(CONTAINERS) as [string, ...string[]];
export const phaseFits = (phase: Phase, container: string) =>
  (CONTAINERS[container] ?? []).includes(phase);
/** Which transport modes can carry a phase. */
export const MODE_PHASES: Record<string, Phase[]> = {
  road: ['solid-discrete', 'solid-bulk', 'liquid', 'gas'],
  rail: ['solid-discrete', 'solid-bulk', 'liquid'],
  sea: ['solid-discrete', 'solid-bulk', 'liquid', 'gas'],
  air: ['solid-discrete'],
  pipeline: ['liquid', 'gas'],
};
/** The mode the world map derives from a phase: gas and liquid go by pipeline overland, by tanker/LNG ship at sea. */
export function modeFor(phase: Phase, overWater: boolean): string {
  if (phase === 'gas' || phase === 'liquid') return overWater ? 'sea' : 'pipeline';
  if (phase === 'solid-bulk') return overWater ? 'sea' : 'rail';
  return overWater ? 'sea' : 'road';
}
/** The carrier a mode uses for a phase, for labels ("LNG carrier", "bulk carrier"). */
export function carrierFor(mode: string, phase: Phase): string {
  if (mode === 'sea')
    return {
      'solid-discrete': 'container',
      'solid-bulk': 'bulk-carrier',
      liquid: 'tanker',
      gas: 'lng-carrier',
    }[phase];
  if (mode === 'pipeline') return phase === 'gas' ? 'pipeline' : 'pipe';
  if (mode === 'road' || mode === 'rail')
    return {
      'solid-discrete': 'container',
      'solid-bulk': 'conveyor',
      liquid: 'tanker',
      gas: 'pressure-vessel',
    }[phase];
  return 'container';
}

/** Phase changes link Matter to Energy; mass is conserved across them. */
export const PHASE_CHANGES: Record<string, { from: Phase[]; to: Phase; energy: 'in' | 'out' }> = {
  melt: { from: ['solid-discrete', 'solid-bulk'], to: 'liquid', energy: 'in' },
  freeze: { from: ['liquid'], to: 'solid-bulk', energy: 'out' },
  evaporate: { from: ['liquid'], to: 'gas', energy: 'in' },
  condense: { from: ['gas'], to: 'liquid', energy: 'out' },
  liquefy: { from: ['gas'], to: 'liquid', energy: 'in' },
  regasify: { from: ['liquid'], to: 'gas', energy: 'in' },
};

// ---------- size, packaging, capacity ----------
export type Spec = {
  dims?: [number, number, number];
  volume?: number;
  unitMass?: number;
  density?: number;
};
/** Per-unit volume of a discrete item (m3): declared, or L x W x H. */
export const unitVolume = (s: Spec) =>
  s.volume ?? (s.dims ? s.dims[0] * s.dims[1] * s.dims[2] : undefined);
export type Capacity = { mass?: number; volume?: number };
/** How many units fit: the limit that binds first wins (a light bulky item cubes out before it weighs out). */
export function fit(
  item: Spec,
  cap: Capacity,
): { units: number; byMass: number; byVolume: number; binds: 'mass' | 'volume' | 'none' } {
  const uv = unitVolume(item);
  const um = item.unitMass;
  // bulk: count kilograms as the unit
  const perMass = um ?? 1;
  const perVol = uv ?? (item.density ? 1 / item.density : undefined);
  const byMass = cap.mass !== undefined ? cap.mass / perMass : Infinity;
  const byVolume = cap.volume !== undefined && perVol ? cap.volume / perVol : Infinity;
  const units = Math.floor(Math.min(byMass, byVolume) + 1e-9);
  const binds =
    byMass === Infinity && byVolume === Infinity ? 'none' : byVolume < byMass ? 'volume' : 'mass';
  return { units, byMass, byVolume, binds };
}
export type PackLevel = { level: string; per: number };
/** Units of the base item in one of the given level (unit > case > pallet > container). */
export function unitsIn(levels: PackLevel[], level: string): number {
  let n = 1;
  for (const l of levels) {
    n *= l.per;
    if (l.level === level) return n;
  }
  if (level === 'unit') return 1;
  throw new DimError('no packaging level ' + level);
}
/** Pack/unpack: changes only the counting unit; mass is conserved. */
export function repack(
  levels: PackLevel[],
  n: number,
  from: string,
  to: string,
  unitMass?: number,
) {
  const base = n * unitsIn(levels, from);
  const out = base / unitsIn(levels, to);
  return {
    n: out,
    whole: Number.isInteger(Math.round(out * 1e9) / 1e9),
    massIn: unitMass ? base * unitMass : undefined,
    massOut: unitMass ? out * unitsIn(levels, to) * unitMass : undefined,
  };
}
export function lotIssues(qty: number, lot?: number, moq?: number): string[] {
  const out: string[] = [];
  if (moq && qty < moq) out.push('quantity ' + qty + ' is below the minimum order ' + moq);
  if (lot && Math.abs(qty / lot - Math.round(qty / lot)) > 1e-9)
    out.push('quantity ' + qty + ' is not a whole number of lots of ' + lot);
  return out;
}

// ---------- measurement ----------
/** A meter observes a flow (Matter/Energy -> Information) without changing it. */
export const METERS: Record<string, Dim> = {
  scale: 'mass',
  weighbridge: 'mass',
  'flow-meter': 'volume',
  'tank-gauge': 'volume',
  'power-meter': 'energy',
};
export const METER_IDS = Object.keys(METERS) as [string, ...string[]];
export type Meter = { kind: string; accuracy: number; calibrateDays?: number };
/** Measured vs actual: the meter reads within its accuracy; rnd in [-1, 1] picks where. Discrepancy is kept for loss models. */
export function reading(actual: number, m: Meter, rnd = 0) {
  const measured = actual * (1 + m.accuracy * Math.max(-1, Math.min(1, rnd)));
  return { actual, measured, discrepancy: measured - actual };
}
/** Custody transfer: the measured quantity, not the actual, drives the money flow. */
export const settle = (measured: number, price: number) => measured * price;
/** Can this meter read this flow? A scale reads mass, a flow meter volume, a power meter energy. */
export function meterFits(kind: string, flowDim: Dim, mat: Material = {}): boolean {
  const d = METERS[kind];
  if (!d) return false;
  if (d === flowDim) return true;
  if (d === 'energy') return flowDim === 'power' || flowDim === 'energy';
  try {
    convert({ v: 1, dim: flowDim }, d, mat);
    return true;
  } catch {
    return false;
  }
}

// ---------- energy ----------
export const ENERGY_FORMS = ['electric', 'thermal', 'mechanical', 'chemical'] as const;
export const ENERGY_SOURCES = ['power-plant', 'solar', 'wind', 'boiler'] as const;
export const ENERGY_STORES = ['battery', 'thermal-storage'] as const;
export const ENERGY_LINKS = ['grid', 'line'] as const;
/** Supply after losses along a path (each loss a fraction), against a declared demand. Deficit throttles the process. */
export function supply(sourceW: number, losses: number[], demandW: number) {
  const delivered = losses.reduce((p, l) => p * (1 - l), sourceW);
  const throttle = demandW > 0 ? Math.min(1, delivered / demandW) : 1;
  return {
    delivered,
    deficit: Math.max(0, demandW - delivered),
    throttle,
    stopped: throttle < 0.25,
  };
}

// ---------- the nested (M, E, I) bundle ----------
// The channels are nested, not independent: I subset E subset M. Matter always carries energy (embodied, thermal,
// calorific) and information (type, spec, lot, measurements); energy always carries information (form, metered
// amount, origin); information can travel alone (orders, blueprints, money). Valid bundles: I, E+I, M+E+I.
// The I channel is in-game Information (labels, documents, readings) that travels with the flow and can be wrong
// or lost; it is never the engine's ground truth (see knowledge.ts, decision 54).
export type Item = { cargo: string; q: number; ledger?: boolean; waste?: boolean; lhv?: number };
/** Every process carries all three channels at once; any channel may be empty. Units: kg, J (or W), any. */
export type Bundle = { M: Item[]; E: Item[]; I: Item[] };
export type Process = {
  in: Bundle;
  out: Bundle;
  efficiency?: number;
  loss?: number;
  copies?: boolean;
};
export const emptyBundle = (): Bundle => ({ M: [], E: [], I: [] });
const sum = (xs: Item[]) => xs.reduce((s, x) => s + x.q, 0);
const near = (a: number, b: number, tol = 0.01) =>
  Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
/**
 * Channel rules: M conserves mass (outputs include waste and by-products), never copied; E out <= (E in + fuel
 * chemical energy) x efficiency x (1 - loss); I may be copied except ledger items (money), which conserve.
 */
export function processIssues(p: Process): string[] {
  const out: string[] = [];
  const mi = sum(p.in.M),
    mo = sum(p.out.M);
  if ((p.in.M.length || p.out.M.length) && !near(mi, mo))
    out.push('matter: mass in ' + mi + ' != out ' + mo + ' (add waste or by-products)');
  const fuel = p.in.M.reduce((s, x) => s + x.q * (x.lhv ?? 0), 0);
  const ei = sum(p.in.E) + fuel,
    eo = sum(p.out.E);
  const cap = ei * (p.efficiency ?? 1) * (1 - (p.loss ?? 0));
  if (p.out.E.length && eo > cap * 1.01)
    out.push('energy: out ' + eo + ' exceeds available ' + +cap.toFixed(3));
  const li = sum(p.in.I.filter((x) => x.ledger)),
    lo = sum(p.out.I.filter((x) => x.ledger));
  if ((li || lo) && !near(li, lo)) out.push('money: ledger in ' + li + ' != out ' + lo);
  return out;
}
/** Combustion: fuel (Matter with chemical energy) -> heat (Energy) + CO2 and ash (Matter waste). */
export function combust(
  fuelKg: number,
  lhvJperKg: number,
  efficiency: number,
  co2PerKg = 2.86,
  ashPerKg = 0.1,
): Process {
  const o2 = fuelKg * (co2PerKg + ashPerKg) - fuelKg; // oxygen drawn from air balances the mass
  return {
    in: {
      M: [
        { cargo: 'fuel', q: fuelKg, lhv: lhvJperKg },
        { cargo: 'air-o2', q: o2 },
      ],
      E: [],
      I: [],
    },
    out: {
      M: [
        { cargo: 'co2', q: fuelKg * co2PerKg, waste: true },
        { cargo: 'ash', q: fuelKg * ashPerKg, waste: true },
      ],
      E: [{ cargo: 'heat', q: fuelKg * lhvJperKg * efficiency }],
      I: [],
    },
    efficiency,
  };
}

export type BundleClass = 'empty' | 'I' | 'EI' | 'MEI';
/** Which layer of the filtration a bundle is in, or an error when a channel is missing its carrier. */
export function bundleClass(b: Bundle): BundleClass | { error: string } {
  const m = b.M.length > 0,
    e = b.E.length > 0,
    i = b.I.length > 0;
  if (m && (!e || !i))
    return {
      error:
        'matter needs energy and information with it' +
        (!e ? ' (no E)' : '') +
        (!i ? ' (no I)' : ''),
    };
  if (e && !i) return { error: 'energy needs information with it (no I)' };
  return m ? 'MEI' : e ? 'EI' : i ? 'I' : 'empty';
}
export type CargoInfo = { id: string; phase?: string; lhv?: number; form?: string; spec?: Spec };
/**
 * Fill the channels a flow must carry, where it sensibly can: matter gets its embodied/calorific energy (mass x LHV,
 * 0 when inert) and its spec as information; energy gets its form and metered amount as information.
 */
export function deriveBundle(b: Bundle, info: (cargo: string) => CargoInfo | undefined): Bundle {
  const out: Bundle = { M: [...b.M], E: [...b.E], I: [...b.I] };
  for (const x of b.M) {
    const c = info(x.cargo);
    if (!b.E.length) out.E.push({ cargo: 'embodied:' + x.cargo, q: x.q * (c?.lhv ?? 0) });
    if (!b.I.length)
      out.I.push({ cargo: 'spec:' + x.cargo + (c?.phase ? ':' + c.phase : ''), q: x.q });
  }
  if (!b.M.length)
    for (const x of b.E)
      if (!b.I.length)
        out.I.push({
          cargo: 'meter:' + x.cargo + (info(x.cargo)?.form ? ':' + info(x.cargo)!.form : ''),
          q: x.q,
        });
  return out;
}
/** Forgetful functor M -> E: drop the matter, keep what it carries (energy + information). */
export const forgetM = (b: Bundle): Bundle => ({ M: [], E: b.E, I: b.I });
/** Forgetful functor E -> I: the information a flow delivers to whoever it reaches (in-world accounting and
 * planning see only flows that reached them; the engine never reads the world through this view). */
export const forgetE = (b: Bundle): Bundle => ({ M: [], E: [], I: b.I });
export const infoView = (b: Bundle) => forgetE(forgetM(b));

// ---------- information needs a carrier (Landauer) ----------
/** Every information flow rides on a medium. */
export const CARRIERS = ['paper', 'radio', 'optical', 'electric', 'media'] as const;
export const INFRA_KINDS = ['data-center', 'fiber', 'subsea-cable', 'cell-tower'] as const;
/** Below the threshold (bytes/s) the carrier cost is abstracted to ~0 (an email); above it, it needs infrastructure. */
export const DEFAULT_INFO_THRESHOLD = 1e6;
/** Energy to move or store data, J per byte (order of magnitude for networks + data centres). */
export const J_PER_BYTE = 6e-5;
export function carrierLoad(bytesPerS: number, threshold = DEFAULT_INFO_THRESHOLD) {
  const heavy = bytesPerS > threshold;
  return { heavy, powerW: heavy ? bytesPerS * J_PER_BYTE : 0 };
}
export type Infra = { id: string; type: string; bandwidth?: number; storage?: number };
/** Heavy information flows must pass infrastructure with enough bandwidth; returns overloads and misses. */
export function infraIssues(
  flows: { id: string; bytesPerS: number; via: string[] }[],
  infra: Infra[],
  threshold = DEFAULT_INFO_THRESHOLD,
): string[] {
  const out: string[] = [];
  const load = new Map<string, number>();
  for (const f of flows) {
    if (!carrierLoad(f.bytesPerS, threshold).heavy) continue;
    if (!f.via.length)
      out.push(
        f.id +
          ': ' +
          f.bytesPerS / 1e6 +
          ' MB/s is above the threshold and needs a route through data infrastructure',
      );
    for (const v of f.via) {
      const n = infra.find((x) => x.id === v);
      if (!n) out.push(f.id + ': unknown infrastructure ' + v);
      else load.set(v, (load.get(v) ?? 0) + f.bytesPerS);
    }
  }
  for (const [id, l] of load) {
    const n = infra.find((x) => x.id === id)!;
    if (n.bandwidth !== undefined && l > n.bandwidth)
      out.push(id + ': carries ' + l / 1e6 + ' MB/s, over its ' + n.bandwidth / 1e6 + ' MB/s');
  }
  return out;
}
