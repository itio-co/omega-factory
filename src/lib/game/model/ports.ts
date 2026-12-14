/**
 * Ports and belt routes, pure and generic (no content): every machine gets the docks of its model kind (YAML
 * `models:`), every belt runs from an output port through its anchors to an input port. Belts that name no port
 * (old saves, YAML flows written before ports) are mapped to the free compatible port nearest their old ends.
 */
import { portOf, portPoint, type Belt, type Layout, type Machine, type Port } from './layoutRules';
import { routePorts, type Cell } from './placement';
import type { MachineModelT } from './schema';

/** Whether a cargo is a flow kind (its own kind or one of the kind's ancestors). */
export const isAOf =
  (m: {
    cargo: { id: string; kind: string }[];
    kinds: Map<string, { parent: string | null }>;
  }): IsA =>
  (item, kind) => {
    let k: string | null | undefined = m.cargo.find((c) => c.id === item)?.kind;
    while (k) {
      if (k === kind) return true;
      k = m.kinds.get(k)?.parent;
    }
    return false;
  };
/** Whether a port takes an item: no kind, the item itself, or a flow kind the item is (or descends from). */
export type IsA = (item: string, kind: string) => boolean;
export const compatible = (p: Port, res: string, isA: IsA) =>
  !p.kind || p.kind === res || isA(res, p.kind);

/** How many belts already use a port (skip: the key of a belt being redrawn). */
export function portUse(routes: Belt[], m: string, port: string, skip?: Belt) {
  return routes.filter(
    (r) =>
      r !== skip && ((r.from === m && r.fromPort === port) || (r.to === m && r.toPort === port)),
  ).length;
}

const d2 = (a: Cell, b: Cell) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

/**
 * The free port of m for a belt of res in direction dir nearest a point (null near: the first free one).
 * force: when none is free, the nearest compatible one anyway (a migration never drops a belt).
 */
export function pickPort(
  routes: Belt[],
  m: Machine,
  dir: 'in' | 'out',
  res: string,
  near: Cell | null,
  isA: IsA,
  force = false,
): Port | null {
  const fit = (m.ports ?? []).filter((p) => p.dir === dir && compatible(p, res, isA));
  const by = (ps: Port[]) =>
    ps.sort((a, b) => (near ? d2(portPoint(m, a), near) - d2(portPoint(m, b), near) : 0))[0] ??
    null;
  return by(fit.filter((p) => portUse(routes, m.id, p.id) < p.belts)) ?? (force ? by(fit) : null);
}

/**
 * A belt with its ports filled in (kept when it names them, else the nearest free compatible ones to its old
 * ends) and its route through them. A belt whose route fails keeps its old points.
 */
export function attach(L: Layout, routes: Belt[], b: Belt, isA: IsA): Belt {
  const A = L.machines.find((m) => m.id === b.from),
    B = L.machines.find((m) => m.id === b.to);
  if (!A?.ports || !B?.ports) return b;
  const fromPort =
    portOf(A, b.fromPort)?.id ??
    pickPort(routes, A, 'out', b.res, b.pts[0] ?? B.cell, isA, true)?.id;
  const toPort =
    portOf(B, b.toPort)?.id ??
    pickPort(routes, B, 'in', b.res, b.pts[b.pts.length - 1] ?? at(A, fromPort), isA, true)?.id;
  if (!fromPort || !toPort) return b;
  const nb: Belt = { ...b, fromPort, toPort, anchors: b.anchors ?? [] };
  const pts = routePorts(L, nb);
  return pts ? { ...nb, pts } : nb;
}

const at = (m: Machine, id: string | undefined): Cell | null => {
  const p = portOf(m, id);
  return p ? portPoint(m, p) : null;
};
/** The layout with every machine's ports (from its model kind) and every belt attached to ports. */
export function withPorts(L: Layout, models: MachineModelT[], isA: IsA): Layout {
  if (!models.length) return L;
  const byKind = new Map(models.map((m) => [m.id as string, m.ports]));
  const L1: Layout = {
    ...L,
    machines: L.machines.map((m) => ({
      ...m,
      ports: (byKind.get(m.kind) ?? []).map((p) => ({ ...p })),
    })),
  };
  const routes: Belt[] = [];
  for (const r of L1.routes) routes.push(attach({ ...L1, routes }, routes, r, isA));
  return { ...L1, routes };
}
