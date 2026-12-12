import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCES } from '../../demo/model/default';
import { load } from '../../demo/model/load';
import {
  DimError,
  addQty,
  bundleClass,
  carrierFor,
  carrierLoad,
  combust,
  convert,
  deriveBundle,
  fit,
  forgetE,
  forgetM,
  infoView,
  infraIssues,
  lotIssues,
  meterFits,
  modeFor,
  parseQty,
  phaseFits,
  processIssues,
  reading,
  repack,
  settle,
  supply,
  type Bundle,
} from '../../demo/model/physics';

/** Load the bundled YAML with one text edit applied to one file. */
function withEdit(file: string, from: string | RegExp, to: string) {
  const src = DEFAULT_SOURCES.map((s) => {
    if (!s.name.endsWith(file)) return s;
    const text = s.text.replace(from, to);
    if (text === s.text) throw new Error('fixture edit did not apply: ' + String(from));
    return { ...s, text };
  });
  return load(src);
}
const msgs = (r: ReturnType<typeof load>, level = 'error') =>
  r.issues.filter((i) => i.level === level).map((i) => i.msg);

describe('bundled model', () => {
  it('is valid with no errors or warnings', () => {
    const r = load(DEFAULT_SOURCES);
    expect(r.issues).toEqual([]);
    expect(r.model).not.toBeNull();
  });
});

describe('dimensions', () => {
  it('parses units and rates', () => {
    expect(parseQty('1.5 t')).toEqual({ v: 1500, dim: 'mass' });
    expect(parseQty('3.6 t/h')).toMatchObject({ v: 1, dim: 'mass', per: 'time' });
    expect(parseQty('2 MW').v).toBe(2e6);
    expect(() => parseQty('2 furlongs')).toThrow(DimError);
  });
  it('rejects adding mass to volume', () => {
    expect(() => addQty([parseQty('1 t'), parseQty('1 m3')])).toThrow(/cannot add/);
    expect(addQty([parseQty('1 t'), parseQty('500 kg')]).v).toBe(1500);
  });
  it('needs a density to turn volume into mass, and a unit mass to count', () => {
    expect(() => convert(parseQty('2 m3'), 'mass')).toThrow(/density/);
    expect(convert(parseQty('2 m3'), 'mass', { density: 1000 }).v).toBe(2000);
    expect(() => convert({ v: 10, dim: 'count' }, 'mass')).toThrow(/unit mass/);
    expect(convert({ v: 10, dim: 'count' }, 'mass', { unitMass: 9 }).v).toBe(90);
  });
  it('the validator rejects a capacity given in the wrong dimension', () => {
    const r = withEdit('factory.yaml', 'capacity: { mass: 10 t,', 'capacity: { mass: 10 m3,');
    expect(msgs(r).join()).toMatch(/capacity.mass must be a mass, got volume/);
  });
  it('the validator rejects a unit that does not match the phase', () => {
    const r = withEdit('core.yaml', 'phase: solid-bulk,', 'phase: solid-bulk, unit: m3,');
    expect(msgs(r).join()).toMatch(/ore: unit m3 is volume, but a solid-bulk is counted in mass/);
  });
});

describe('phases and containers', () => {
  it('maps containers to phases', () => {
    expect(phaseFits('solid-discrete', 'pallet')).toBe(true);
    expect(phaseFits('liquid', 'silo')).toBe(false);
    expect(phaseFits('gas', 'lng-carrier')).toBe(true);
  });
  it('derives route modes from phase', () => {
    expect(modeFor('gas', false)).toBe('pipeline');
    expect(modeFor('gas', true)).toBe('sea');
    expect(carrierFor('sea', 'gas')).toBe('lng-carrier');
    expect(carrierFor('sea', 'solid-bulk')).toBe('bulk-carrier');
  });
  it('requires a phase on matter', () => {
    const r = withEdit('core.yaml', ' phase: solid-bulk,', '');
    expect(msgs(r).join()).toMatch(/ore is matter and needs a phase/);
  });
  it('rejects a phase/container mismatch', () => {
    const r = withEdit('factory.yaml', 'container: silo', 'container: tank');
    expect(msgs(r).join()).toMatch(/raw: a tank cannot hold ore \(solid-bulk\)/);
  });
  it('rejects a route mode that cannot carry the phase', () => {
    const r2 = withEdit(
      'core.yaml',
      /phase: solid-bulk, spec: \{ density: 2500 \}/,
      'phase: gas, spec: { density: 0.7, basis: { pressure: 101.3, temperature: 15 } }',
    );
    expect(msgs(r2).join()).toMatch(/ore \(gas\) cannot go by rail on route s1-f1; use pipeline/);
  });
  it('checks phase changes: phase in/out, energy, mass', () => {
    const r = withEdit('factory.yaml', 'demand: 1.47 MW', 'demand: 1.47 MW\n      node: melt');
    // the smelter takes bulk ore (fine) but makes ingots (solid), not a liquid, and mass is not conserved
    const m = msgs(r).join();
    expect(m).toMatch(/melt makes liquid, not ingot/);
    expect(m).toMatch(/mass is conserved across a phase change/);
  });
});

describe('fan-in and fan-out', () => {
  it('lets an energy splitter lose energy but not make it', () => {
    const r = withEdit(
      'factory.yaml',
      /from: pwr, to: sm, cargo: power, rate: 1.47/,
      'from: pwr, to: sm, cargo: power, rate: 1.6',
    );
    expect(msgs(r).join()).toMatch(/energy out .* exceeds in 3 minus 2% loss/);
  });
  it('rejects ratios that do not add up', () => {
    const r = withEdit(
      'factory.yaml',
      'ratios: { sm: 0.5, pr: 0.3, as: 0.2 }',
      'ratios: { sm: 0.5, pr: 0.3, as: 0.3 }',
    );
    expect(msgs(r).join()).toMatch(/ratios must sum to 1/);
  });
  it('rejects an assembler fed one type', () => {
    const r = withEdit('factory.yaml', 'node: splitter', 'node: assembler');
    expect(msgs(r).join()).toMatch(/an assembler needs at least two different input types/);
  });
});

describe('channels: nested M, E, I', () => {
  const info = (c: string) => ({
    id: c,
    phase: c === 'coal' ? 'solid-bulk' : undefined,
    lhv: c === 'coal' ? 24e6 : undefined,
  });
  it('allows I, E+I and M+E+I only', () => {
    expect(bundleClass({ M: [], E: [], I: [{ cargo: 'order', q: 1 }] })).toBe('I');
    expect(
      bundleClass({ M: [], E: [{ cargo: 'power', q: 1 }], I: [{ cargo: 'meter', q: 1 }] }),
    ).toBe('EI');
    expect(bundleClass({ M: [{ cargo: 'ore', q: 1 }], E: [], I: [] })).toEqual({
      error: expect.stringMatching(/matter needs energy and information/),
    });
    expect(bundleClass({ M: [], E: [{ cargo: 'power', q: 1 }], I: [] })).toEqual({
      error: expect.stringMatching(/energy needs information/),
    });
  });
  it('derives the carried channels and projects to the information view', () => {
    const b: Bundle = deriveBundle({ M: [{ cargo: 'coal', q: 10 }], E: [], I: [] }, info);
    expect(bundleClass(b)).toBe('MEI');
    expect(b.E[0].q).toBe(240e6);
    expect(b.I[0].cargo).toBe('spec:coal:solid-bulk');
    expect(forgetM(b).M).toEqual([]);
    expect(infoView(b)).toEqual(forgetE(forgetM(b)));
    expect(infoView(b).I).toEqual(b.I);
  });
  it('checks each channel by its own rule', () => {
    expect(
      processIssues({
        in: { M: [{ cargo: 'a', q: 10 }], E: [], I: [] },
        out: { M: [{ cargo: 'b', q: 9 }], E: [], I: [] },
      }),
    ).toEqual([expect.stringMatching(/mass in 10 != out 9/)]);
    expect(
      processIssues({
        in: { M: [], E: [], I: [{ cargo: 'x', q: 1 }] },
        out: {
          M: [],
          E: [],
          I: [
            { cargo: 'x', q: 1 },
            { cargo: 'x', q: 1 },
          ],
        },
      }),
    ).toEqual([]);
    expect(
      processIssues({
        in: { M: [], E: [], I: [{ cargo: 'pay', q: 5, ledger: true }] },
        out: {
          M: [],
          E: [],
          I: [
            { cargo: 'pay', q: 5, ledger: true },
            { cargo: 'pay', q: 5, ledger: true },
          ],
        },
      }),
    ).toEqual([expect.stringMatching(/money/)]);
  });
});

describe('energy', () => {
  it('combustion conserves mass and caps heat by efficiency', () => {
    const p = combust(100, 24e6, 0.35);
    expect(processIssues(p)).toEqual([]);
    expect(p.out.E[0].q).toBeCloseTo(100 * 24e6 * 0.35);
    expect(
      processIssues({ ...p, out: { ...p.out, E: [{ cargo: 'heat', q: 100 * 24e6 }] } })[0],
    ).toMatch(/energy: out/);
  });
  it('throttles a process when supply after losses does not cover demand', () => {
    const s = supply(1e6, [0.05, 0.05], 1e6);
    expect(s.delivered).toBeCloseTo(902500);
    expect(s.throttle).toBeCloseTo(0.9025);
    expect(supply(0.2e6, [], 1e6).stopped).toBe(true);
  });
  it('the validator warns when supply does not cover demand', () => {
    const r = withEdit('factory.yaml', 'demand: 0.882 MW', 'demand: 1.2 MW');
    expect(msgs(r, 'warning').join()).toMatch(
      /pr: energy supply 0.882 MW does not cover demand 1.2 MW \(runs at 74%\)/,
    );
  });
  it('the validator rejects demand that is not power', () => {
    const r = withEdit('factory.yaml', 'demand: 0.882 MW', 'demand: 0.882 t');
    expect(msgs(r).join()).toMatch(/demand must be power/);
  });
});

describe('measurement', () => {
  it('records measured and actual, and pays on the measured amount', () => {
    const x = reading(1000, { kind: 'weighbridge', accuracy: 0.005 }, 1);
    expect(x.measured).toBeCloseTo(1005);
    expect(x.discrepancy).toBeCloseTo(5);
    expect(settle(x.measured, 2)).toBeCloseTo(2010);
  });
  it('only fits meters that can read the flow', () => {
    expect(meterFits('scale', 'mass')).toBe(true);
    expect(meterFits('power-meter', 'power')).toBe(true);
    expect(meterFits('scale', 'volume')).toBe(false);
    expect(meterFits('scale', 'volume', { density: 800 })).toBe(true);
  });
  it('the validator rejects a meter that cannot read the flow', () => {
    const r = withEdit('factory.yaml', 'kind: weighbridge', 'kind: power-meter');
    expect(msgs(r).join()).toMatch(/a power-meter cannot measure ore/);
  });
  it('warns on a custody point with no meter', () => {
    const r = withEdit('factory.yaml', /\n\s+meter: \{ kind: scale[^\n]*/, '');
    expect(msgs(r, 'warning').join()).toMatch(/custody-transfer point needs a meter/);
  });
});

describe('size and quantity', () => {
  it('a light bulky item cubes out before it weighs out', () => {
    const f = fit({ dims: [1, 1, 1], unitMass: 5 }, { mass: 24000, volume: 67 });
    expect(f.binds).toBe('volume');
    expect(f.units).toBe(67);
    expect(fit({ dims: [0.1, 0.1, 0.1], unitMass: 50 }, { mass: 24000, volume: 67 }).binds).toBe(
      'mass',
    );
  });
  it('converts packaging levels and conserves mass', () => {
    const levels = [
      { level: 'case', per: 20 },
      { level: 'pallet', per: 30 },
    ];
    const x = repack(levels, 2, 'pallet', 'case', 9);
    expect(x.n).toBe(60);
    expect(x.massIn).toBe(x.massOut);
    expect(repack(levels, 1, 'unit', 'case').whole).toBe(false);
  });
  it('checks lots and minimum order quantities', () => {
    expect(lotIssues(5, 2, 10)).toHaveLength(2);
    expect(lotIssues(20, 2, 10)).toEqual([]);
  });
  it('the validator flags a store that overflows its capacity', () => {
    const r = withEdit('factory.yaml', 'volume: 18 m3', 'volume: 12 m3');
    expect(msgs(r).join()).toMatch(/fin: 16 x frame overflows; only 12 fit \(volume binds first\)/);
  });
});

describe('information needs a carrier', () => {
  it('abstracts light flows to zero and costs energy above the threshold', () => {
    expect(carrierLoad(1e3)).toEqual({ heavy: false, powerW: 0 });
    expect(carrierLoad(1e9).heavy).toBe(true);
    expect(carrierLoad(1e9).powerW).toBeGreaterThan(0);
  });
  it('needs infrastructure with enough bandwidth for heavy flows', () => {
    const infra = [{ id: 'dc', type: 'data-center', bandwidth: 1e9 }];
    expect(infraIssues([{ id: 'a', bytesPerS: 5e8, via: ['dc'] }], infra)).toEqual([]);
    expect(infraIssues([{ id: 'a', bytesPerS: 5e8, via: [] }], infra)[0]).toMatch(
      /needs a route through data infrastructure/,
    );
    expect(
      infraIssues(
        [
          { id: 'a', bytesPerS: 8e8, via: ['dc'] },
          { id: 'b', bytesPerS: 8e8, via: ['dc'] },
        ],
        infra,
      )[0],
    ).toMatch(/dc: carries 1600 MB\/s, over its 1000 MB\/s/);
  });
  it('the validator checks heavy information flows in the world file', () => {
    const r = withEdit(
      'world.yaml',
      /(\n  flows:\n)/,
      '$1    - { from: f1, to: c1, cargo: order, rate: 1, data: 6 GB/s, via: [ dc-bkk ] }\n',
    );
    expect(msgs(r).join()).toMatch(/dc-bkk: carries 6000 MB\/s, over its 5000 MB\/s/);
  });
});

describe('information systems', () => {
  it('the bundled ERP is hosted in a data centre and controls the factory', () => {
    const m = load(DEFAULT_SOURCES).model!;
    expect(m.infoSystems[0].host).toBe('dc-bkk');
    expect(m.infoSystems[0].controls.map((c) => c.to)).toContain('f1/sm');
  });
  it('rejects a host that is not a data centre, and unknown link ends', () => {
    const r = withEdit('world.yaml', 'host: dc-bkk', 'host: cable-apg');
    expect(msgs(r).join()).toMatch(/is a subsea-cable, not a data centre/);
    const r2 = withEdit(
      'world.yaml',
      '{ from: erp, to: mes, qps: 60 }',
      '{ from: erp, to: wms, qps: 60 }',
    );
    expect(msgs(r2).join()).toMatch(/link end wms is not a component/);
  });
  it('rejects control of an unknown factory component', () => {
    const r = withEdit('world.yaml', 'to: f1/sm', 'to: f1/nope');
    expect(msgs(r).join()).toMatch(/controls unknown component f1\/nope/);
  });
});
