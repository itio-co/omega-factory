/**
 * The Void: everything outside the System boundary is both source and sink. Imports and exports are the
 * flows that cross it; conservation is checked inside the System only. Play starts by trading everything with
 * the Void and progressively internalises production and consumption (an in-system producer or consumer simply
 * replaces the Void endpoint in a flow; item ids never change).
 */
import type { Cat } from './category';
import type { Model } from './load';

export type VoidLedger = {
  endpoint: string;
  imports: Map<string, number>;
  exports: Map<string, number>;
  /** Money per second: positive is spent (buy + disposal), negative is earned (sales). Free endpoints cost 0. */
  costPerS: number;
};
const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

/** Imports, exports and cash flow per Void endpoint, from the factory's flows. */
export function voidLedger(m: Pick<Model, 'void' | 'factory' | 'cargo' | 'kinds'>): VoidLedger[] {
  return m.void.map((v) => {
    const imports = new Map<string, number>(),
      exports = new Map<string, number>();
    let cost = 0;
    for (const f of m.factory.flows) {
      const r = f.rate ?? 0;
      if (f.from === v.id) {
        add(imports, f.cargo, r);
        if (!v.free) cost += r * (v.buy ?? 0);
      }
      if (f.to === v.id) {
        add(exports, f.cargo, r);
        const kind = m.cargo.find((c) => c.id === f.cargo)?.kind;
        const waste = kind === 'waste' || m.kinds.get(kind ?? '')?.parent === 'waste';
        if (!v.free) cost += waste ? r * (v.dispose ?? 0) : -r * (v.sell ?? 0);
      }
    }
    return { endpoint: v.id, imports, exports, costPerS: cost };
  });
}

/**
 * Balance inside the boundary: per item, what crosses in, what crosses out, and what is made/used inside.
 * Objects outside (Void endpoints, externals) are sources and sinks and are not balanced themselves.
 */
export function boundaryFlows(C: Cat, inside: (id: string) => boolean) {
  const imports = new Map<string, number>(),
    exports = new Map<string, number>();
  for (const m of C.mors) {
    if (m.layer !== 'flow' || !m.cargo) continue;
    const a = inside(m.from),
      b = inside(m.to);
    if (!a && b) add(imports, m.cargo, m.rate);
    if (a && !b) add(exports, m.cargo, m.rate);
  }
  return { imports, exports };
}
export const isVoid = (id: string) => id.startsWith('void:');
