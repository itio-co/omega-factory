import type { SiteIn } from './hierarchy';
import { DEFAULT_MODEL } from '../../../game/model/default';
import type { Model } from '../../../game/model/load';

/** World sites and flows for the globe, read from the YAML model (demo/data/world.yaml). */
export type NodeDef = {
  id: string;
  place: SiteIn['place'];
  things?: number;
  /** A place kind id (world.placeKinds in the packs). */
  type: string;
  name: string;
  lon: number;
  lat: number;
  rows: [string, string][];
  note: string;
};
/** A flow between sites. res is the cargo id (its theme colour role comes from the cargo). */
export type EdgeDef = {
  from: string;
  to: string;
  res: string;
  vol: number;
  root: 'matter' | 'energy' | 'information';
  color: string;
};

export let NODES: NodeDef[] = [];
/** Matter flows (goods). */
export let EDGES: EdgeDef[] = [];
/** Information flows (payments, orders) that run back against the goods. */
export let INFO_EDGES: EdgeDef[] = [];
export function setWorld(m: Model) {
  NODES = m.world.sites.map((s) => ({
    id: s.id,
    place: s.place,
    type: s.type,
    name: s.name,
    lon: s.lon,
    lat: s.lat,
    rows: Object.entries(s.rows),
    note: s.note,
  }));
  const all = m.world.flows.map((f) => {
    const c = m.cargo.find((x) => x.id === f.cargo)!;
    return {
      from: f.from,
      to: f.to,
      res: f.cargo,
      vol: f.rate,
      root: m.kinds.get(c.kind)!.root,
      color: c.color ?? 'a1',
    };
  });
  EDGES = all.filter((e) => e.root === 'matter');
  INFO_EDGES = all.filter((e) => e.root === 'information');
}
setWorld(DEFAULT_MODEL);
