/**
 * Omega YAML model, version 1. One schema for every file: a document may hold any of the top-level sections
 * (flowKinds, cargo, externals, systems, factory, world); the loader merges documents section by section.
 * Locked: exactly three root flow kinds, matter, energy and information. Everything else is a subtype.
 */
import { z } from 'zod';
import { TIME_LEVEL_IDS } from './time';
import {
  CARRIERS,
  INFRA_KINDS,
  CONTAINER_IDS,
  ENERGY_FORMS,
  ENERGY_SOURCES,
  ENERGY_STORES,
  METER_IDS,
  PHASES,
} from './physics';

const id = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/i, 'use letters, digits, - or _');
const pair = z.tuple([z.number(), z.number()]);

export const ROOT_KINDS = ['matter', 'energy', 'information'] as const;
export type RootKind = (typeof ROOT_KINDS)[number];
export const CONSERVATION = ['mass', 'lossy', 'copy', 'ledger'] as const;

export type FlowKindIn = {
  id: string;
  name?: string;
  unit?: string;
  conservation?: (typeof CONSERVATION)[number];
  children?: FlowKindIn[];
};
export const FlowKind: z.ZodType<FlowKindIn> = z.lazy(() =>
  z
    .object({
      id,
      name: z.string().optional(),
      unit: z.string().optional(),
      conservation: z.enum(CONSERVATION).optional(),
      children: z.array(FlowKind).optional(),
    })
    .strict(),
);

const qty = z.union([z.string(), z.number()]);
/** How one item of a cargo looks on a belt in the 3D board (one low-poly model per shape). */
export const ITEM_SHAPES = ['chunk', 'slab', 'coil', 'board', 'crate'] as const;
export const Cargo = z
  .object({
    id,
    name: z.string(),
    kind: id,
    color: z.string().optional(),
    /** Matter only (required there): how it is counted and which containers can hold it. */
    phase: z.enum(PHASES).optional(),
    /** Item model on a belt: chunk (ore), slab (plate), coil (cable), board (circuit), crate. Default: chunk for
     * solid-bulk, else crate. */
    shape: z.enum(ITEM_SHAPES).optional(),
    /** Counting unit for flow rates of this cargo, e.g. pcs, t, m3, MW, USD. */
    unit: z.string().optional(),
    spec: z
      .object({
        dims: z
          .tuple([z.number().positive(), z.number().positive(), z.number().positive()])
          .optional(), // L x W x H, m
        volume: z.number().positive().optional(), // m3 per unit
        unitMass: z.number().positive().optional(), // kg per unit
        density: z.number().positive().optional(), // kg/m3 (bulk, liquid, gas at basis)
        basis: z
          .object({ pressure: z.number().positive(), temperature: z.number() })
          .strict()
          .optional(), // kPa, C (gas)
      })
      .strict()
      .optional(),
    packaging: z
      .array(z.object({ level: id, per: z.number().int().positive() }).strict())
      .optional(),
    lot: z.number().positive().optional(),
    moq: z.number().positive().optional(),
    hazmat: z.string().optional(),
    tempClass: z.enum(['ambient', 'chilled', 'frozen', 'hot', 'cryogenic']).optional(),
    pressureClass: z.enum(['atmospheric', 'low', 'high']).optional(),
    /** Chemical energy carried by a fuel (Matter), MJ/kg. */
    lhv: z.number().positive().optional(),
    /** No BOM yet: only its spec (size, phase, unit, price). Never requires a producer or a BOM. */
    opaque: z.boolean().optional(),
    /** Reference price per unit. */
    price: z.number().nonnegative().optional(),
    /** Energy only: the form it takes. */
    form: z.enum(ENERGY_FORMS).optional(),
    /** Information only: the medium it rides on (Landauer: information always has a carrier). */
    carrier: z.enum(CARRIERS).optional(),
  })
  .strict();

export const External = z.object({ id, name: z.string(), kinds: z.array(id).default([]) }).strict();

/**
 * The Void: everything outside the System boundary, both source and sink. Flows may come from or go to a Void
 * endpoint by id. Conservation is checked inside the System only; crossings count as imports and exports.
 */
export const VoidEndpoint = z
  .object({
    id,
    name: z.string().optional(),
    dir: z.enum(['in', 'out', 'both']).default('both'),
    /** Items it trades; '*' for anything. */
    items: z.array(z.string()).default(['*']),
    /** Price per unit paid when importing from the Void. */
    buy: z.number().nonnegative().optional(),
    /** Price per unit received when exporting to the Void. */
    sell: z.number().nonnegative().optional(),
    /** Cost per unit to dispose of waste into the Void. */
    dispose: z.number().nonnegative().optional(),
    /** Rate cap per item flow (units per second unless a unit is given, e.g. "2 t/h"). */
    cap: z.union([z.string(), z.number()]).optional(),
    /** Sandbox: unlimited and free. */
    free: z.boolean().optional(),
  })
  .strict();

export const Interface = z
  .object({
    at: z.string(),
    dir: z.enum(['in', 'out', 'both']),
    kinds: z.array(id).min(1),
    name: z.string().optional(),
  })
  .strict();
export const GRANULARITY = [
  'continent',
  'country',
  'region',
  'city',
  'site',
  'section',
  'component',
] as const;
export const System = z
  .object({
    id,
    name: z.string(),
    parent: id.optional(),
    boundary: z.array(z.string()).min(1),
    interfaces: z.array(Interface).default([]),
    scope: z
      .object({
        flowKinds: z.array(id).min(1),
        types: z.array(z.string()).optional(),
        agents: z.array(z.string()).optional(),
      })
      .strict(),
    granularity: z.enum(GRANULARITY).default('site'),
    /** Time level this system is normally viewed at (space level x time level). */
    timeScale: z.enum(TIME_LEVEL_IDS).optional(),
    kpis: z.array(z.string()).default([]),
    horizon: z.string().optional(),
    view: z.enum(['world', 'board']).default('world'),
  })
  .strict();

export const Section = z
  .object({
    id,
    name: z.string(),
    origin: pair,
    size: pair,
    cell: z.number().positive().default(1),
    elev: z.number().default(0),
    tint: z.enum(['planeA', 'planeB', 'planeC']).default('planeA'),
  })
  .strict();
/**
 * Interop data for a placed object (Floor Plan level), used only to export to other systems (OpenUSD / SimReady,
 * Isaac Sim, glTF, URDF, Asset Administration Shell). The engine stays statistical and never reads these fields.
 * All SI units; the factory's `stage` names the up axis.
 */
export const Interop = z
  .object({
    /** Stable id that survives renames (becomes the prim name / AAS id). */
    uid: z
      .string()
      .regex(/^[A-Za-z_][A-Za-z0-9_]*$/)
      .optional(),
    /** Semantic class: robot, conveyor, forklift, engine_block... */
    class: z.string().optional(),
    assets: z
      .object({
        usd: z.string().optional(),
        gltf: z.string().optional(),
        urdf: z.string().optional(),
      })
      .strict()
      .optional(),
    /** Position (m) and rotation quaternion (x, y, z, w) in the stage's up-axis frame. */
    pose: z
      .object({
        pos: z.tuple([z.number(), z.number(), z.number()]),
        rot: z.tuple([z.number(), z.number(), z.number(), z.number()]).default([0, 0, 0, 1]),
      })
      .strict()
      .optional(),
    physics: z
      .object({
        mass: z.number().positive().optional(),
        dims: z
          .tuple([z.number().positive(), z.number().positive(), z.number().positive()])
          .optional(),
        collision: z.enum(['box', 'sphere', 'capsule', 'convex', 'mesh']).optional(),
        joints: z
          .array(
            z
              .object({
                id,
                type: z.enum(['fixed', 'revolute', 'prismatic', 'spherical']),
                axis: z.tuple([z.number(), z.number(), z.number()]).optional(),
                limit: z.tuple([z.number(), z.number()]).optional(),
                maxSpeed: z.number().positive().optional(),
                maxForce: z.number().positive().optional(),
              })
              .strict(),
          )
          .optional(),
        maxSpeed: z.number().positive().optional(),
        maxForce: z.number().positive().optional(),
      })
      .strict()
      .optional(),
    /** Binds the object to our model: the process (a component id), its cycle time and a small state machine. */
    logic: z
      .object({
        morphism: z.string().optional(),
        cycleTime: qty.optional(),
        inputs: z.array(id).optional(),
        outputs: z.array(id).optional(),
        states: z.array(id).optional(),
        transitions: z.array(z.object({ from: id, to: id, on: z.string() }).strict()).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
/** Paths for forklifts, conveyors and people on the floor (grid cells), with width, direction and capacity. */
export const SitePathDef = z
  .object({
    id,
    kind: z.enum(['forklift', 'conveyor', 'pedestrian']),
    points: z.array(pair).min(2),
    width: z.number().positive(),
    oneWay: z.boolean().default(true),
    /** Units per second the path carries. */
    capacity: z.number().positive().optional(),
    /** Travel speed, m/s. */
    speed: z.number().positive().optional(),
    uid: z.string().optional(),
  })
  .strict();
export const MODEL_KINDS = [
  'import',
  'export',
  'storage',
  'buffer',
  'smelter',
  'press',
  'assembler',
  'power',
] as const;
export const Component = z
  .object({
    id,
    type: z.enum(['machine', 'storage', 'port', 'utility']),
    model: z.enum(MODEL_KINDS),
    name: z.string(),
    gate: z.enum(['inlet', 'outlet']).optional(),
    section: id.optional(),
    cell: pair,
    size: pair.default([2, 2]),
    rot: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).default(0),
    input: id.nullable().default(null),
    output: id.nullable().default(null),
    rate: z.string().default(''),
    stock: z
      .object({
        item: id,
        cap: z.number().positive(),
        slots: z.number().int().positive(),
        levels: z.number().int().positive(),
      })
      .strict()
      .optional(),
    /** Fan-in/fan-out behaviour: assembler (A+B->C), merger (same type adds), separator (main + by-products by ratio), splitter (same type by ratio). */
    node: z
      .enum([
        'assembler',
        'merger',
        'separator',
        'splitter',
        'melt',
        'freeze',
        'evaporate',
        'condense',
        'liquefy',
        'regasify',
        'combust',
        'pack',
        'unpack',
      ])
      .optional(),
    /** Container class: which matter phases it accepts (pallet, silo, tank, pipeline...). */
    container: z.enum(CONTAINER_IDS).optional(),
    /** Capacity as both a mass and a volume limit; the one that binds first wins. */
    capacity: z.object({ mass: qty.optional(), volume: qty.optional() }).strict().optional(),
    /** Ownership changes here; the quantity measured here drives the money flow. */
    custody: z.boolean().optional(),
    meter: z
      .object({
        kind: z.enum(METER_IDS),
        accuracy: z.number().min(0).max(0.5),
        calibrateDays: z.number().positive().optional(),
      })
      .strict()
      .optional(),
    /** Energy input the process needs (power), e.g. "1.4 MW". This is the E-input of its (M, E, I) bundle. */
    demand: qty.optional(),
    /** Characteristic time scale (belt: s, machine: min, plant: shift); coarser views average it into rates. */
    timeScale: z.enum(TIME_LEVEL_IDS).optional(),
    /** Declared lead time through this node, e.g. "2 h"; checked against Little's law with its stock and inflow. */
    leadTime: qty.optional(),
    /** Machines in this group (a lot of identical machines); a Scenario can override it. */
    count: z.number().int().positive().optional(),
    /** Time for one craft of one machine (capacity = count / cycleTime x output per craft). */
    cycleTime: qty.optional(),
    /** Energy roles. */
    source: z.enum(ENERGY_SOURCES).optional(),
    store: z.enum(ENERGY_STORES).optional(),
    efficiency: z.number().gt(0).max(1).optional(),
    /** Packaging levels for pack / unpack nodes. */
    pack: z.object({ from: id, to: id }).strict().optional(),
    /** Output share per target component (splitter/separator), summing to 1. */
    ratios: z.record(z.string(), z.number().min(0).max(1)).optional(),
    /** Energy loss factor (0..1) for energy nodes. */
    loss: z.number().min(0).max(1).optional(),
    tags: z.array(z.string()).optional(),
    /** Cost per cycle in credits (Flame Profiling, metric source cost). */
    cost: z.number().nonnegative().optional(),
    /** Element tasks of a station for the Yamazumi chart (stacked against takt time); analysis only. */
    tasks: z
      .array(
        z
          .object({
            id,
            kind: z.enum(['main', 'auxiliary', 'robot', 'walking']),
            time: qty,
            ergo: z.enum(['low', 'medium', 'high']).optional(),
          })
          .strict(),
      )
      .optional(),
    /** Optional export data (OpenUSD, glTF, URDF, AAS). Ignored by the engine. */
    interop: Interop.optional(),
    note: z.string().default(''),
  })
  .strict();
/** A dock on a machine where a belt starts (out) or ends (in). */
export const PortDef = z
  .object({
    id,
    dir: z.enum(['in', 'out']),
    /** The side of the footprint at rot 0 (turns with the machine). Omitted on wall ports: the gate cell. */
    side: z.enum(['north', 'east', 'south', 'west']).optional(),
    /** Where on the side, 0..1 clockwise around the footprint (north side west to east). */
    at: z.number().min(0).max(1).default(0.5),
    /** The cargo or flow kind the port takes (omitted: any). */
    kind: id.optional(),
    /** How many belts may share the port. */
    belts: z.number().int().positive().default(1),
  })
  .strict();
/** The ports of every machine of a model kind. */
export const MachineModel = z.object({ id: z.enum(MODEL_KINDS), ports: z.array(PortDef) }).strict();
export const BoardFlow = z
  .object({
    from: z.string(),
    to: z.string(),
    cargo: id,
    rate: z.number().nonnegative().optional(),
    path: z.array(pair).optional(),
    /** The output port of `from` the belt starts at (default: the free compatible one nearest the path start). */
    fromPort: id.optional(),
    /** The input port of `to` the belt ends at (default: the free compatible one nearest the path end). */
    toPort: id.optional(),
    /** Fixed waypoints the belt passes in order, routed orthogonally between them. */
    anchors: z.array(pair).optional(),
    /** Optional override of the derived Inner/Outer origin and destination (normally derived per System). */
    origin: z.enum(['inner', 'outer']).optional(),
    destination: z.enum(['inner', 'outer']).optional(),
  })
  .strict();
export const Factory = z
  .object({
    id,
    site: id,
    name: z.string(),
    interior: z.object({ x0: z.number(), x1: z.number(), z0: z.number(), z1: z.number() }).strict(),
    sections: z.array(Section).min(1),
    components: z.array(Component).min(2),
    flows: z.array(BoardFlow),
    chain: z.array(id).default([]),
    props: z.array(z.object({ section: id, cell: pair }).strict()).default([]),
    /** Export frame for interop data: explicit up axis and metres per grid cell. */
    /** Takt time of the line, e.g. "12 s": the line the Yamazumi chart compares station work against. */
    takt: qty.optional(),
    stage: z
      .object({ upAxis: z.enum(['Y', 'Z']), metersPerCell: z.number().positive().default(1) })
      .strict()
      .optional(),
    paths: z.array(SitePathDef).default([]),
  })
  .strict();

export const Place = z
  .object({
    continent: z.string(),
    cc: z.string(),
    country: z.string(),
    region: z.string(),
    city: z.string(),
  })
  .strict();
/**
 * A kind of Place, the leaf of the World map hierarchy (World, region, area, Place). Defined in YAML; `inside: board`
 * means selecting such a Place leaves the map and opens its inside view (the factory board).
 */
export const PlaceKind = z
  .object({
    id,
    name: z.string(),
    inside: z.enum(['board', 'none']).default('none'),
  })
  .strict();
/** The filters of a Scope, shared by every view: outside it, things collapse into one Outer node. */
export const ScopeDef = z
  .object({
    /** Place (site) ids; empty or missing = every place. */
    places: z.array(id).optional(),
    /** Building inside the Place (a Floor Plan is one building level). */
    building: id.optional(),
    /** Level of that building, from 1. */
    level: z.number().int().positive().optional(),
    /** System id whose boundary subtree is in scope. */
    system: id.optional(),
    /** Cargo ids. */
    products: z.array(id).optional(),
    /** Flow roots: matter, energy, information. */
    kinds: z.array(z.enum(ROOT_KINDS)).optional(),
    tags: z.array(z.string()).optional(),
    /** Time window in seconds of game time. */
    window: z
      .object({ from: z.number().min(0), to: z.number().positive() })
      .strict()
      .optional(),
  })
  .strict();
/**
 * A Scenario is a named YAML object: a scope (the filters), optional parameter overrides, and an optional view and
 * metric. With no overrides it is a saved view; with overrides it is a what-if you can compare. Packs ship them and
 * players save their own.
 */
export const Scenario = z
  .object({
    id,
    name: z.string().optional(),
    /** One short line shown on the Scenario page. */
    /** Key facts shown on the Scenario card, e.g. "Target 240/min". */
    facts: z.array(z.string()).optional(),
    description: z.string().optional(),
    /** Quests of this Scenario: its goals, in the Quest shape (id, title, description, objectives, reward). */
    quests: z
      .array(
        z
          .object({
            id,
            title: z.string(),
            description: z.string().optional(),
            reward: z.number().nonnegative().default(0),
            objectives: z.array(
              z.union([
                z
                  .object({
                    type: z.literal('metric'),
                    metric: z.enum(['throughput', 'count']),
                    component: id.optional(),
                    op: z.enum(['>=', '<=']).default('>='),
                    value: z.number(),
                    hold: qty.optional(),
                  })
                  .strict(),
                z.object({ type: z.literal('bottleneck'), stations: z.array(id).min(1) }).strict(),
              ]),
            ),
          })
          .strict(),
      )
      .optional(),
    scope: ScopeDef.optional(),
    /** Parameter overrides: set a field of a board component. */
    overrides: z
      .array(
        z
          .object({
            component: id,
            field: z.enum(['cost', 'demand', 'rate', 'leadTime', 'tags', 'count', 'cycleTime']),
            value: z.union([z.string(), z.number(), z.array(z.string())]),
          })
          .strict(),
      )
      .optional(),
    view: z.enum(['world', 'place', 'floor', 'flame']).optional(),
    /** A metric id (Flame Profiling). */
    metric: id.optional(),
    /** A YAML pack (relative URL) to load before applying this Scenario, e.g. packs/electronic-circuits.yaml. */
    pack: z.string().optional(),
    /** `game`: a playable Scenario that lives on exactly one Floor Plan (one Place, one building, one level). */
    kind: z.enum(['game', 'view']).optional(),
    /** The Floor Plan this Scenario is played on, as `<place>/<building>/<level>`. */
    floorPlan: z.string().optional(),
  })
  .strict();
/** A Flame Profiling metric: its name, unit and which generic source it sums (time, energy, cost or wip). */
export const Metric = z
  .object({
    id,
    name: z.string(),
    unit: z.string(),
    source: z.enum(['time', 'energy', 'cost', 'wip', 'utilization']),
    default: z.boolean().optional(),
  })
  .strict();
export const Site = z
  .object({
    id,
    tags: z.array(z.string()).optional(),
    /** A place kind id from world.placeKinds. */
    type: id,
    name: z.string(),
    lon: z.number().min(-180).max(180),
    lat: z.number().min(-90).max(90),
    place: Place,
    rows: z.record(z.string(), z.string()).default({}),
    note: z.string().default(''),
  })
  .strict();
export const WorldFlow = z
  .object({
    from: id,
    to: id,
    cargo: id,
    rate: z.number().nonnegative(),
    /** Information volume, e.g. "40 MB/s"; above the threshold it must route via infrastructure. */
    data: z.string().optional(),
    via: z.array(id).optional(),
    /** Optional override of the derived Inner/Outer origin and destination (normally derived per System). */
    origin: z.enum(['inner', 'outer']).optional(),
    destination: z.enum(['inner', 'outer']).optional(),
  })
  .strict();
export const Hub = z
  .object({
    id,
    name: z.string(),
    type: z.enum(['port', 'airport', 'rail', 'city']),
    lon: z.number(),
    lat: z.number(),
    harbourKm: z.number().optional(),
  })
  .strict();
export const Leg = z
  .object({
    mode: z.enum(['road', 'sea', 'rail', 'air', 'pipeline']),
    to: id,
    via: z.array(pair).optional(),
    avoid: z.array(z.string()).optional(),
  })
  .strict();
export const Route = z.object({ id: z.string(), from: id, legs: z.array(Leg).min(1) }).strict();
export const World = z
  .object({
    placeKinds: z.array(PlaceKind).default([]),
    sites: z.array(Site).min(1),
    flows: z.array(WorldFlow),
    hubs: z.array(Hub).default([]),
    routes: z.array(Route).default([]),
    /** Information infrastructure: data centres, cables, towers. Map node kinds like ports and power plants. */
    infra: z
      .array(
        z
          .object({
            id,
            name: z.string(),
            type: z.enum(INFRA_KINDS),
            lon: z.number(),
            lat: z.number(),
            bandwidth: z.string().optional(),
            storage: z.string().optional(),
            demand: z.string().optional(),
          })
          .strict(),
      )
      .default([]),
    /** Information below this rate costs ~0 to carry (default 1 MB/s). */
    infoThreshold: z.string().optional(),
  })
  .strict();

/** Information System (slice 6): a data-centre node opens into an IS board, a nested System like a factory board. */
export const IS_TYPES = [
  'client',
  'lb',
  'app',
  'cache',
  'db-primary',
  'db-replica',
  'queue',
  'cdn',
  'worker',
  'object-storage',
  'rate-limiter',
  'pubsub',
  'erp',
  'wms',
  'mes',
] as const;
export const InfoSystem = z
  .object({
    id,
    name: z.string(),
    /** The data-centre infra node it runs in (World map drill-down). */
    host: id,
    components: z
      .array(
        z
          .object({
            id,
            type: z.enum(IS_TYPES),
            cell: pair.optional(),
            replicas: z.number().int().positive().default(1),
            capacity: z.number().positive().optional(), // requests/s per replica
            latencyMs: z.number().nonnegative().optional(),
            hitRate: z.number().min(0).max(1).optional(), // cache / CDN
            costPerMonth: z.number().nonnegative().optional(),
            power: z.string().optional(), // E layer: every component draws power, e.g. "0.4 kW"
          })
          .strict(),
      )
      .min(1),
    /** Requests as Information flows. */
    links: z.array(
      z
        .object({
          from: id,
          to: id,
          qps: z.number().nonnegative().optional(),
          payload: z.string().optional(), // e.g. "4 kB"
          latencyMs: z.number().nonnegative().optional(),
          errorRate: z.number().min(0).max(1).optional(),
        })
        .strict(),
    ),
    goals: z
      .object({
        nines: z.number().min(1).max(9),
        budget: z.number().positive().optional(),
        peakRps: z.number().positive().optional(),
        p99Ms: z.number().positive().optional(),
      })
      .strict()
      .optional(),
    failures: z
      .array(
        z
          .object({
            component: id,
            kind: z.enum(['crash', 'slow', 'restart', 'partition']),
            at: z.string().optional(),
          })
          .strict(),
      )
      .default([]),
    /** ERP/WMS/MES control Information to factories and warehouses. The effect of an outage (degrade/stop) is
     * applied by a Game Logic rule; the information flow itself never changes the factory. */
    controls: z
      .array(
        z
          .object({ from: id, to: z.string(), effect: z.enum(['degrade', 'stop']).default('stop') })
          .strict(),
      )
      .default([]),
  })
  .strict();

export const Doc = z
  .object({
    omega: z.literal(1),
    flowKinds: z.array(FlowKind).optional(),
    /** Ports per machine model kind (where belts attach). */
    models: z.array(MachineModel).optional(),
    cargo: z.array(Cargo).optional(),
    externals: z.array(External).optional(),
    systems: z.array(System).optional(),
    factory: Factory.optional(),
    world: World.optional(),
    infoSystems: z.array(InfoSystem).optional(),
    scenarios: z.array(Scenario).optional(),
    metrics: z.array(Metric).optional(),
    void: z.array(VoidEndpoint).optional(),
    /** Product BOMs (multi-level explosion, where-used): built in slice 4; the schema accepts them now. */
    bom: z
      .array(
        z
          .object({
            product: id,
            makes: z.number().positive().default(1),
            parts: z.array(
              z
                .object({
                  item: id,
                  qty: z.number().positive(),
                  scrap: z.number().min(0).max(1).optional(),
                })
                .strict(),
            ),
            byproducts: z
              .array(z.object({ item: id, qty: z.number().positive() }).strict())
              .optional(),
            madeAt: z.string().optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();
export type DocT = z.infer<typeof Doc>;
export type PortT = z.infer<typeof PortDef>;
export type MachineModelT = z.infer<typeof MachineModel>;
export type FactoryT = z.infer<typeof Factory>;
export type WorldT = z.infer<typeof World>;
export type SystemT = z.infer<typeof System>;
export type CargoT = z.infer<typeof Cargo>;
export type ComponentT = z.infer<typeof Component>;
export type SiteT = z.infer<typeof Site>;
