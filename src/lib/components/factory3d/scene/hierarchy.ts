/**
 * One hierarchy model used by the zoom levels, the breadcrumb and the Tree View. Pure data, unit tested.
 * Geography: World > Continent > Country > Region > City > Site > Factory > Section > Component.
 * Routes: Routes > Mode > Route > Leg > Hub.
 */
import type { LevelId } from './levels';

export type Kind =
  | 'world'
  | 'continent'
  | 'country'
  | 'region'
  | 'city'
  | 'site'
  | 'factory'
  | 'section'
  | 'component'
  | 'routes'
  | 'mode'
  | 'route'
  | 'leg'
  | 'hub'
  | 'group'
  | 'item';
export type TreeNode = {
  id: string;
  kind: Kind;
  name: string;
  /** Leaves below this row (sites, components, routes, hubs). */
  count: number;
  children: TreeNode[];
  /** Zoom level this row belongs to (geography rows only). */
  level?: LevelId;
  lon?: number;
  lat?: number;
  /** What the row points at: a site id, a board part id, a route edge id, a hub id... */
  ref?: string;
  seg?: number;
  /** Component type for icons (storage, smelter, port...). */
  type?: string;
  /** Inner/Outer relative to the active System, or an opaque / Void-sourced item. */
  tone?: 'inner' | 'outer' | 'void' | 'opaque' | 'imported' | 'exported';
};

export type SiteIn = {
  id: string;
  type: string;
  name: string;
  lon: number;
  lat: number;
  place: { continent: string; cc: string; country: string; region: string; city: string };
  /** Number of things shown as a count when the site has no board. */
  things?: number;
};
export type BoardIn = {
  siteId: string;
  sections: { id: string; name: string }[];
  components: {
    id: string;
    name: string;
    kind: string;
    section: string | null;
    gate?: 'inlet' | 'outlet';
  }[];
};
export type RouteIn = {
  edge: string;
  name: string;
  segs: { mode: string; hubs: string[]; km: number; via: string[] }[];
};
export type TreeIn = {
  sites: SiteIn[];
  board: BoardIn | null;
  routes: RouteIn[];
  hubName: (id: string) => string;
};

export const CONTINENT_CENTRE: Record<string, [number, number]> = {
  Africa: [20, 5],
  Antarctica: [0, -80],
  Asia: [95, 35],
  Europe: [15, 52],
  'North America': [-100, 45],
  Oceania: [135, -25],
  'South America': [-60, -15],
};
export const MODE_ORDER = ['road', 'sea', 'rail', 'air'];
export const MODE_LABEL: Record<string, string> = {
  road: 'Road',
  sea: 'Sea',
  rail: 'Rail',
  air: 'Air',
};

const sum = (n: TreeNode[]) => n.reduce((s, c) => s + c.count, 0);
function node(
  id: string,
  kind: Kind,
  name: string,
  children: TreeNode[],
  extra: Partial<TreeNode> = {},
): TreeNode {
  return { id, kind, name, children, count: children.length ? sum(children) : 1, ...extra };
}
const group = <T>(items: T[], key: (t: T) => string) => {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(it);
  }
  return m;
};

function boardNodes(b: BoardIn): TreeNode[] {
  const comp = (c: BoardIn['components'][number]) =>
    node('cmp:' + c.id, 'component', c.name, [], { ref: c.id, type: c.gate ? 'port' : c.kind });
  const out: TreeNode[] = [];
  const gate = (g: 'inlet' | 'outlet') => b.components.filter((c) => c.gate === g).map(comp);
  out.push(...gate('inlet'));
  for (const s of b.sections) {
    const kids = b.components.filter((c) => c.section === s.id).map(comp);
    out.push(node('sec:' + s.id, 'section', s.name, kids, { ref: s.id }));
  }
  out.push(...gate('outlet'));
  return out;
}

/** Counts mean leaf things: sites in geography rows, components in factories, routes, legs and hubs below. */
function recount(n: TreeNode): number {
  const kids = n.children.map(recount);
  const s = kids.reduce((a, b) => a + b, 0);
  switch (n.kind) {
    case 'site':
      return (n.count = 1);
    case 'factory':
      return (n.count = n.children.length ? leaves(n) : n.count);
    case 'section':
      return (n.count = leaves(n));
    case 'component':
    case 'hub':
      return (n.count = 1);
    case 'routes':
    case 'mode':
    case 'route':
    case 'leg':
      return (n.count = n.kind === 'routes' ? s : n.children.length);
    default:
      return (n.count = s);
  }
}
const leaves = (n: TreeNode): number =>
  n.kind === 'component' ? 1 : n.children.reduce((s, c) => s + leaves(c), 0);

/**
 * The World map's hierarchy ends at a Place (World, region, area, Place): drop everything below it. What is inside
 * a Place (sections, components) belongs to its inside view, not to the map.
 */
export function pruneBelowPlace(n: TreeNode): TreeNode {
  return n.kind === 'site'
    ? { ...n, children: [] }
    : { ...n, children: n.children.map(pruneBelowPlace) };
}

export function buildTree(input: TreeIn): TreeNode {
  const geo: TreeNode[] = [];
  for (const [cont, inCont] of group(input.sites, (s) => s.place.continent)) {
    const countries: TreeNode[] = [];
    for (const [cc, inC] of group(inCont, (s) => s.place.cc)) {
      const regions: TreeNode[] = [];
      for (const [reg, inR] of group(inC, (s) => s.place.region)) {
        const cities: TreeNode[] = [];
        for (const [city, inY] of group(inR, (s) => s.place.city)) {
          const sites = inY.map((s) => {
            const kids: TreeNode[] = [];
            if (s.type === 'factory') {
              const fac = input.board && input.board.siteId === s.id ? boardNodes(input.board) : [];
              kids.push(
                node('fac:' + s.id, 'factory', s.name, fac, {
                  ref: s.id,
                  count: s.things ?? 1,
                  lon: s.lon,
                  lat: s.lat,
                  level: 6,
                }),
              );
            }
            return node('site:' + s.id, 'site', s.name, kids, {
              ref: s.id,
              type: s.type,
              lon: s.lon,
              lat: s.lat,
              level: 6,
            });
          });
          const c0 = inY[0];
          cities.push(
            node('city:' + city, 'city', city, sites, { lon: c0.lon, lat: c0.lat, level: 5 }),
          );
        }
        const r0 = inR[0];
        regions.push(
          node('region:' + cc + ':' + reg, 'region', reg, cities, {
            lon: r0.lon,
            lat: r0.lat,
            level: 4,
          }),
        );
      }
      const c0 = inC[0];
      countries.push(
        node('country:' + cc, 'country', c0.place.country, regions, {
          ref: cc,
          lon: c0.lon,
          lat: c0.lat,
          level: 3,
        }),
      );
    }
    const [lon, lat] = CONTINENT_CENTRE[cont] ?? [inCont[0].lon, inCont[0].lat];
    geo.push(node('cont:' + cont, 'continent', cont, countries, { lon, lat, level: 2 }));
  }

  const modes: TreeNode[] = [];
  void 0;
  for (const mode of MODE_ORDER) {
    const routes: TreeNode[] = [];
    for (const r of input.routes) {
      const idxs = r.segs.map((s, i) => [s, i] as const).filter(([s]) => s.mode === mode);
      if (!idxs.length) continue;
      const legs = idxs.map(([s, i]) => {
        const first = input.hubName(s.hubs[0]),
          last = input.hubName(s.hubs[s.hubs.length - 1]);
        const hubs = s.hubs.map((h) =>
          node('hub:' + r.edge + ':' + i + ':' + h, 'hub', input.hubName(h), [], { ref: h }),
        );
        return node('leg:' + r.edge + ':' + i, 'leg', first + ' → ' + last, hubs, {
          ref: r.edge,
          seg: i,
          type: mode,
        });
      });
      routes.push(
        node('route:' + r.edge + ':' + mode, 'route', r.name, legs, {
          ref: r.edge,
          seg: idxs[0][1],
          type: mode,
        }),
      );
    }
    if (routes.length)
      modes.push(
        node('mode:' + mode, 'mode', MODE_LABEL[mode], routes, {
          type: mode,
          count: routes.length,
        }),
      );
  }
  const routesNode = node('routes', 'routes', 'Routes', modes, {
    count: modes.reduce((s, m) => s + m.count, 0),
  });
  const world = node('world', 'world', 'World', [...geo, routesNode], { level: 1 });
  recount(world);
  world.count = input.sites.length;
  return world;
}

export function walk(
  n: TreeNode,
  f: (n: TreeNode, parents: TreeNode[]) => void,
  parents: TreeNode[] = [],
) {
  f(n, parents);
  for (const c of n.children) walk(c, f, [...parents, n]);
}
export const findNode = (root: TreeNode, id: string): TreeNode | null => {
  let hit: TreeNode | null = null;
  walk(root, (n) => {
    if (!hit && n.id === id) hit = n;
  });
  return hit;
};
/** Ids from the root down to the node, or [] when it is not in the tree. */
export function pathTo(root: TreeNode, id: string): string[] {
  let out: string[] = [];
  walk(root, (n, parents) => {
    if (!out.length && n.id === id) out = [...parents.map((p) => p.id), n.id];
  });
  return out;
}
/** The first candidate id that exists in the tree (candidates run deepest first). */
export function firstExisting(root: TreeNode, candidates: string[]): string | null {
  for (const c of candidates) if (findNode(root, c)) return c;
  return null;
}
/** Ids of rows to show for a search text: matches plus their ancestors; null means "show all". */
export function filterIds(root: TreeNode, q: string): Set<string> | null {
  const s = q.trim().toLowerCase();
  if (!s) return null;
  const keep = new Set<string>();
  walk(root, (n, parents) => {
    if (n.name.toLowerCase().includes(s)) {
      keep.add(n.id);
      for (const p of parents) keep.add(p.id);
    }
  });
  return keep;
}
