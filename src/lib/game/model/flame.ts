/**
 * Flame Profiling (decision 65): bars are the nested System hierarchy (world, place, building, line, station, task);
 * a bar's width is its share of a metric. The metric definitions (names, units, default) are YAML content; only the
 * generic aggregation lives here. Respects the Scope: anything outside collapses into one Outer bar, so totals stay.
 */
import { parseQty } from './physics';
import type { Model } from './load';
import { inScope, type Scope } from './scope';
import { stationLoad, steadyState } from './line';

export const FLAME_LEVELS = ['world', 'place', 'building', 'line', 'station', 'task'] as const;
export type FlameLevel = (typeof FLAME_LEVELS)[number] | 'outer';
export type MetricSource = 'time' | 'energy' | 'cost' | 'wip' | 'utilization';
export type FlameNode = {
  id: string;
  name: string;
  level: FlameLevel;
  value: number;
  children: FlameNode[];
};

const secondsOf = (v: string | number | undefined) => {
  if (v === undefined) return 0;
  if (typeof v === 'number') return v;
  try {
    const q = parseQty(v);
    return q.dim === 'time' ? q.v : 0;
  } catch {
    return 0;
  }
};
const perSecond = (rate: string | undefined) => {
  const x = /^([0-9.]+)\s*\/\s*s$/.exec(rate ?? '');
  return x ? parseFloat(x[1]) : 0;
};
const watts = (d: string | number | undefined) => {
  if (d === undefined) return 0;
  try {
    return parseQty(String(d)).v;
  } catch {
    return 0;
  }
};

/** Value of one station (and of each of its tasks) for a metric source. */
function station(c: Model['factory']['components'][number], source: MetricSource, load = 0) {
  const raw = (c.tasks ?? []).map((t) => ({ id: t.id, time: secondsOf(t.time) }));
  const sumT = raw.reduce((s, t) => s + t.time, 0);
  // A leadTime on a station that has tasks rescales them (the what-if override): the station takes that long.
  const lt = secondsOf(c.leadTime);
  const k = raw.length && lt > 0 && sumT > 0 ? lt / sumT : 1;
  const tasks = raw.map((t) => ({ ...t, time: t.time * k }));
  // A station with no tasks and no lead time takes one cycle (its cycleTime) per craft.
  const time = raw.length ? (lt > 0 ? lt : sumT) : lt > 0 ? lt : secondsOf(c.cycleTime);
  const total =
    source === 'time'
      ? time
      : source === 'energy'
        ? (watts(c.demand) * time) / 1e6
        : source === 'cost'
          ? (c.cost ?? 0)
          : source === 'utilization'
            ? load * 100
            : perSecond(c.rate) * time;
  const share = (t: number) => (time > 0 ? (total * t) / time : 0);
  return {
    total,
    tasks: tasks.map((t) => ({
      id: t.id,
      value: source === 'cost' || time > 0 ? share(t.time) : 0,
    })),
  };
}
const sum = (n: FlameNode[]) => n.reduce((s, c) => s + c.value, 0);
const node = (
  id: string,
  name: string,
  level: FlameLevel,
  children: FlameNode[],
  value?: number,
): FlameNode => ({
  id,
  name,
  level,
  children,
  value: value ?? sum(children),
});
const merge = (id: string, name: string, list: FlameNode[]) =>
  node(id, name, 'outer', [], sum(list));

/** The System hierarchy as a flame tree for a metric source, with everything outside the scope collapsed. */
export function buildFlame(
  m: Model,
  source: MetricSource,
  scope: Scope = {},
  title = 'World',
): FlameNode {
  const f = m.factory;
  // Utilization: how loaded a station is against what its consumers would take (over 100% = it cannot keep up).
  const loads = new Map<string, number>();
  if (source === 'utilization') {
    const line = steadyState(m);
    for (const s of line.stations) loads.set(s.id, stationLoad(line, m, s.id));
  }
  const places: FlameNode[] = [];
  const outerPlaces: FlameNode[] = [];
  for (const s of m.world.sites) {
    const so = m.C.objects.get(s.id);
    const isIn = so ? inScope(m, scope, so) : true;
    let children: FlameNode[] = [];
    if (s.id === f.site) {
      const lines = new Map<string, FlameNode[]>();
      const outer: FlameNode[] = [];
      for (const c of f.components) {
        const st = station(c, source, loads.get(c.id) ?? 0);
        const co = m.C.objects.get(f.site + '/' + c.id);
        const tasks = (c.tasks ?? []).map((t, i) =>
          node('task:' + c.id + '/' + t.id, t.id, 'task', [], st.tasks[i]?.value ?? 0),
        );
        const sn = node(
          'stn:' + c.id,
          c.name,
          'station',
          tasks,
          tasks.length ? undefined : st.total,
        );
        if (sn.value <= 0) continue;
        if (co && isIn && !inScope(m, scope, co)) outer.push(sn);
        else {
          const key = c.section ?? '';
          lines.set(key, [...(lines.get(key) ?? []), sn]);
        }
      }
      const lineNodes = [...lines.entries()].map(([k, list]) =>
        node('line:' + k, f.sections.find((x) => x.id === k)?.name ?? 'Floor', 'line', list),
      );
      if (outer.length) lineNodes.push(merge('outer:' + f.site, 'Outer', outer));
      children = lineNodes.length ? [node('bld:' + f.id, f.name, 'building', lineNodes)] : [];
    }
    const pn = node('place:' + s.id, s.name, 'place', children);
    if (pn.value <= 0) continue;
    (isIn ? places : outerPlaces).push(pn);
  }
  if (outerPlaces.length) places.push(merge('outer', 'Outer', outerPlaces));
  return node('world', title, 'world', places);
}
export const findFlame = (n: FlameNode, id: string): FlameNode | null =>
  n.id === id ? n : (n.children.map((c) => findFlame(c, id)).find(Boolean) ?? null);

export type FlameRect = {
  id: string;
  name: string;
  level: FlameLevel;
  depth: number;
  x0: number;
  x1: number;
  value: number;
  shareOfParent: number;
};
/**
 * Aggregated flame graph: children side by side, width = value. Flame chart (time metric): the parallel levels (world,
 * place, building) start together and the sequential ones (line, station, task) follow each other, so x is time.
 * x is 0..1 of the zoomed bar.
 */
export function layoutFlame(root: FlameNode, mode: 'graph' | 'chart' = 'graph'): FlameRect[] {
  const out: FlameRect[] = [];
  const parallel = (l: FlameLevel) => l === 'world' || l === 'place' || l === 'building';
  const span = (n: FlameNode): number =>
    mode === 'chart' && n.children.length
      ? parallel(n.level)
        ? Math.max(...n.children.map(span))
        : n.children.reduce((s, c) => s + span(c), 0)
      : n.value;
  const total = Math.max(1e-9, span(root));
  const walk = (n: FlameNode, depth: number, x0: number, parentSpan: number) => {
    const w = span(n) / total;
    out.push({
      id: n.id,
      name: n.name,
      level: n.level,
      depth,
      x0,
      x1: x0 + w,
      value: n.value,
      shareOfParent: parentSpan > 0 ? span(n) / parentSpan : 1,
    });
    let x = x0;
    for (const c of n.children) {
      walk(c, depth + 1, mode === 'chart' && parallel(n.level) ? x0 : x, span(n));
      if (!(mode === 'chart' && parallel(n.level))) x += span(c) / total;
    }
  };
  walk(root, 0, 0, span(root));
  return out;
}
