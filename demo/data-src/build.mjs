// Builds the globe demo's static map data from Natural Earth (public domain).
// Usage: npm i --no-save mapshaper; node build.mjs <ne-dir> <out-dir>
import fs from 'node:fs';
import path from 'node:path';
import mapshaper from 'mapshaper';

const [NE, OUT] = [process.argv[2], process.argv[3]];
const CTRY_PCT = Number(process.env.CTRY_PCT ?? 12);
const REG_PCT = Number(process.env.REG_PCT ?? 6);
fs.mkdirSync(path.join(OUT, 'regions'), { recursive: true });

const run = async (cmd, input = {}) => mapshaper.applyCommands(cmd, input);
const geo = (o, k) => JSON.parse(o[k].toString());

// Thailand's six official regions (Royal Institute grouping) by ISO 3166-2 code.
const TH = {
  north: ['50', '51', '52', '53', '54', '55', '56', '57', '58'],
  northeast: [
    '30',
    '31',
    '32',
    '33',
    '34',
    '35',
    '36',
    '37',
    '38',
    '39',
    '40',
    '41',
    '42',
    '43',
    '44',
    '45',
    '46',
    '47',
    '48',
    '49',
  ],
  east: ['20', '21', '22', '23', '24', '25', '27'],
  west: ['63', '70', '71', '76', '77'],
  south: ['80', '81', '82', '83', '84', '85', '86', '90', '91', '92', '93', '94', '95', '96'],
};
const TH_NAMES = {
  north: ['Northern', 'ภาคเหนือ'],
  northeast: ['Northeastern', 'ภาคตะวันออกเฉียงเหนือ'],
  central: ['Central', 'ภาคกลาง'],
  east: ['Eastern', 'ภาคตะวันออก'],
  west: ['Western', 'ภาคตะวันตก'],
  south: ['Southern', 'ภาคใต้'],
};
const thRegion = (iso) => {
  const code = String(iso || '').split('-')[1];
  for (const [k, v] of Object.entries(TH)) if (v.includes(code)) return k;
  return 'central';
};

const Q = 100; // 0.01 degree units
const ring = (r) => {
  const out = [];
  let px = 0,
    py = 0;
  const pts = r.slice(0, -1); // drop closing point
  pts.forEach(([x, y], i) => {
    const ix = Math.round(x * Q),
      iy = Math.round(y * Q);
    out.push(i ? ix - px : ix, i ? iy - py : iy);
    px = ix;
    py = iy;
  });
  return out;
};
const polys = (g) => {
  if (!g) return [];
  const list =
    g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return list.map((p) => p.map(ring).filter((r) => r.length >= 6));
};
const write = (name, obj) => {
  const s = JSON.stringify(obj);
  fs.writeFileSync(path.join(OUT, name), s);
  return s.length;
};

// ---- countries (50m, simplified)
const co = await run(
  '-i ' +
    NE +
    '/ne_50m_admin_0_countries/ne_50m_admin_0_countries.shp -simplify visvalingam percentage=' +
    CTRY_PCT +
    '% keep-shapes -o format=geojson precision=0.01 c.json',
);
const cg = geo(co, 'c.json');
// ---- admin-1 (10m) -> regions
const a1 = await run(
  '-i ' +
    NE +
    '/ne_10m_admin_1_states_provinces/ne_10m_admin_1_states_provinces.shp -o format=geojson precision=0.0001 a.json',
);
const ag = geo(a1, 'a.json');
const byC = new Map();
for (const f of ag.features) {
  const a = f.properties.adm0_a3;
  if (!byC.has(a)) byC.set(a, []);
  byC.get(a).push(f);
}
const groupings = new Map(); // adm0 -> true when a region grouping exists
for (const [a, fs_] of byC) {
  const rs = new Set(fs_.map((f) => f.properties.region).filter(Boolean));
  groupings.set(a, a === 'THA' || (rs.size > 1 && fs_.every((f) => f.properties.region)));
}
for (const f of ag.features) {
  const p = f.properties,
    a = p.adm0_a3;
  if (a === 'THA') {
    const k = thRegion(p.iso_3166_2);
    p._key = a + '|' + k;
    p._name = TH_NAMES[k][0];
    p._th = TH_NAMES[k][1];
  } else if (groupings.get(a)) {
    p._key = a + '|' + p.region;
    p._name = p.region;
    p._th = '';
  } else {
    p._key = a + '|' + (p.adm1_code || p.name);
    p._name = p.name_en || p.name || '?';
    p._th = '';
  }
}
const ro = await run(
  '-i a.json -simplify visvalingam percentage=' +
    REG_PCT +
    '% keep-shapes -dissolve _key copy-fields=adm0_a3,_name,_th -o format=geojson precision=0.01 r.json',
  { 'a.json': JSON.stringify(ag) },
);
const rg = geo(ro, 'r.json');
const regsByC = new Map();
for (const f of rg.features) {
  const a = f.properties.adm0_a3;
  if (!regsByC.has(a)) regsByC.set(a, []);
  regsByC.get(a).push({
    n: f.properties._name,
    t: f.properties._th || undefined,
    g: groupings.get(a) ? 1 : 0,
    p: polys(f.geometry),
  });
}

const CONT = [
  'Africa',
  'Antarctica',
  'Asia',
  'Europe',
  'North America',
  'Oceania',
  'South America',
  'Seven seas (open ocean)',
];
const countries = [];
let rsize = 0,
  rfiles = 0;
for (const f of cg.features) {
  const p = f.properties;
  const a = p.ADM0_A3 === 'SDS' ? 'SSD' : p.ADM0_A3;
  const iso = p.ISO_A3_EH && p.ISO_A3_EH !== '-99' ? p.ISO_A3_EH : a;
  const regs = regsByC.get(a) ?? regsByC.get(iso);
  const pg = polys(f.geometry);
  if (!pg.length) continue;
  if (p.CONTINENT === 'Seven seas (open ocean)') continue;
  countries.push({
    a: a,
    n: p.NAME_EN || p.NAME,
    k: Math.max(0, CONT.indexOf(p.CONTINENT)),
    r: regs ? regs.length : 0,
    p: pg,
  });
  if (regs && regs.length > 1) {
    rsize += write('regions/' + a + '.json', { a, r: regs });
    rfiles++;
  }
}
const csize = write('countries.json', { v: 1, q: Q, c: countries });
// Mark countries without a region file.
console.log(
  JSON.stringify({
    countries: countries.length,
    countriesBytes: csize,
    regionFiles: rfiles,
    regionBytes: rsize,
  }),
);
const th = regsByC.get('THA');
console.log('THA', th.map((r) => r.n + ' ' + r.t).join(' | '));
const big = [...regsByC.entries()]
  .map(([a, r]) => [a, r.length])
  .sort((x, y) => y[1] - x[1])
  .slice(0, 8);
console.log(big.join(' '));
