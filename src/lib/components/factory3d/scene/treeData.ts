import { buildTree, type TreeNode, type TreeIn } from './hierarchy';
import { NODES, EDGES } from './worldData';
import { MACHINES, SECTIONS } from './layout';
import { EDGE_ROUTES, hubById } from './routes';

/** Tree input for the demo: the world sites and edges, the First Light board, and the real routes. */
export function demoTreeInput(): TreeIn {
  const by = (id: string) => NODES.find((n) => n.id === id)!;
  return {
    sites: NODES.map((n) => ({
      id: n.id,
      type: n.type,
      name: n.name,
      lon: n.lon,
      lat: n.lat,
      place: n.place,
      things: Number(n.rows.find((r) => r[0] === 'Things')?.[1] ?? 1),
    })),
    board: {
      siteId: 'f1',
      sections: SECTIONS.map((s) => ({ id: s.id, name: s.name })),
      components: MACHINES.map((m) => ({
        id: m.id,
        name: m.name,
        kind: m.kind,
        section: m.section,
        gate: m.gate,
      })),
    },
    routes: EDGES.filter((e) => EDGE_ROUTES[e.from + '-' + e.to]).map((e) => ({
      edge: e.from + '-' + e.to,
      name: by(e.from).name + ' → ' + by(e.to).name,
      segs: EDGE_ROUTES[e.from + '-' + e.to].segs.map((s) => ({
        mode: s.mode,
        hubs: s.hubs,
        km: s.km,
        via: s.via,
      })),
    })),
    hubName: (id) => hubById(id).name,
  };
}
export const demoTree = (): TreeNode => buildTree(demoTreeInput());
