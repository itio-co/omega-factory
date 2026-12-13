/**
 * YAML loader and validator. Parses one or more documents (the yaml package), checks them with the zod
 * schema, merges them section by section (later documents replace earlier sections), then runs the model
 * rules. Every issue carries the file, line and column of the YAML node it is about.
 */
import { littlesLaw } from './time';
import { bomCycles } from './bom';
import { frontendFor, type FrontendResult } from './frontend';
import type { z } from 'zod';
import type { InfoSystem } from './schema';
type InfoSystemT = z.infer<typeof InfoSystem>;
import {
  DEFAULT_INFO_THRESHOLD,
  infraIssues,
  MODE_PHASES,
  PHASE_CHANGES,
  PHASE_DIM,
  fit,
  lotIssues,
  meterFits,
  modeFor,
  parseQty,
  phaseFits,
  supply,
  unitVolume,
  type Capacity,
  type Dim,
  type Phase,
} from './physics';
import {
  Doc,
  ROOT_KINDS,
  type DocT,
  type FactoryT,
  type FlowKindIn,
  type RootKind,
  type SystemT,
  type WorldT,
  type CargoT,
  type MachineModelT,
} from './schema';
import { layoutIssues, layoutOf, type Layout } from './layoutRules';
import { isAOf, withPorts } from './ports';
import { withCount } from './names';
import { systemIssues, type Cat, type KindInfo, type Mor, type Obj } from './category';

export type Issue = {
  msg: string;
  level: 'error' | 'warning';
  file?: string;
  line?: number;
  col?: number;
  path?: (string | number)[];
};
export type Model = {
  kinds: Map<string, KindInfo>;
  kindTree: FlowKindIn[];
  /** Ports per machine model kind. */
  models: MachineModelT[];
  cargo: CargoT[];
  externals: { id: string; name: string; kinds: string[] }[];
  systems: SystemT[];
  factory: FactoryT;
  world: WorldT;
  infoSystems: InfoSystemT[];
  void: NonNullable<DocT['void']>;
  bom: NonNullable<DocT['bom']>;
  scenarios: NonNullable<DocT['scenarios']>;
  metrics: NonNullable<DocT['metrics']>;
  layout: Layout;
  C: Cat;
};
export type Source = { name: string; text: string };
const SECTIONS = [
  'flowKinds',
  'models',
  'cargo',
  'externals',
  'systems',
  'factory',
  'world',
  'infoSystems',
  'void',
  'bom',
  'scenarios',
  'metrics',
] as const;
type Sec = (typeof SECTIONS)[number];

type Parsed = { name: string; fe: FrontendResult; data?: DocT };
const locate = (p: Parsed | undefined, path: (string | number)[]) => (p ? p.fe.locate(path) : {});

export function flattenKinds(tree: FlowKindIn[]): Map<string, KindInfo> {
  const out = new Map<string, KindInfo>();
  const walk = (k: FlowKindIn, parent: KindInfo | null, root: RootKind) => {
    const info: KindInfo = {
      id: k.id,
      parent: parent?.id ?? null,
      root,
      unit: k.unit ?? parent?.unit ?? '',
      conservation: k.conservation ?? parent?.conservation ?? 'mass',
      name: k.name ?? k.id,
    };
    out.set(k.id, info);
    for (const c of k.children ?? []) walk(c, info, root);
  };
  for (const r of tree) walk(r, null, r.id as RootKind);
  return out;
}

const sitePath = (s: WorldT['sites'][number]) => [
  'world',
  'cont:' + s.place.continent,
  'country:' + s.place.cc,
  'region:' + s.place.cc + ':' + s.place.region,
  'city:' + s.place.city,
  'site:' + s.id,
];

/** The category of the model: objects and typed flows (see category.ts). */
export function buildCategory(m: Omit<Model, 'C' | 'layout'>): Cat {
  const objects = new Map<string, Obj>();
  const kindOf = (cargo: string) => m.cargo.find((c) => c.id === cargo)?.kind ?? cargo;
  const rootOf = (cargo: string) => m.kinds.get(kindOf(cargo))?.root ?? 'matter';
  const stageOfKind = (k: string): Obj['stage'] => {
    const info = m.kinds.get(k);
    if (!info) return undefined;
    if (info.root === 'energy') return 'energy';
    if (info.root === 'information') return 'info';
    return k === 'raw' ? 'raw' : k === 'finished' ? 'finished' : 'wip';
  };
  for (const s of m.world.sites)
    objects.set(s.id, {
      id: s.id,
      kind: 'site',
      name: s.name,
      path: sitePath(s),
      tags: s.tags,
      type: s.type,
      stage: s.type === 'supplier' ? 'raw' : s.type === 'market' ? 'finished' : 'wip',
    });
  const f = m.factory;
  const site = m.world.sites.find((s) => s.id === f.site);
  const base = site ? sitePath(site) : ['world', 'site:' + f.site];
  for (const c of f.components)
    objects.set(f.site + '/' + c.id, {
      id: f.site + '/' + c.id,
      kind: 'component',
      name: c.name,
      path: [...base, 'fac:' + f.site, ...(c.section ? ['sec:' + c.section] : []), 'cmp:' + c.id],
      tags: c.tags,
      type: c.type,
      stage: c.type === 'utility' ? 'energy' : stageOfKind(kindOf(c.output ?? c.input ?? '')),
    });
  for (const h of m.world.hubs)
    objects.set('hub:' + h.id, {
      id: 'hub:' + h.id,
      kind: 'hub',
      name: h.name,
      path: ['world', 'hub:' + h.id],
      type: h.type,
      stage: 'transport',
      mode:
        h.type === 'port'
          ? 'sea'
          : h.type === 'airport'
            ? 'air'
            : h.type === 'rail'
              ? 'rail'
              : 'road',
    });
  for (const v of m.void)
    objects.set('void:' + v.id, {
      id: 'void:' + v.id,
      kind: 'external',
      type: 'void',
      name: v.name ?? 'Void',
      path: ['void:' + v.id],
    });
  for (const e of m.externals)
    objects.set('ext:' + e.id, {
      id: 'ext:' + e.id,
      kind: 'external',
      name: e.name,
      path: ['ext:' + e.id],
      stage: 'energy',
    });

  const mors: Mor[] = [];
  const gate = (g: 'inlet' | 'outlet') => f.components.find((c) => c.gate === g)?.id;
  m.world.flows.forEach((w, i) => {
    const root = rootOf(w.cargo);
    let from = w.from,
      to = w.to;
    if (root === 'matter' && from === f.site && gate('outlet'))
      from = f.site + '/' + gate('outlet');
    if (root === 'matter' && to === f.site && gate('inlet')) to = f.site + '/' + gate('inlet');
    mors.push({
      id: 'w' + i,
      from,
      to,
      kind: kindOf(w.cargo),
      root,
      cargo: w.cargo,
      rate: w.rate,
      layer: 'flow',
      ...(w.origin ? { origin: w.origin } : {}),
      ...(w.destination ? { destination: w.destination } : {}),
    });
  });
  const comp = (id: string) =>
    f.components.some((c) => c.id === id)
      ? f.site + '/' + id
      : m.externals.some((e) => e.id === id)
        ? 'ext:' + id
        : m.void.some((v) => v.id === id)
          ? 'void:' + id
          : id;
  f.flows.forEach((b, i) =>
    mors.push({
      id: 'b' + i,
      from: comp(b.from),
      to: comp(b.to),
      kind: kindOf(b.cargo),
      root: rootOf(b.cargo),
      cargo: b.cargo,
      rate: b.rate ?? 0,
      layer: 'flow',
      ...(b.origin ? { origin: b.origin } : {}),
      ...(b.destination ? { destination: b.destination } : {}),
    }),
  );
  const node = (id: string) => (objects.has(id) ? id : 'hub:' + id);
  for (const r of m.world.routes) {
    const [a, b] = r.id.split('-');
    const flow = m.world.flows.find(
      (w) => w.from === a && w.to === b && rootOf(w.cargo) === 'matter',
    );
    let cur = r.from;
    r.legs.forEach((l, i) => {
      mors.push({
        id: 't:' + r.id + ':' + i,
        from: node(cur),
        to: node(l.to),
        kind: flow ? kindOf(flow.cargo) : 'raw',
        root: 'matter',
        cargo: flow?.cargo ?? '',
        rate: flow?.rate ?? 0,
        layer: 'transport',
        mode: l.mode,
        route: r.id,
      });
      cur = l.to;
    });
  }
  return { objects, mors };
}

function rules(m: Omit<Model, 'C' | 'layout'>, layout: Layout, C: Cat): Issue[] {
  const out: Issue[] = [];
  const e = (msg: string, path: (string | number)[], level: 'error' | 'warning' = 'error') =>
    out.push({ msg, path, level });
  // Flow kinds: the three locked roots, unique ids.
  const roots = m.kindTree.map((k) => k.id);
  for (const r of roots)
    if (!(ROOT_KINDS as readonly string[]).includes(r))
      e(
        'root flow kind ' +
          r +
          ' is not allowed: roots are matter, energy, information (add it as a subtype)',
        ['flowKinds', roots.indexOf(r)],
      );
  for (const r of ROOT_KINDS)
    if (!roots.includes(r)) e('missing root flow kind ' + r, ['flowKinds']);
  const seen = new Set<string>();
  const dup = (k: FlowKindIn) => {
    if (seen.has(k.id)) e('duplicate flow kind ' + k.id, ['flowKinds']);
    seen.add(k.id);
    (k.children ?? []).forEach(dup);
  };
  m.kindTree.forEach(dup);
  // Cargo.
  const cargoIds = new Set<string>();
  m.cargo.forEach((c, i) => {
    if (cargoIds.has(c.id)) e('duplicate cargo ' + c.id, ['cargo', i]);
    cargoIds.add(c.id);
    if (!m.kinds.has(c.kind))
      e('cargo ' + c.id + ' has unknown flow kind ' + c.kind, ['cargo', i, 'kind']);
  });
  const hasCargo = (id: string | null) => !id || cargoIds.has(id);
  // Factory references.
  const f = m.factory;
  const compIds = new Set(f.components.map((c) => c.id));
  // Interop (export-only) data: stable ids, an explicit stage frame, logic bound to real cargo and components.
  const uids = new Set<string>();
  const claim = (u: string | undefined, P: (string | number)[]) => {
    if (!u) return;
    if (uids.has(u)) e('duplicate interop uid ' + u, P);
    uids.add(u);
  };
  const timeOf = (v: string | number) => {
    try {
      const q = parseQty(String(v));
      return q.dim === 'time' ? q.v : null;
    } catch {
      return null;
    }
  };
  if (f.takt !== undefined && timeOf(f.takt) === null)
    e('factory takt must be a time, e.g. "12 s"', ['factory', 'takt']);
  f.components.forEach((c, i) => {
    const tids = new Set<string>();
    for (const t of c.tasks ?? []) {
      if (tids.has(t.id))
        e(c.id + ': duplicate task ' + t.id, ['factory', 'components', i, 'tasks']);
      tids.add(t.id);
      if (timeOf(t.time) === null)
        e(c.id + ': task ' + t.id + ' time must be a time, e.g. "3 s"', [
          'factory',
          'components',
          i,
          'tasks',
        ]);
    }
    if (f.takt !== undefined && c.tasks?.length) {
      const sum = c.tasks.reduce((s, t) => s + (timeOf(t.time) ?? 0), 0);
      if (sum > (timeOf(f.takt) ?? Infinity))
        e(
          c.id + ': element tasks take ' + sum + ' s, over the takt time (bottleneck)',
          ['factory', 'components', i, 'tasks'],
          'warning',
        );
    }
    const x = c.interop;
    if (!x) return;
    const P = ['factory', 'components', i, 'interop'];
    claim(x.uid, [...P, 'uid']);
    if (!f.stage) e(c.id + ': interop needs factory.stage (explicit up axis and units)', P);
    const l = x.logic;
    if (!l) return;
    for (const k of [...(l.inputs ?? []), ...(l.outputs ?? [])])
      if (!hasCargo(k)) e(c.id + ': interop logic uses unknown cargo ' + k, [...P, 'logic']);
    if (l.morphism && !compIds.has(l.morphism))
      e(c.id + ': interop logic morphism ' + l.morphism + ' is not a component', [...P, 'logic']);
    if (l.cycleTime !== undefined)
      try {
        if (parseQty(String(l.cycleTime)).dim !== 'time') throw new Error('not a time');
      } catch {
        e(c.id + ': interop cycleTime must be a time, e.g. "12 s"', [...P, 'logic', 'cycleTime']);
      }
    const st = new Set(l.states ?? []);
    for (const t of l.transitions ?? [])
      if (!st.has(t.from) || !st.has(t.to))
        e(c.id + ': transition ' + t.from + ' -> ' + t.to + ' uses a state that is not declared', [
          ...P,
          'logic',
        ]);
  });
  f.paths.forEach((p, i) => {
    const P = ['factory', 'paths', i];
    claim(p.uid, [...P, 'uid']);
    for (const [x, z] of p.points)
      if (x < f.interior.x0 || x > f.interior.x1 || z < f.interior.z0 || z > f.interior.z1)
        e('path ' + p.id + ' leaves the factory interior', P);
  });
  const extIds = new Set([...m.externals.map((x) => x.id), ...m.void.map((v) => v.id)]);
  f.components.forEach((c, i) => {
    if (!hasCargo(c.input))
      e(c.id + ': unknown cargo ' + c.input, ['factory', 'components', i, 'input']);
    if (!hasCargo(c.output))
      e(c.id + ': unknown cargo ' + c.output, ['factory', 'components', i, 'output']);
    if (c.stock && !hasCargo(c.stock.item))
      e(c.id + ': unknown stock item ' + c.stock.item, [
        'factory',
        'components',
        i,
        'stock',
        'item',
      ]);
    if (!c.gate && c.section && !f.sections.some((s) => s.id === c.section))
      e(c.id + ': unknown section ' + c.section, ['factory', 'components', i, 'section']);
    if (c.type === 'port' && !c.gate)
      e(c.id + ': a port needs gate: inlet or outlet', ['factory', 'components', i]);
  });
  f.flows.forEach((fl, i) => {
    if (!hasCargo(fl.cargo)) e('unknown cargo ' + fl.cargo, ['factory', 'flows', i, 'cargo']);
    if (!compIds.has(fl.from) && !extIds.has(fl.from))
      e('flow from unknown component ' + fl.from, ['factory', 'flows', i, 'from']);
    if (!compIds.has(fl.to) && !extIds.has(fl.to))
      e('flow to unknown component ' + fl.to, ['factory', 'flows', i, 'to']);
  });
  f.chain.forEach(
    (c, i) => compIds.has(c) || e('chain names unknown component ' + c, ['factory', 'chain', i]),
  );
  // Ports: per model kind, unique ids, known kinds, a side on every machine that is not a wall port.
  const known = (k: string) => cargoIds.has(k) || m.kinds.has(k);
  m.models.forEach((mm, i) => {
    if (m.models.findIndex((x) => x.id === mm.id) !== i)
      e('duplicate model ' + mm.id, ['models', i]);
    const pids = new Set<string>();
    mm.ports.forEach((p, j) => {
      const P = ['models', i, 'ports', j];
      if (pids.has(p.id)) e(mm.id + ': duplicate port ' + p.id, P);
      pids.add(p.id);
      if (p.kind && !known(p.kind)) e(mm.id + ': port ' + p.id + ' has unknown kind ' + p.kind, P);
    });
  });
  if (m.models.length)
    f.components.forEach((c, i) => {
      const mm = m.models.find((x) => x.id === c.model);
      if (!mm)
        return e(c.id + ': model ' + c.model + ' has no ports in models', [
          'factory',
          'components',
          i,
        ]);
      if (!c.gate)
        mm.ports.forEach((p, j) => {
          if (!p.side)
            e(c.model + ': port ' + p.id + ' needs a side (only wall ports have none)', [
              'models',
              m.models.indexOf(mm),
              'ports',
              j,
            ]);
        });
    });
  const isA = isAOf(m);
  f.flows.forEach((fl, i) => {
    const A = f.components.find((c) => c.id === fl.from),
      B = f.components.find((c) => c.id === fl.to);
    const ends = [
      [A, fl.fromPort, 'out', 'fromPort'],
      [B, fl.toPort, 'in', 'toPort'],
    ] as const;
    for (const [c, pid, dir, key] of ends) {
      if (!pid) continue;
      const port = c && m.models.find((x) => x.id === c.model)?.ports.find((p) => p.id === pid);
      const P = ['factory', 'flows', i, key];
      if (!port)
        e('flow ' + fl.from + '->' + fl.to + ': ' + (c?.id ?? '?') + ' has no port ' + pid, P);
      else if (port.dir !== dir)
        e('flow ' + fl.from + '->' + fl.to + ': port ' + pid + ' is not an ' + dir + 'put', P);
      else if (port.kind && port.kind !== fl.cargo && !isA(fl.cargo, port.kind))
        e(
          'flow ' +
            fl.from +
            '->' +
            fl.to +
            ': port ' +
            pid +
            ' takes ' +
            port.kind +
            ', not ' +
            fl.cargo,
          P,
        );
    }
  });
  // Every belt ends at a port, and no port takes more belts than it has room for.
  const used = new Map<string, number>();
  layout.routes.forEach((r) => {
    const A = layout.machines.find((x) => x.id === r.from);
    const fi = f.flows.findIndex((x) => x.from === r.from && x.to === r.to);
    if (A?.ports && (!r.fromPort || !r.toPort))
      e(
        'belt ' +
          r.from +
          '->' +
          r.to +
          ' has no compatible ' +
          (r.fromPort ? 'input' : 'output') +
          ' port',
        ['factory', 'flows', fi],
      );
    for (const [mid, pid] of [
      [r.from, r.fromPort],
      [r.to, r.toPort],
    ] as const) {
      if (!pid) continue;
      const k = mid + '/' + pid;
      used.set(k, (used.get(k) ?? 0) + 1);
      const cap =
        layout.machines.find((x) => x.id === mid)?.ports?.find((p) => p.id === pid)?.belts ??
        Infinity;
      if (used.get(k) === cap + 1)
        e(mid + ': port ' + pid + ' takes ' + cap + ' belt(s), more are attached', [
          'factory',
          'flows',
          fi,
        ]);
    }
  });
  const placeKind = (t: string) => m.world.placeKinds.find((k) => k.id === t);
  if (!m.world.sites.some((s) => s.id === f.site && placeKind(s.type)?.inside === 'board'))
    e('factory site ' + f.site + ' is not a Place with an inside board in the world', [
      'factory',
      'site',
    ]);
  m.world.sites.forEach((s, i) => {
    if (!placeKind(s.type))
      e('site ' + s.id + ': unknown place kind ' + s.type, ['world', 'sites', i, 'type']);
  });
  for (const li of layoutIssues(layout)) out.push({ msg: li.msg, path: li.path, level: li.level });
  // World references.
  const siteIds = new Set<string>();
  m.world.sites.forEach((s, i) => {
    if (siteIds.has(s.id)) e('duplicate site ' + s.id, ['world', 'sites', i, 'id']);
    siteIds.add(s.id);
  });
  const hubIds = new Set(m.world.hubs.map((h) => h.id));
  m.world.flows.forEach((w, i) => {
    if (!siteIds.has(w.from)) e('flow from unknown site ' + w.from, ['world', 'flows', i, 'from']);
    if (!siteIds.has(w.to)) e('flow to unknown site ' + w.to, ['world', 'flows', i, 'to']);
    if (!hasCargo(w.cargo)) e('unknown cargo ' + w.cargo, ['world', 'flows', i, 'cargo']);
  });
  const portOk = (id: string) => m.world.hubs.some((h) => h.id === id && h.type === 'port');
  m.world.routes.forEach((r, i) => {
    const [a, b] = r.id.split('-');
    if (!m.world.flows.some((w) => w.from === a && w.to === b))
      e('route ' + r.id + ' has no matching flow ' + a + ' -> ' + b, ['world', 'routes', i, 'id']);
    if (r.from !== a) e('route ' + r.id + ' must start at ' + a, ['world', 'routes', i, 'from']);
    let cur = r.from;
    r.legs.forEach((l, j) => {
      if (!siteIds.has(l.to) && !hubIds.has(l.to))
        e('leg to unknown place ' + l.to, ['world', 'routes', i, 'legs', j, 'to']);
      if (l.mode === 'sea' && !(portOk(cur) && portOk(l.to)))
        e('sea legs run port to port (' + cur + ' -> ' + l.to + ')', [
          'world',
          'routes',
          i,
          'legs',
          j,
        ]);
      cur = l.to;
    });
    if (cur !== b)
      e('route ' + r.id + ' ends at ' + cur + ', not ' + b, ['world', 'routes', i, 'legs']);
  });
  // Scenarios (saved scopes, with optional what-if overrides).
  const scIds = new Set<string>();
  const metricIds = new Set(m.metrics.map((x) => x.id));
  m.scenarios.forEach((sc, i) => {
    const P = ['scenarios', i];
    if (scIds.has(sc.id)) e('duplicate scenario ' + sc.id, [...P, 'id']);
    scIds.add(sc.id);
    for (const p of sc.scope?.places ?? [])
      if (!siteIds.has(p))
        e(sc.id + ': scope place ' + p + ' is not a site', [...P, 'scope', 'places']);
    for (const p of sc.scope?.products ?? [])
      if (!hasCargo(p))
        e(sc.id + ': scope product ' + p + ' is not a cargo', [...P, 'scope', 'products']);
    if (sc.scope?.system && !m.systems.some((x) => x.id === sc.scope!.system))
      e(sc.id + ': scope system ' + sc.scope.system + ' is unknown', [...P, 'scope', 'system']);
    if (sc.kind === 'game' || sc.floorPlan) {
      // A game Scenario is played on exactly one Floor Plan: one Place, one building, one level.
      const places = sc.scope?.places ?? [];
      if (places.length !== 1)
        e(
          sc.id +
            ': a game Scenario needs exactly one Place in its scope (got ' +
            places.length +
            ')',
          [...P, 'scope', 'places'],
        );
      if (!sc.scope?.building)
        e(sc.id + ': a game Scenario needs a building in its scope', [...P, 'scope', 'building']);
      if (!sc.scope?.level)
        e(sc.id + ': a game Scenario needs a level in its scope', [...P, 'scope', 'level']);
      if (sc.floorPlan) {
        const want = places[0] + '/' + sc.scope?.building + '/' + sc.scope?.level;
        if (sc.floorPlan !== want)
          e(sc.id + ': floorPlan ' + sc.floorPlan + ' does not match the scope (' + want + ')', [
            ...P,
            'floorPlan',
          ]);
        if (places[0] && m.factory.site !== places[0])
          e(
            sc.id + ': floorPlan ' + sc.floorPlan + ' is not a Floor Plan of this model',
            [...P, 'floorPlan'],
            'warning',
          );
      }
    }
    if (sc.metric && !metricIds.has(sc.metric))
      e(sc.id + ': unknown metric ' + sc.metric, [...P, 'metric']);
    (sc.overrides ?? []).forEach((o, j) => {
      if (!compIds.has(o.component) && !sc.pack)
        e(sc.id + ': override of unknown component ' + o.component, [...P, 'overrides', j]);
      if (o.field === 'leadTime' && (typeof o.value !== 'string' || timeOf(o.value) === null))
        e(sc.id + ': leadTime override must be a time, e.g. "12 s"', [
          ...P,
          'overrides',
          j,
          'value',
        ]);
    });
  });
  // Systems.
  const spaceIds = new Set<string>();
  for (const o of C.objects.values()) o.path.forEach((p) => spaceIds.add(p));
  const sysIds = new Set<string>();
  m.systems.forEach((s, i) => {
    if (sysIds.has(s.id)) e('duplicate system ' + s.id, ['systems', i, 'id']);
    sysIds.add(s.id);
    if (s.parent && !m.systems.some((p) => p.id === s.parent))
      e('unknown parent system ' + s.parent, ['systems', i, 'parent']);
    s.boundary.forEach(
      (b, j) =>
        spaceIds.has(b) ||
        e('boundary ' + b + ' is not a place in the model', ['systems', i, 'boundary', j]),
    );
    s.scope.flowKinds.forEach(
      (k, j) =>
        m.kinds.has(k) || e('unknown flow kind ' + k, ['systems', i, 'scope', 'flowKinds', j]),
    );
    s.interfaces.forEach((it, j) =>
      it.kinds.forEach(
        (k) =>
          m.kinds.has(k) || e('unknown flow kind ' + k, ['systems', i, 'interfaces', j, 'kinds']),
      ),
    );
    for (const si of systemIssues(s, C, m.kinds)) e(si.msg, ['systems', i, 'interfaces'], si.level);
  });
  // ---------- physics: phases, dimensions, size and capacity, measurement, energy ----------
  const cg = (id: string) => m.cargo.find((c) => c.id === id);
  const rootOf = (id: string) => m.kinds.get(cg(id)?.kind ?? '')?.root;
  m.cargo.forEach((c, i) => {
    const root = m.kinds.get(c.kind)?.root;
    if (root === 'matter' && !c.phase)
      e(
        'cargo ' + c.id + ' is matter and needs a phase (solid-discrete, solid-bulk, liquid, gas)',
        ['cargo', i],
      );
    if (root !== 'matter' && c.phase)
      e('cargo ' + c.id + ' is not matter, so it has no phase', ['cargo', i]);
    if (root !== 'energy' && c.form)
      e('cargo ' + c.id + ' is not energy, so it has no form', ['cargo', i]);
    if (c.unit) {
      try {
        const q = parseQty('1 ' + c.unit);
        if (c.phase && q.dim !== PHASE_DIM[c.phase] && q.dim !== 'mass')
          e(
            'cargo ' +
              c.id +
              ': unit ' +
              c.unit +
              ' is ' +
              q.dim +
              ', but a ' +
              c.phase +
              ' is counted in ' +
              PHASE_DIM[c.phase],
            ['cargo', i],
          );
        if (root === 'energy' && q.dim !== 'power' && q.dim !== 'energy')
          e('cargo ' + c.id + ': energy needs a power or energy unit, not ' + c.unit, ['cargo', i]);
      } catch (err) {
        e('cargo ' + c.id + ': ' + (err as Error).message, ['cargo', i]);
      }
    }
    if (c.phase === 'gas' && !c.spec?.basis)
      e(
        'cargo ' + c.id + ': gas volumes need a pressure/temperature basis',
        ['cargo', i],
        'warning',
      );
    if (c.phase === 'solid-discrete' && c.spec && !c.spec.unitMass)
      e('cargo ' + c.id + ': a discrete item needs a unit mass', ['cargo', i], 'warning');
    if (c.phase && c.phase !== 'solid-discrete' && c.spec && !c.spec.density)
      e('cargo ' + c.id + ': ' + c.phase + ' needs a density', ['cargo', i], 'warning');
    if (c.lhv && root !== 'matter')
      e('cargo ' + c.id + ': only matter (a fuel) carries chemical energy', ['cargo', i]);
  });
  const fl = f.flows;
  f.components.forEach((c, ci) => {
    const P = ['factory', 'components', ci];
    const ins = fl.filter((x) => x.to === c.id),
      outs = fl.filter((x) => x.from === c.id);
    const held = [
      ...new Set([...ins, ...outs].map((x) => x.cargo).concat(c.stock ? [c.stock.item] : [])),
    ].filter((x) => rootOf(x) === 'matter');
    if (c.container)
      for (const x of held) {
        const ph = cg(x)?.phase;
        if (ph && !phaseFits(ph, c.container))
          e(c.id + ': a ' + c.container + ' cannot hold ' + x + ' (' + ph + ')', P);
      }
    if (c.capacity) {
      const cap: Capacity = {};
      for (const k of ['mass', 'volume'] as const) {
        const v = c.capacity[k];
        if (v === undefined) continue;
        try {
          const q = parseQty(v);
          if (q.dim !== k) e(c.id + ': capacity.' + k + ' must be a ' + k + ', got ' + q.dim, P);
          else cap[k] = q.v;
        } catch (err) {
          e(c.id + ': ' + (err as Error).message, P);
        }
      }
      if (c.stock) {
        const spec = cg(c.stock.item)?.spec;
        if (spec) {
          const ft = fit(spec, cap);
          const want = c.stock.cap;
          if (want > ft.units)
            e(
              c.id +
                ': ' +
                want +
                ' x ' +
                c.stock.item +
                ' overflows; only ' +
                ft.units +
                ' fit (' +
                ft.binds +
                ' binds first)',
              P,
            );
        }
      }
    }
    if (c.meter)
      for (const x of [...ins, ...outs]) {
        const k = cg(x.cargo);
        if (!k) continue;
        const dim: Dim = k.unit
          ? parseQty('1 ' + k.unit).dim
          : k.phase
            ? PHASE_DIM[k.phase]
            : rootOf(x.cargo) === 'energy'
              ? 'power'
              : 'count';
        if (rootOf(x.cargo) === 'information') continue;
        if (
          !meterFits(c.meter.kind, dim, {
            density: k.spec?.density,
            unitMass: k.spec?.unitMass,
            unitVolume: k.spec ? unitVolume(k.spec) : undefined,
          })
        )
          e(c.id + ': a ' + c.meter.kind + ' cannot measure ' + x.cargo + ' (' + dim + ')', P);
      }
    if (c.custody && !c.meter)
      e(
        c.id + ': a custody-transfer point needs a meter (its reading drives payment)',
        P,
        'warning',
      );
    if (c.demand !== undefined) {
      try {
        const d = parseQty(c.demand);
        if (d.dim !== 'power') e(c.id + ': demand must be power (kW, MW), got ' + d.dim, P);
        else {
          const got = ins
            .filter((x) => rootOf(x.cargo) === 'energy')
            .reduce((s, x) => s + (x.rate ?? 0) * powerUnit(cg(x.cargo)?.unit), 0);
          const s = supply(got, [], d.v);
          if (s.deficit > d.v * 0.01)
            e(
              c.id +
                ': energy supply ' +
                +(got / 1e6).toFixed(3) +
                ' MW does not cover demand ' +
                +(d.v / 1e6).toFixed(3) +
                ' MW (runs at ' +
                Math.round(s.throttle * 100) +
                '%)',
              P,
              'warning',
            );
        }
      } catch (err) {
        e(c.id + ': ' + (err as Error).message, P);
      }
    }
    if (c.leadTime !== undefined && c.stock) {
      try {
        const lt = parseQty(c.leadTime);
        if (lt.dim !== 'time' || lt.per) e(c.id + ': leadTime must be a time, got ' + lt.dim, P);
        else {
          const thr = ins
            .filter((x) => rootOf(x.cargo) === 'matter')
            .reduce((s, x) => s + (x.rate ?? 0), 0);
          const ll = littlesLaw({ wip: c.stock.cap, throughput: thr, leadTime: lt.v });
          if (!ll.ok)
            e(
              c.id +
                ": Little's law: " +
                c.stock.cap +
                ' in stock at ' +
                thr +
                '/s means a lead time of ' +
                +(c.stock.cap / (thr || 1)).toFixed(1) +
                ' s, not ' +
                lt.v +
                ' s',
              P,
              'warning',
            );
        }
      } catch (err) {
        e(c.id + ': ' + (err as Error).message, P);
      }
    }
    const pc = c.node ? PHASE_CHANGES[c.node] : undefined;
    if (pc) {
      const mi = ins.filter((x) => rootOf(x.cargo) === 'matter'),
        mo = outs.filter((x) => rootOf(x.cargo) === 'matter');
      for (const x of mi)
        if (!pc.from.includes(cg(x.cargo)?.phase as Phase))
          e(c.id + ': ' + c.node + ' takes ' + pc.from.join(' or ') + ', not ' + x.cargo, P);
      for (const x of mo)
        if (cg(x.cargo)?.phase !== pc.to)
          e(c.id + ': ' + c.node + ' makes ' + pc.to + ', not ' + x.cargo, P);
      const side = pc.energy === 'in' ? ins : outs;
      if (!side.some((x) => rootOf(x.cargo) === 'energy') && c.demand === undefined)
        e(c.id + ': ' + c.node + ' needs energy ' + pc.energy, P);
      const a = mi.reduce((s, x) => s + (x.rate ?? 0), 0),
        b = mo.reduce((s, x) => s + (x.rate ?? 0), 0);
      if (Math.abs(a - b) > 0.01 * Math.max(1, a))
        e(c.id + ': mass is conserved across a phase change (in ' + a + ', out ' + b + ')', P);
    }
    if (c.node === 'combust') {
      if (!ins.some((x) => cg(x.cargo)?.lhv))
        e(c.id + ': combustion needs a fuel (matter with lhv)', P);
      if (!outs.some((x) => rootOf(x.cargo) === 'energy'))
        e(c.id + ': combustion must output energy', P);
      if (!outs.some((x) => m.kinds.get(cg(x.cargo)?.kind ?? '')?.id === 'waste'))
        e(c.id + ': combustion leaves waste (CO2, ash); declare it', P, 'warning');
    }
    if ((c.node === 'pack' || c.node === 'unpack') && c.pack) {
      const item = ins
        .concat(outs)
        .map((x) => cg(x.cargo))
        .find((k) => k?.packaging);
      if (!item) e(c.id + ': ' + c.node + ' needs an item with packaging levels', P);
      else
        for (const lv of [c.pack.from, c.pack.to])
          if (lv !== 'unit' && !item.packaging!.some((p) => p.level === lv))
            e(c.id + ': ' + item.id + ' has no packaging level ' + lv, P);
    }
    if (
      c.source &&
      outs.some(
        (x) =>
          rootOf(x.cargo) === 'matter' &&
          !m.kinds.get(cg(x.cargo)?.kind ?? '')?.id.includes('waste'),
      )
    )
      e(c.id + ': an energy source outputs energy (and waste), not products', P, 'warning');
  });
  // World flows: the route's modes must carry the cargo's phase; lots and minimum orders.
  m.world.flows.forEach((wf, i) => {
    const k = cg(wf.cargo);
    if (!k) return;
    const r = m.world.routes.find((x) => x.id === wf.from + '-' + wf.to);
    if (k.phase && r)
      r.legs.forEach((lg) => {
        if (!MODE_PHASES[lg.mode]?.includes(k.phase!))
          e(
            wf.cargo +
              ' (' +
              k.phase +
              ') cannot go by ' +
              lg.mode +
              ' on route ' +
              r.id +
              '; use ' +
              modeFor(k.phase!, lg.mode === 'sea'),
            ['world', 'flows', i],
          );
      });
    for (const msg of lotIssues(wf.rate, k.lot, k.moq))
      e(wf.from + ' to ' + wf.to + ': ' + msg, ['world', 'flows', i], 'warning');
  });
  // Information always has a carrier; heavy information needs infrastructure and energy.
  m.cargo.forEach((c, i) => {
    if (m.kinds.get(c.kind)?.root === 'information' && !c.carrier)
      e(
        'cargo ' + c.id + ': information needs a carrier (paper, radio, optical, electric, media)',
        ['cargo', i],
        'warning',
      );
    if (c.carrier && m.kinds.get(c.kind)?.root !== 'information')
      e('cargo ' + c.id + ': only information has a carrier', ['cargo', i]);
  });
  const qOf = (s: string | undefined, dim: Dim, where: (string | number)[], per?: Dim) => {
    if (s === undefined) return undefined;
    try {
      const q = parseQty(s);
      if (q.dim !== dim || q.per !== per) e(s + ' must be ' + dim + (per ? '/' + per : ''), where);
      else return q.v;
    } catch (err) {
      e((err as Error).message, where);
    }
    return undefined;
  };
  const threshold =
    qOf(m.world.infoThreshold, 'data', ['world', 'infoThreshold'], 'time') ??
    DEFAULT_INFO_THRESHOLD;
  const infra = m.world.infra.map((n, i) => {
    qOf(n.demand, 'power', ['world', 'infra', i]);
    if (!n.demand)
      e(
        n.id + ': ' + n.type + ' consumes energy; declare its power demand',
        ['world', 'infra', i],
        'warning',
      );
    return {
      id: n.id,
      type: n.type,
      bandwidth: qOf(n.bandwidth, 'data', ['world', 'infra', i], 'time'),
      storage: qOf(n.storage, 'data', ['world', 'infra', i]),
    };
  });
  const infoFlows = m.world.flows.flatMap((wf, i) => {
    if (!wf.data) return [];
    if (rootOf(wf.cargo) !== 'information')
      e(wf.cargo + ': only information has a data volume', ['world', 'flows', i]);
    const v = qOf(wf.data, 'data', ['world', 'flows', i], 'time');
    return v === undefined
      ? []
      : [{ id: wf.from + '-' + wf.to + ':' + wf.cargo, bytesPerS: v, via: wf.via ?? [], i }];
  });
  for (const msg of infraIssues(infoFlows, infra, threshold)) {
    const f = infoFlows.find((x) => msg.startsWith(x.id));
    e(msg, f ? ['world', 'flows', f.i] : ['world', 'infra']);
  }
  // Information systems: hosted in a data centre, wired, powered, controlling factory sites.
  m.infoSystems.forEach((s, si) => {
    const P = ['infoSystems', si];
    const host = m.world.infra.find((x) => x.id === s.host);
    if (!host) e(s.id + ': host ' + s.host + ' is not an infrastructure node', P);
    else if (host.type !== 'data-center')
      e(s.id + ': host ' + s.host + ' is a ' + host.type + ', not a data centre', P);
    const ids = new Set(s.components.map((c) => c.id));
    if (ids.size !== s.components.length) e(s.id + ': duplicate component ids', P);
    s.links.forEach((l) => {
      for (const end of [l.from, l.to])
        if (!ids.has(end)) e(s.id + ': link end ' + end + ' is not a component', P);
      if (l.payload) qOf(l.payload, 'data', P);
    });
    s.components.forEach((c) => {
      if (c.type !== 'client' && !c.power)
        e(s.id + '/' + c.id + ': every component draws power; declare power', P, 'warning');
      qOf(c.power, 'power', P);
    });
    for (const f of s.failures)
      if (!ids.has(f.component)) e(s.id + ': failure on unknown component ' + f.component, P);
    for (const c of s.controls) {
      if (!ids.has(c.from)) e(s.id + ': control from unknown component ' + c.from, P);
      const [site, comp] = c.to.split('/');
      if (!m.world.sites.some((x) => x.id === site)) e(s.id + ': controls unknown site ' + site, P);
      else if (
        comp &&
        !(site === m.factory.site && m.factory.components.some((x) => x.id === comp))
      )
        e(s.id + ': controls unknown component ' + c.to, P);
    }
  });
  // The Void: source and sink across the boundary. Direction, items and caps; opaque items need no producer.
  const voidIds = new Set(m.void.map((v) => v.id));
  for (const [i, v] of m.void.entries()) {
    const P = ['void', i];
    for (const it of v.items)
      if (it !== '*' && !cg(it)) e('void ' + v.id + ': unknown item ' + it, P);
    if (v.free && (v.buy || v.sell || v.dispose))
      e('void ' + v.id + ': a free endpoint has no prices', P, 'warning');
    const flows = f.flows.filter((x) => x.from === v.id || x.to === v.id);
    for (const x of flows) {
      const dir = x.from === v.id ? 'in' : 'out';
      if (v.dir !== 'both' && v.dir !== dir)
        e(
          'void ' +
            v.id +
            ' only ' +
            (v.dir === 'in' ? 'supplies' : 'takes') +
            ' items; ' +
            x.cargo +
            ' goes ' +
            dir,
          P,
        );
      if (!v.items.includes('*') && !v.items.includes(x.cargo))
        e('void ' + v.id + ' does not trade ' + x.cargo, P);
    }
    if (v.cap !== undefined && !v.free) {
      const capRate = typeof v.cap === 'number' ? v.cap : parseQty(v.cap).v;
      for (const x of flows)
        if ((x.rate ?? 0) > capRate * 1.0001)
          e('void ' + v.id + ': ' + x.cargo + ' at ' + x.rate + ' exceeds its cap ' + v.cap, P);
    }
  }
  // Every non-raw matter item that is used needs a producer, a BOM, a Void source, or to be marked opaque.
  const produced = new Set(
    f.flows.filter((x) => compIds.has(x.from) && !voidIds.has(x.from)).map((x) => x.cargo),
  );
  const fromVoid = new Set(f.flows.filter((x) => voidIds.has(x.from)).map((x) => x.cargo));
  const fromWorld = new Set(m.world.flows.map((x) => x.cargo));
  const hasBom = new Set(m.bom.map((b) => b.product));
  m.cargo.forEach((c, i) => {
    if (
      rootOf(c.id) !== 'matter' ||
      c.kind === 'raw' ||
      c.kind === 'waste' ||
      c.kind === 'byproduct'
    )
      return;
    const used =
      f.flows.some((x) => x.cargo === c.id) ||
      m.bom.some((b) => b.parts.some((p) => p.item === c.id));
    if (!used || c.opaque || fromVoid.has(c.id)) return;
    if (!produced.has(c.id) && !hasBom.has(c.id) && !fromWorld.has(c.id))
      e(
        c.id + ' has no producer or BOM: mark it opaque or source it from the Void',
        ['cargo', i],
        'warning',
      );
  });
  m.bom.forEach((b, i) => {
    if (cg(b.product)?.opaque) e(b.product + ' has a BOM now: drop opaque', ['bom', i], 'warning');
    for (const p of b.parts) if (!cg(p.item)) e(b.product + ': unknown part ' + p.item, ['bom', i]);
  });
  for (const cyc of bomCycles(m.bom)) e('BOM cycle: ' + cyc.join(' → '), ['bom']);
  // Fan-in / fan-out nodes, by flow root: matter conserves mass and cannot be copied; energy adds and
  // splits with a loss factor; information may be copied, except money (ledger), which must conserve.
  for (const c of f.components) {
    const issues = fanIssues(c, f.site + '/' + c.id, C, m.kinds);
    for (const msg of issues)
      e(c.id + ': ' + msg, ['factory', 'components', f.components.indexOf(c)]);
  }
  // Balance at storage and utilities: what comes in goes out (per root), or the store fills or drains.
  for (const c of f.components) {
    if (c.type !== 'storage' && c.type !== 'utility') continue;
    const id = f.site + '/' + c.id;
    const sum = (dir: 'from' | 'to') =>
      C.mors.filter((x) => x.layer === 'flow' && x[dir] === id).reduce((s, x) => s + x.rate, 0);
    const inn = sum('to'),
      out2 = sum('from');
    if (Math.abs(inn - out2) > 1e-9 && (c.type === 'storage' || out2 > inn))
      e(
        c.id +
          ' is unbalanced: in ' +
          inn +
          ', out ' +
          out2 +
          (c.type === 'storage'
            ? ' (the store will fill or drain)'
            : ' (a utility cannot give more than it gets)'),
        ['factory', 'components', f.components.indexOf(c)],
        'warning',
      );
  }
  return out;
}

const TOL = 0.01;
/** Rules for one component's in/out flows. Returns messages (empty when fine). */
export function fanIssues(
  c: { node?: string; ratios?: Record<string, number>; loss?: number },
  id: string,
  C: Cat,
  kinds: Map<string, KindInfo>,
): string[] {
  const ins = C.mors.filter((x) => x.layer === 'flow' && x.to === id);
  const outs = C.mors.filter((x) => x.layer === 'flow' && x.from === id);
  const out: string[] = [];
  const sum = (a: Mor[]) => a.reduce((s, x) => s + x.rate, 0);
  const near = (a: number, b: number) =>
    Math.abs(a - b) <= TOL * Math.max(1, Math.abs(a), Math.abs(b));
  const ledger = (m: Mor) => kinds.get(m.kind)?.conservation === 'ledger';
  // No copying of matter or money: outputs of a kind may not exceed its inputs (sources excepted).
  for (const root of ['matter', 'information'] as const) {
    const i = ins.filter((x) => x.root === root && (root === 'matter' || ledger(x)));
    const o = outs.filter((x) => x.root === root && (root === 'matter' || ledger(x)));
    if (
      i.length &&
      o.length &&
      sum(o) > sum(i) * (1 + TOL) &&
      (root !== 'matter' || c.node === 'merger' || c.node === 'splitter' || c.node === 'separator')
    )
      out.push(
        (root === 'matter' ? 'matter' : 'money') +
          ' cannot be copied: out ' +
          sum(o) +
          ' > in ' +
          sum(i),
      );
  }
  if (!c.node) return out;
  const types = (a: Mor[]) => [...new Set(a.map((x) => x.cargo))];
  const main = ins.length ? ins[0].root : outs[0]?.root;
  if (c.node === 'assembler') {
    if (types(ins).length < 2) out.push('an assembler needs at least two different input types');
    if (outs.some((o) => types(ins).includes(o.cargo))) out.push('an assembler makes a new type');
  }
  if (c.node === 'merger') {
    if (types(ins).length !== 1) out.push('a merger takes one type only');
    if (types(outs).length !== 1 || types(outs)[0] !== types(ins)[0])
      out.push('a merger outputs the same type it takes');
  }
  if (
    c.node === 'splitter' &&
    (types(ins).length !== 1 || types(outs).some((t) => t !== types(ins)[0]))
  )
    out.push('a splitter outputs the same type it takes');
  if (c.node === 'separator' && ins.length !== 1) out.push('a separator takes one input');
  if (c.node === 'merger' || c.node === 'splitter' || c.node === 'separator') {
    const i = sum(ins),
      o = sum(outs);
    if (main === 'energy') {
      const loss = c.loss ?? 0;
      if (o > i * (1 - loss) * (1 + TOL))
        out.push('energy out ' + o + ' exceeds in ' + i + ' minus ' + loss * 100 + '% loss');
    } else if (main === 'information' && !ins.some(ledger)) {
      // information may be copied on fan-out; nothing to balance
    } else if (!near(i, o))
      out.push(
        (main === 'matter' ? 'mass' : 'money') + ' is not conserved: in ' + i + ', out ' + o,
      );
    if (c.ratios && (c.node === 'splitter' || c.node === 'separator')) {
      const total = Object.values(c.ratios).reduce((s, v) => s + v, 0);
      if (!near(total, 1)) out.push('ratios must sum to 1 (got ' + total + ')');
      for (const ob of outs) {
        const want = c.ratios[ob.to.split('/').pop()!];
        if (want !== undefined && !near(ob.rate, o * want))
          out.push(
            'output to ' + ob.to + ' is ' + ob.rate + ', ratio says ' + +(o * want).toFixed(3),
          );
      }
    }
  }
  return out;
}

/** Parse and validate. The model is null only when there are errors that stop it being built. */
export function load(sources: Source[]): { model: Model | null; issues: Issue[] } {
  const issues: Issue[] = [];
  const parsed: Parsed[] = [];
  for (const s of sources) {
    const fe = frontendFor(s.name).parse(s.text);
    const p: Parsed = { name: s.name, fe };
    for (const err of fe.errors)
      issues.push({ msg: err.msg, level: 'error', file: s.name, line: err.line, col: err.col });
    if (fe.errors.length || fe.data === undefined) continue;
    const r = Doc.safeParse(fe.data);
    if (!r.success) {
      for (const iss of r.error.issues) {
        const path = iss.path.map((x) => (typeof x === 'symbol' ? String(x) : x)) as (
          string | number
        )[];
        issues.push({
          msg: (path.length ? path.join('.') + ': ' : '') + iss.message,
          level: 'error',
          file: s.name,
          path,
          ...locate(p, path),
        });
      }
      continue;
    }
    p.data = r.data;
    parsed.push(p);
  }
  if (issues.some((i) => i.level === 'error')) return { model: null, issues };
  const owner = new Map<Sec, Parsed>();
  const merged: Partial<DocT> = {};
  for (const p of parsed)
    for (const k of SECTIONS)
      if (p.data![k] !== undefined) {
        (merged as Record<string, unknown>)[k] = p.data![k];
        owner.set(k, p);
      }
  for (const k of ['flowKinds', 'cargo', 'factory', 'world'] as const)
    if (!merged[k]) issues.push({ msg: 'missing section ' + k, level: 'error' });
  if (issues.length) return { model: null, issues };
  const kinds = flattenKinds(merged.flowKinds!);
  const isMatter = (cargo: string) => {
    const k = merged.cargo!.find((c) => c.id === cargo)?.kind;
    return (k ? kinds.get(k)?.root : 'matter') === 'matter';
  };
  const base = {
    kinds,
    kindTree: merged.flowKinds!,
    models: merged.models ?? [],
    cargo: merged.cargo!,
    externals: merged.externals ?? [],
    systems: merged.systems ?? [],
    infoSystems: merged.infoSystems ?? [],
    void: merged.void ?? [],
    bom: merged.bom ?? [],
    scenarios: merged.scenarios ?? [],
    metrics: merged.metrics ?? [],
    factory: {
      ...merged.factory!,
      // A group's label always carries its count field, so a stale number in the name cannot disagree with it.
      components: merged.factory!.components.map((c) =>
        c.count === undefined ? c : { ...c, name: withCount(c.name, c.count) },
      ),
    },
    world: merged.world!,
  };
  const layout = withPorts(layoutOf(base.factory, isMatter), base.models, isAOf(base));
  const C = buildCategory(base);
  for (const i of rules(base, layout, C)) {
    const sec = i.path?.[0] as Sec | undefined;
    const p = sec ? owner.get(sec) : undefined;
    issues.push({ ...i, file: p?.name, ...locate(p, i.path ?? []) });
  }
  const fatal = issues.some((i) => i.level === 'error');
  return { model: fatal ? null : { ...base, layout, C }, issues };
}
export const formatIssue = (i: Issue) =>
  (i.level === 'warning' ? 'warning ' : '') +
  (i.file ? i.file + ':' : '') +
  (i.line ? i.line + ':' + (i.col ?? 1) + ' ' : '') +
  i.msg;

/** Watts per unit of an energy cargo's flow rate (default MW, the demo's unit). */
function powerUnit(unit?: string) {
  try {
    return parseQty('1 ' + (unit ?? 'MW')).v;
  } catch {
    return 1e6;
  }
}
