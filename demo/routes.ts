/**
 * Shipping routes for the World map's Physical view. Pure data and maths (no three.js), so it is unit tested.
 *
 * Four modes follow real physical geography:
 *  - road: trucks on overland polylines
 *  - rail: real rail corridors between real hubs (Pilbara and Sishen ore lines, Thai/Lao rail, China-Europe rail)
 *  - sea:  a hand-made sea-lane waypoint graph through real ports and chokepoints, routed with Dijkstra
 *  - air:  great-circle arcs at altitude between real airports
 * Coordinates are public geographic facts (ports, airports, rail hubs); the lane graph is hand-made for this demo.
 */
export type LL = [number, number]; // lon, lat in degrees
export type Mode = 'road' | 'sea' | 'rail' | 'air';
export const MODES: Mode[] = ['road', 'sea', 'rail', 'air'];
export const MODE_NAME: Record<Mode, string> = {
  road: 'Road',
  sea: 'Sea',
  rail: 'Rail',
  air: 'Air',
};

const D2R = Math.PI / 180;
const EARTH_KM = 6371;
const vec = ([lon, lat]: LL): [number, number, number] => {
  const c = Math.cos(lat * D2R);
  return [c * Math.sin(lon * D2R), Math.sin(lat * D2R), c * Math.cos(lon * D2R)];
};
const unvec = (v: [number, number, number]): LL => [
  Math.atan2(v[0], v[2]) / D2R,
  Math.asin(Math.max(-1, Math.min(1, v[1] / Math.hypot(...v)))) / D2R,
];
/** Great-circle angle in radians. */
export function gcAngle(a: LL, b: LL) {
  const p = vec(a),
    q = vec(b);
  const d = p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const c = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  return Math.atan2(Math.hypot(...c), d);
}
export const gcKm = (a: LL, b: LL) => gcAngle(a, b) * EARTH_KM;
/** Points along the great circle from a to b, at most stepDeg apart, both ends included. */
export function gcPoints(a: LL, b: LL, stepDeg: number): LL[] {
  const w = gcAngle(a, b);
  const n = Math.max(1, Math.ceil(w / D2R / stepDeg));
  const p = vec(a),
    q = vec(b);
  const out: LL[] = [];
  const s = Math.sin(w);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (s < 1e-9) {
      out.push(a);
      continue;
    }
    const k0 = Math.sin((1 - t) * w) / s,
      k1 = Math.sin(t * w) / s;
    out.push(unvec([k0 * p[0] + k1 * q[0], k0 * p[1] + k1 * q[1], k0 * p[2] + k1 * q[2]]));
  }
  return out;
}
/** A polyline through the given points, joined by great circles. */
export function polyline(pts: LL[], stepDeg: number): LL[] {
  const out: LL[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const seg = gcPoints(pts[i], pts[i + 1], stepDeg);
    out.push(...(i ? seg.slice(1) : seg));
  }
  return out;
}
export const lengthKm = (pts: LL[]) => {
  let s = 0;
  for (let i = 0; i + 1 < pts.length; i++) s += gcKm(pts[i], pts[i + 1]);
  return s;
};

// ---------------------------------------------------------------- places and hubs
export type Place = { name: string; lon: number; lat: number };
/** The demo's factories, suppliers and markets (the world graph's nodes). */
export const PLACES: Record<string, Place> = {
  f1: { name: 'First Light', lon: 100.5, lat: 13.75 }, // Bangkok
  f2: { name: 'Gearworks', lon: 135.5, lat: 34.7 }, // Osaka
  s1: { name: 'Pilbara ore', lon: 119.75, lat: -23.35 }, // Newman, Western Australia
  s2: { name: 'Sishen ore', lon: 23.0, lat: -27.75 }, // Sishen, South Africa
  c1: { name: 'Frame buyer', lon: 4.48, lat: 51.92 }, // Rotterdam
  c2: { name: 'Gear buyer', lon: -118.2, lat: 34.0 }, // Los Angeles
  c3: { name: 'Duisburg buyer', lon: 6.76, lat: 51.43 },
  c4: { name: 'Harbour buyer', lon: -74.1, lat: 40.8 }, // New York harbour (Meadowlands)
};

export type HubType = 'port' | 'airport' | 'rail' | 'city';
export type Hub = {
  id: string;
  name: string;
  type: HubType;
  lon: number;
  lat: number;
  harbourKm?: number;
};
const H = (
  id: string,
  name: string,
  type: HubType,
  lon: number,
  lat: number,
  harbourKm?: number,
): Hub => ({ id, name, type, lon, lat, harbourKm });
export const HUBS: Hub[] = [
  // ports (harbourKm: radius where fjord, bay and river approaches are finer than the map data)
  H('port_hedland', 'Port Hedland', 'port', 118.58, -20.31, 60),
  H('saldanha', 'Saldanha Bay', 'port', 17.95, -33.02, 80),
  H('laem_chabang', 'Laem Chabang', 'port', 100.88, 13.08, 70),
  H('osaka_port', 'Osaka', 'port', 135.41, 34.61, 170),
  H('rotterdam', 'Rotterdam', 'port', 4.02, 51.96, 60),
  H('newark', 'Port Newark', 'port', -74.15, 40.68, 110),
  // airports
  H('kix', 'Kansai Airport', 'airport', 135.24, 34.43),
  H('lax', 'Los Angeles Airport', 'airport', -118.41, 33.94),
  // rail hubs
  H('newman', 'Newman', 'rail', 119.75, -23.35),
  H('sishen', 'Sishen', 'rail', 23.0, -27.75),
  H('bangkok', 'Bangkok', 'rail', 100.52, 13.74),
  H('nong_khai', 'Nong Khai', 'rail', 102.74, 17.88),
  H('vientiane', 'Vientiane', 'rail', 102.63, 17.93),
  H('luang_prabang', 'Luang Prabang', 'rail', 102.14, 19.89),
  H('boten', 'Boten', 'rail', 101.68, 21.17),
  H('kunming', 'Kunming', 'rail', 102.72, 25.04),
  H('chengdu', 'Chengdu', 'rail', 104.07, 30.67),
  H('xian', "Xi'an", 'rail', 108.94, 34.27),
  H('lanzhou', 'Lanzhou', 'rail', 103.83, 36.06),
  H('urumqi', 'Urumqi', 'rail', 87.6, 43.83),
  H('dostyk', 'Dostyk', 'rail', 82.57, 45.18),
  H('astana', 'Astana', 'rail', 71.43, 51.13),
  H('moscow', 'Moscow', 'rail', 37.62, 55.75),
  H('brest', 'Brest', 'rail', 23.66, 52.1),
];
export const hubById = (id: string): { name: string; lon: number; lat: number } =>
  PLACES[id] ?? HUBS.find((h) => h.id === id)!;
const at = (id: string): LL => {
  const h = hubById(id);
  return [h.lon, h.lat];
};

// ---------------------------------------------------------------- sea-lane graph
/** Waypoints are open water. A name marks a chokepoint that the route sheet lists. */
const WP: Record<string, [number, number, string?]> = {
  // South Africa and the Cape
  sa1: [16.9, -33.1],
  sa2: [17.2, -35.8, 'Cape of Good Hope'],
  sa3: [20.5, -36.6, 'Cape of Good Hope'],
  sa4: [26.0, -36.0],
  sa5: [31.5, -34.0],
  sa6: [38.0, -33.5],
  mad_s: [47.0, -29.5],
  io_a: [52.0, -29.5],
  io_b: [62.0, -26.0],
  io_c: [66.0, -18.0],
  io_d: [68.0, -9.0],
  io_e: [69.5, -3.5],
  io_f: [73.5, -2.8],
  eq_a: [76.5, -1.0],
  // Arabian Sea, India, Bay of Bengal
  ar_a: [60.0, 12.0],
  ar_b: [66.0, 9.5],
  eight: [73.0, 7.7],
  ind_s: [77.8, 6.6],
  sl_s: [80.6, 5.0],
  bb_s: [86.0, 5.0],
  bb_e: [92.0, 4.8],
  aceh_w: [94.5, 6.2],
  aceh_n: [96.0, 6.5],
  and_s: [97.4, 6.2],
  // Malacca and Singapore
  mal_a: [98.5, 5.7, 'Malacca Strait'],
  mal_1: [99.8, 4.2, 'Malacca Strait'],
  mal_2: [100.8, 2.9, 'Malacca Strait'],
  mal_3: [102.0, 2.2, 'Malacca Strait'],
  sing_w: [103.4, 1.15, 'Singapore Strait'],
  sing_e: [104.4, 1.2, 'Singapore Strait'],
  // South China Sea, Gulf of Thailand
  scs_a: [105.4, 2.8],
  scs_b: [105.2, 6.0],
  gulf_a: [103.3, 8.3],
  gulf_b: [101.6, 10.9],
  gulf_c: [101.2, 11.9],
  lc_a: [100.75, 12.8],
  scs_c: [108.5, 9.0],
  scs_d: [111.5, 12.5],
  scs_e: [116.0, 16.5],
  scs_f: [119.0, 19.5],
  bashi: [120.8, 21.2, 'Luzon Strait'],
  bashi_e: [122.3, 21.6],
  // Philippine Sea, Japan
  ps_a: [124.0, 22.8],
  ps_b: [128.5, 24.5],
  ps_c: [132.5, 28.8],
  ps_d: [134.3, 32.0],
  osk_a: [135.0, 33.4],
  jp_e1: [138.0, 31.2],
  jp_e2: [140.6, 29.2],
  // North Pacific to Panama
  np_a: [146.0, 29.0],
  np_b: [160.0, 30.5],
  np_c: [172.0, 32.0],
  np_d: [-175.0, 31.5],
  np_e: [-165.0, 29.0],
  np_f: [-152.0, 24.5],
  np_g: [-138.0, 17.5],
  np_h: [-120.0, 11.5],
  np_i: [-105.0, 8.0],
  np_j: [-92.0, 7.5],
  np_k: [-84.5, 7.2],
  np_l: [-81.2, 6.0],
  np_m: [-79.6, 6.9],
  pan_p: [-79.7, 8.0],
  pan_balboa: [-79.56, 8.88, 'Panama Canal'],
  pan_colon: [-79.92, 9.36, 'Panama Canal'],
  car_a: [-79.95, 10.0],
  car_b: [-77.0, 13.0],
  car_c: [-75.0, 17.0],
  car_d: [-75.3, 19.0],
  windward: [-73.75, 20.0, 'Windward Passage'],
  atl_a: [-72.2, 20.9],
  atl_b: [-70.5, 21.0],
  atl_c: [-68.0, 23.0],
  atl_d: [-70.0, 28.0],
  atl_e: [-72.5, 33.5],
  atl_f: [-72.5, 38.0],
  ny_a: [-73.6, 40.3],
  // Red Sea, Suez, Mediterranean
  aden_a: [44.2, 12.2],
  aden_b: [47.5, 12.0],
  aden_c: [53.5, 14.0],
  bab: [43.25, 12.65, 'Bab-el-Mandeb'],
  red_s: [41.9, 14.2],
  red_a: [41.3, 16.0],
  red_b: [38.8, 20.0],
  red_c: [36.7, 24.0],
  red_n: [34.7, 26.8],
  gulf_s2: [33.7, 27.8, 'Suez Canal'],
  gulf_s1: [33.0, 28.9, 'Suez Canal'],
  suez: [32.55, 29.93, 'Suez Canal'],
  said: [32.33, 31.27, 'Suez Canal'],
  med_e: [31.5, 32.2],
  med_d: [29.5, 32.8],
  med_c: [25.0, 33.8],
  med_b: [22.0, 34.6],
  med_a: [18.0, 35.3],
  malta_s: [15.5, 35.2],
  sic_a: [13.5, 35.6],
  sic_b: [12.6, 37.0],
  sic_c: [11.3, 37.65],
  med_w3: [8.0, 38.3],
  med_w2: [4.5, 38.0],
  med_w1: [1.5, 37.4],
  alg: [-1.0, 36.3],
  alb: [-3.5, 36.2],
  gib: [-5.6, 35.95, 'Strait of Gibraltar'],
  gib_w: [-6.9, 35.8],
  // Atlantic Europe
  sv: [-10.2, 36.6],
  pt_a: [-10.5, 38.5],
  pt_b: [-10.2, 41.0],
  fin: [-10.5, 43.2],
  biscay: [-8.0, 47.0],
  ch_w: [-5.5, 49.2],
  ch_m: [-1.8, 50.15],
  ch_e: [0.2, 50.1],
  dover: [1.6, 51.05, 'Dover Strait'],
  ns_a: [2.6, 51.5],
  rtm_a: [3.3, 51.9],
  // West Africa (for routes that avoid Suez)
  af_a: [-12.5, 32.5],
  af_b: [-20.0, 28.0],
  af_c: [-20.0, 21.0],
  af_d: [-20.5, 14.0],
  af_e: [-18.0, 6.5],
  af_f: [-8.0, 0.0],
  af_g: [0.0, -14.0],
  af_h: [7.0, -27.0],
  // Australia and the Java Sea
  ph_a: [118.2, -19.6],
  ph_b: [116.0, -14.0],
  lomb_s: [115.7, -9.7],
  lombok: [115.75, -8.6, 'Lombok Strait'],
  lomb_n: [115.9, -7.6],
  java_e: [116.5, -5.5],
  java_w: [110.5, -4.2],
  karim: [109.2, -2.8, 'Karimata Strait'],
  kar_n: [108.2, -1.6],
};
/** Short channels the 1:50m land polygons cannot resolve: the lane is real open water or a canal. */
const NARROW = new Set([
  'gib|gib_w',
  'gib|alb',
  'bab|red_s',
  'bab|aden_a',
  'suez|said',
  'suez|gulf_s1',
  'gulf_s1|gulf_s2',
  'gulf_s2|red_n',
  'pan_balboa|pan_colon',
  'sing_w|sing_e',
  'lombok|lomb_s',
  'lombok|lomb_n',
  'dover|ns_a',
  'dover|ch_e',
]);
const CHAINS: string[][] = [
  // South Africa, Indian Ocean, Bay of Bengal, Malacca, Singapore
  [
    'sa1',
    'sa2',
    'sa3',
    'sa4',
    'sa5',
    'sa6',
    'mad_s',
    'io_a',
    'io_b',
    'io_c',
    'io_d',
    'io_e',
    'io_f',
    'eq_a',
    'sl_s',
  ],
  [
    'ar_a',
    'ar_b',
    'eight',
    'ind_s',
    'sl_s',
    'bb_s',
    'bb_e',
    'aceh_w',
    'aceh_n',
    'and_s',
    'mal_a',
    'mal_1',
    'mal_2',
    'mal_3',
    'sing_w',
    'sing_e',
    'scs_a',
  ],
  // Gulf of Thailand and the South China Sea to Japan
  ['scs_a', 'scs_b', 'gulf_a', 'gulf_b', 'gulf_c', 'lc_a'],
  [
    'scs_b',
    'scs_c',
    'scs_d',
    'scs_e',
    'scs_f',
    'bashi',
    'bashi_e',
    'ps_a',
    'ps_b',
    'ps_c',
    'ps_d',
    'osk_a',
  ],
  // Japan to Panama and New York
  [
    'ps_d',
    'jp_e1',
    'jp_e2',
    'np_a',
    'np_b',
    'np_c',
    'np_d',
    'np_e',
    'np_f',
    'np_g',
    'np_h',
    'np_i',
    'np_j',
    'np_k',
    'np_l',
    'np_m',
    'pan_p',
    'pan_balboa',
    'pan_colon',
    'car_a',
    'car_b',
    'car_c',
    'car_d',
    'windward',
    'atl_a',
    'atl_b',
    'atl_c',
    'atl_d',
    'atl_e',
    'atl_f',
    'ny_a',
  ],
  // Arabian Sea, Gulf of Aden, Red Sea, Suez, Mediterranean, Gibraltar, Atlantic, Channel, North Sea
  [
    'ar_a',
    'aden_c',
    'aden_b',
    'aden_a',
    'bab',
    'red_s',
    'red_a',
    'red_b',
    'red_c',
    'red_n',
    'gulf_s2',
    'gulf_s1',
    'suez',
    'said',
    'med_e',
    'med_d',
    'med_c',
    'med_b',
    'med_a',
    'malta_s',
    'sic_a',
    'sic_b',
    'sic_c',
    'med_w3',
    'med_w2',
    'med_w1',
    'alg',
    'alb',
    'gib',
    'gib_w',
    'sv',
    'pt_a',
    'pt_b',
    'fin',
    'biscay',
    'ch_w',
    'ch_m',
    'ch_e',
    'dover',
    'ns_a',
    'rtm_a',
  ],
  // West Africa to the Cape (the route when Suez is avoided)
  ['sv', 'af_a', 'af_b', 'af_c', 'af_d', 'af_e', 'af_f', 'af_g', 'af_h', 'sa2'],
  // Australia to the Java Sea and Singapore
  ['ph_a', 'ph_b', 'lomb_s', 'lombok', 'lomb_n', 'java_e', 'java_w', 'karim', 'kar_n', 'scs_a'],
];
/** Port to the lane graph (access waypoint). */
const ACCESS: Record<string, string> = {
  port_hedland: 'ph_a',
  saldanha: 'sa1',
  laem_chabang: 'lc_a',
  osaka_port: 'osk_a',
  rotterdam: 'rtm_a',
  newark: 'ny_a',
};

export type LaneEdge = { a: string; b: string; km: number; narrow: boolean; tag?: string };
const wpLL = (id: string): LL => [WP[id][0], WP[id][1]];
export const nodeLL = (id: string): LL => (WP[id] ? wpLL(id) : at(id));
export const LANES: LaneEdge[] = [];
for (const ch of CHAINS)
  for (let i = 0; i + 1 < ch.length; i++) {
    const [a, b] = [ch[i], ch[i + 1]];
    if (!WP[a] || !WP[b]) throw new Error('unknown waypoint in lane ' + a + '-' + b);
    LANES.push({
      a,
      b,
      km: gcKm(wpLL(a), wpLL(b)),
      narrow: NARROW.has(a + '|' + b) || NARROW.has(b + '|' + a),
    });
  }
for (const [port, wp] of Object.entries(ACCESS))
  LANES.push({ a: port, b: wp, km: gcKm(at(port), wpLL(wp)), narrow: false });
/** Lane edges that may cross the simplified land polygons (canals and straits narrower than the map data). */
export const narrowLanes = () => LANES.filter((l) => l.narrow);
export const laneEdgeKey = (l: LaneEdge) => l.a + '|' + l.b;
// Alternative routes: edges tagged as the Suez lane can be avoided.
const SUEZ = new Set(['gulf_s2', 'gulf_s1', 'suez', 'said', 'red_n']);
for (const l of LANES) if (SUEZ.has(l.a) && SUEZ.has(l.b)) l.tag = 'suez';

export type SeaRoute = { nodes: string[]; pts: LL[]; km: number; via: string[] };
/** Dijkstra over the lane graph between two ports. */
export function seaRoute(fromPort: string, toPort: string, avoid: string[] = []): SeaRoute {
  const adj = new Map<string, { to: string; km: number }[]>();
  for (const l of LANES) {
    if (l.tag && avoid.includes(l.tag)) continue;
    if (!adj.has(l.a)) adj.set(l.a, []);
    if (!adj.has(l.b)) adj.set(l.b, []);
    adj.get(l.a)!.push({ to: l.b, km: l.km });
    adj.get(l.b)!.push({ to: l.a, km: l.km });
  }
  const dist = new Map<string, number>([[fromPort, 0]]);
  const prev = new Map<string, string>();
  const todo = new Set<string>([fromPort]);
  while (todo.size) {
    let u = '';
    let best = Infinity;
    for (const n of todo) if (dist.get(n)! < best) ((best = dist.get(n)!), (u = n));
    todo.delete(u);
    if (u === toPort) break;
    for (const e of adj.get(u) ?? []) {
      const nd = best + e.km;
      if (nd < (dist.get(e.to) ?? Infinity)) {
        dist.set(e.to, nd);
        prev.set(e.to, u);
        todo.add(e.to);
      }
    }
  }
  if (!dist.has(toPort)) throw new Error('no sea route ' + fromPort + ' -> ' + toPort);
  const nodes = [toPort];
  while (nodes[0] !== fromPort) nodes.unshift(prev.get(nodes[0])!);
  const via: string[] = [];
  for (const n of nodes) {
    const c = WP[n]?.[2];
    if (c && via.at(-1) !== c) via.push(c);
  }
  const ll = nodes.map(nodeLL);
  return { nodes, pts: polyline(ll, 1), km: dist.get(toPort)!, via };
}

// ---------------------------------------------------------------- routes per world edge
export type Leg = {
  mode: Mode;
  from: string;
  to: string;
  pts: LL[];
  km: number;
  via: string[];
  narrow?: boolean;
};
/** Consecutive legs of one mode, merged: what the globe draws and what a tap on the line reports. */
export type Segment = { mode: Mode; pts: LL[]; km: number; via: string[]; hubs: string[] };
export type EdgeRoute = {
  segs: Segment[];
  id: string;
  legs: Leg[];
  hubs: string[]; // hub ids in order
  modes: Mode[]; // modes in order of use, repeats removed
  via: string[];
  km: number;
};
type Step = { mode: Mode; to: string; via?: LL[]; avoid?: string[] };
const PLAN: Record<string, { start: string; steps: Step[] }> = {
  // Pilbara ore: Newman -> Port Hedland by rail, sea to Laem Chabang, truck to Bangkok.
  's1-f1': {
    start: 's1',
    steps: [
      {
        mode: 'rail',
        to: 'port_hedland',
        via: [
          [119.3, -22.0],
          [118.9, -21.0],
        ],
      },
      { mode: 'sea', to: 'laem_chabang' },
      { mode: 'road', to: 'f1', via: [[100.98, 13.36]] },
    ],
  },
  // Sishen ore: Sishen-Saldanha rail line, round the Cape and through Malacca, truck to Bangkok.
  's2-f1': {
    start: 's2',
    steps: [
      {
        mode: 'rail',
        to: 'saldanha',
        via: [
          [23.07, -28.33],
          [21.15, -29.35],
          [19.44, -30.95],
        ],
      },
      { mode: 'sea', to: 'laem_chabang' },
      { mode: 'road', to: 'f1', via: [[100.98, 13.36]] },
    ],
  },
  // Frames to Rotterdam: Laem Chabang, Malacca, Bab-el-Mandeb, Suez, Gibraltar, the Channel.
  'f1-c1': {
    start: 'f1',
    steps: [
      { mode: 'road', to: 'laem_chabang', via: [[100.98, 13.36]] },
      { mode: 'sea', to: 'rotterdam' },
      { mode: 'road', to: 'c1' },
    ],
  },
  // Transport link Bangkok -> Osaka by sea.
  'f1-f2': {
    start: 'f1',
    steps: [
      { mode: 'road', to: 'laem_chabang', via: [[100.98, 13.36]] },
      { mode: 'sea', to: 'osaka_port' },
      { mode: 'road', to: 'f2' },
    ],
  },
  // Gears to Los Angeles by air from Kansai.
  'f2-c2': {
    start: 'f2',
    steps: [
      { mode: 'road', to: 'kix' },
      { mode: 'air', to: 'lax' },
      { mode: 'road', to: 'c2' },
    ],
  },
  // Frames to Duisburg by rail: Thai/Lao rail, China-Laos railway, China-Europe corridor via Kazakhstan, Russia, Belarus, Poland.
  'f1-c3': {
    start: 'f1',
    steps: [
      {
        mode: 'rail',
        to: 'nong_khai',
        via: [
          [100.9, 14.35],
          [102.1, 14.97],
          [102.8, 16.4],
        ],
      },
      { mode: 'rail', to: 'vientiane' },
      { mode: 'rail', to: 'luang_prabang', via: [[102.45, 18.9]] },
      { mode: 'rail', to: 'boten', via: [[101.98, 20.69]] },
      {
        mode: 'rail',
        to: 'kunming',
        via: [
          [100.97, 22.78],
          [102.55, 24.35],
        ],
      },
      {
        mode: 'rail',
        to: 'chengdu',
        via: [
          [103.7, 27.3],
          [104.64, 28.77],
        ],
      },
      { mode: 'rail', to: 'xian', via: [[107.2, 34.36]] },
      { mode: 'rail', to: 'lanzhou' },
      {
        mode: 'rail',
        to: 'urumqi',
        via: [
          [102.64, 37.93],
          [100.45, 38.93],
          [98.5, 39.73],
          [93.5, 42.8],
        ],
      },
      { mode: 'rail', to: 'dostyk' },
      {
        mode: 'rail',
        to: 'astana',
        via: [
          [79.0, 46.98],
          [73.1, 49.8],
        ],
      },
      {
        mode: 'rail',
        to: 'moscow',
        via: [
          [63.6, 53.2],
          [61.4, 55.2],
          [56.0, 54.7],
          [50.1, 53.2],
          [39.7, 54.6],
        ],
      },
      {
        mode: 'rail',
        to: 'brest',
        via: [
          [32.05, 54.78],
          [27.56, 53.9],
        ],
      },
      {
        mode: 'rail',
        to: 'c3',
        via: [
          [21.0, 52.2],
          [16.9, 52.4],
          [13.4, 52.5],
          [9.7, 52.37],
        ],
      },
    ],
  },
  // Gears to New York by sea through the Panama Canal.
  'f2-c4': {
    start: 'f2',
    steps: [
      { mode: 'road', to: 'osaka_port' },
      { mode: 'sea', to: 'newark' },
      { mode: 'road', to: 'c4' },
    ],
  },
};

const AIR_STEP_DEG = 1;
/** Air arcs: great circle in lon/lat; the renderer lifts them to altitude. */
function buildRoute(id: string): EdgeRoute {
  const plan = PLAN[id];
  const legs: Leg[] = [];
  let cur = plan.start;
  for (const st of plan.steps) {
    let pts: LL[],
      km: number,
      via: string[] = [];
    let narrow = false;
    if (st.mode === 'sea') {
      const r = seaRoute(cur, st.to, st.avoid);
      pts = r.pts;
      km = r.km;
      via = r.via;
      narrow = true;
    } else {
      const wps: LL[] = [at(cur), ...(st.via ?? []), at(st.to)];
      pts = polyline(wps, st.mode === 'air' ? AIR_STEP_DEG : 0.5);
      km = lengthKm(pts);
    }
    legs.push({ mode: st.mode, from: cur, to: st.to, pts, km, via, narrow });
    cur = st.to;
  }
  const modes: Mode[] = [];
  for (const l of legs) if (modes.at(-1) !== l.mode) modes.push(l.mode);
  const via = legs.flatMap((l) => l.via);
  const segs: Segment[] = [];
  for (const l of legs) {
    const last = segs.at(-1);
    if (last && last.mode === l.mode) {
      last.pts = last.pts.concat(l.pts.slice(1));
      last.km += l.km;
      last.via.push(...l.via.filter((v) => !last.via.includes(v)));
      last.hubs.push(l.to);
    } else
      segs.push({
        mode: l.mode,
        pts: l.pts.slice(),
        km: l.km,
        via: l.via.slice(),
        hubs: [l.from, l.to],
      });
  }
  return {
    id,
    segs,
    legs,
    hubs: [plan.start, ...legs.map((l) => l.to)],
    modes,
    via,
    km: legs.reduce((s, l) => s + l.km, 0),
  };
}
export const EDGE_ROUTES: Record<string, EdgeRoute> = Object.fromEntries(
  Object.keys(PLAN).map((id) => [id, buildRoute(id)]),
);
export const routeFor = (from: string, to: string) => EDGE_ROUTES[from + '-' + to];
/** Hubs worth marking on the globe (ports, airports, rail stations; not the factories themselves). */
export const usedHubs = () => {
  const ids = new Set<string>();
  for (const r of Object.values(EDGE_ROUTES))
    for (const h of r.hubs) if (HUBS.some((x) => x.id === h)) ids.add(h);
  return HUBS.filter((h) => ids.has(h.id));
};
