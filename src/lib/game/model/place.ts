/**
 * Place View and Floor Plan View (placeholder types, design: docs/adr/0001-runtime-information.md). Nothing runs yet.
 * World map -> Place View (the Plot: buildings, yards, docks, paths between buildings) -> Floor Plan View (one
 * building level: rooms, zones, racks, lines, machines, indoor paths). The two are separate views. Layouts are YAML content; the engine will hold only generic collision, capacity and pathfinding rules.
 */
export type GridPos = { x: number; z: number };
/** The site plot: its fence is the System boundary of the Place. */
export type Plot = {
  place: string;
  fence: GridPos[];
  buildings: { id: string; kind: string; at: GridPos; size: GridPos; levels: number }[];
  /** Yards, parking, docks. */
  areas: { id: string; kind: string; rect: [GridPos, GridPos] }[];
};
/** One floor of one building: rooms, zones, racks, lines and machines snapped to a grid. */
export type FloorPlan = {
  building: string;
  level: number;
  cell: number;
  items: { id: string; kind: string; at: GridPos; size?: GridPos; component?: string }[];
};
export type PathKind = 'pedestrian' | 'vehicle' | 'forklift' | 'conveyor';
/** A path with width, direction and capacity; intersections can become bottlenecks. */
export type SitePath = {
  id: string;
  kind: PathKind;
  points: GridPos[];
  width: number;
  oneWay: boolean;
  /** Units per second it can carry (people, vehicles or items). */
  capacity: number;
};
/** People and vehicles are statistical cohorts, not individual objects (shown individually only in Physical zoom, seeded). */
export type SiteCohort = {
  id: string;
  kind: 'people' | 'vehicle';
  /** Shift headcount or vehicle count (conserved integer). */
  count: number;
  /** Mean and variance of walking or driving rate, metres per second. */
  rate: { mean: number; variance: number };
  route: string[];
};
