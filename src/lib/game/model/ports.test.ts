import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCES } from './default';
import { load } from './load';
import circuitsPack from '../packs/electronic-circuits.yaml?raw';
import v8 from '../packs/v8-line.yaml?raw';
import { layoutIssues, portOf, portPoint, type Layout } from './layoutRules';
import { layoutWith, normEdits, placeStation, type Edits } from './placement';
import { beltKey, checkBelt, connectedLine } from './belts';

const CIRCUITS = [...DEFAULT_SOURCES, { name: 'electronic-circuits.yaml', text: circuitsPack }];
const V8 = DEFAULT_SOURCES.filter((s) => s.name !== 'factory.yaml')
  .map((s) =>
    s.name === 'world.yaml' ? { ...s, text: s.text.replace('f1/sm', 'f1/cellpack') } : s,
  )
  .concat({ name: 'v8-line.yaml', text: v8 });
const errs = (r: ReturnType<typeof load>) =>
  r.issues.filter((i) => i.level === 'error').map((i) => i.msg);
const m = load(CIRCUITS).model!;
const balanced = m.scenarios.find((s) => s.id === 'circuits-balanced')!;

/** Every belt starts at an output port and ends at an input port of its stations. */
function onPorts(L: Layout) {
  for (const r of L.routes) {
    const A = L.machines.find((x) => x.id === r.from)!,
      B = L.machines.find((x) => x.id === r.to)!;
    const pa = portOf(A, r.fromPort),
      pb = portOf(B, r.toPort);
    expect(pa?.dir, beltKey(r.from, r.to) + ' from port').toBe('out');
    expect(pb?.dir, beltKey(r.from, r.to) + ' to port').toBe('in');
    expect(r.pts[0]).toEqual(portPoint(A, pa!));
    expect(r.pts[r.pts.length - 1]).toEqual(portPoint(B, pb!));
    for (let i = 1; i < r.pts.length; i++)
      expect(r.pts[i][0] === r.pts[i - 1][0] || r.pts[i][1] === r.pts[i - 1][1], 'orthogonal').toBe(
        true,
      );
  }
}
/** Whether the polyline passes a point. */
const passes = (pts: [number, number][], [x, z]: [number, number]) =>
  pts.some((a, i) => {
    const b = pts[i + 1];
    if (!b) return a[0] === x && a[1] === z;
    return (
      x >= Math.min(a[0], b[0]) &&
      x <= Math.max(a[0], b[0]) &&
      z >= Math.min(a[1], b[1]) &&
      z <= Math.max(a[1], b[1])
    );
  });

describe('ports (YAML models)', () => {
  it('every machine of every bundled pack has the ports of its model kind', () => {
    for (const src of [DEFAULT_SOURCES, CIRCUITS, V8]) {
      const r = load(src);
      expect(errs(r)).toEqual([]);
      for (const x of r.model!.layout.machines) expect(x.ports?.length, x.id).toBeGreaterThan(0);
    }
  });
  it('every YAML belt is mapped to an output port and an input port (default mapping)', () => {
    for (const src of [DEFAULT_SOURCES, CIRCUITS, V8]) {
      const L = load(src).model!.layout;
      onPorts(L);
      expect(layoutIssues(L).filter((i) => i.level === 'error')).toEqual([]);
    }
  });
  it('a path written before ports picks the ports nearest its ends', () => {
    // sm -> circuit was drawn to the circuit assembler's north-west corner: the north input is nearest.
    const r = m.layout.routes.find((x) => x.from === 'sm' && x.to === 'circuit')!;
    expect(r.toPort).toBe('in-b');
    expect(m.layout.routes.find((x) => x.from === 'cable' && x.to === 'circuit')!.toPort).toBe(
      'in-a',
    );
  });
  it('explicit ports and anchors in YAML are kept; unknown ports and kinds are errors', () => {
    const edit = (a: string, b: string) =>
      load(
        CIRCUITS.map((s) =>
          s.name === 'electronic-circuits.yaml' ? { ...s, text: s.text.replace(a, b) } : s,
        ),
      );
    const cableLine = '{ from: cable, to: circuit, cargo: cable, path: [ [ 1, 0 ], [ 3, 0 ] ]';
    const ok = edit(cableLine, cableLine + ', toPort: in-c, anchors: [ [ 2, 2 ] ]');
    expect(errs(ok)).toEqual([]);
    const rt = ok.model!.layout.routes.find((x) => x.from === 'cable' && x.to === 'circuit')!;
    expect(rt.toPort).toBe('in-c');
    expect(passes(rt.pts, [2, 2])).toBe(true);
    expect(errs(edit(cableLine, cableLine + ', toPort: nope'))).toEqual(
      expect.arrayContaining([expect.stringMatching(/has no port nope/)]),
    );
    expect(errs(edit(cableLine, cableLine + ', fromPort: in-a'))).toEqual(
      expect.arrayContaining([expect.stringMatching(/not an output/)]),
    );
    const core = (a: string, b: string) =>
      load(
        CIRCUITS.map((s) => (s.name === 'core.yaml' ? { ...s, text: s.text.replace(a, b) } : s)),
      );
    expect(
      errs(
        core(
          '{ id: feed, dir: in, side: north, kind: energy }',
          '{ id: feed, dir: in, kind: nope }',
        ),
      ),
    ).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/unknown kind nope/),
        expect.stringMatching(/needs a side/),
      ]),
    );
  });
});

describe('belts on ports, with anchors', () => {
  it('an old save (belts without ports) is migrated to the nearest free compatible ports', () => {
    const old = JSON.parse(
      JSON.stringify({
        counts: {},
        moves: {},
        cut: ['cable>circuit'],
        belts: [{ from: 'cable', to: 'circuit', res: 'cable' }],
      }),
    ) as Partial<Edits>;
    const L = layoutWith(m, balanced, normEdits(old));
    onPorts(L);
    const rt = L.routes.find((x) => x.from === 'cable' && x.to === 'circuit')!;
    // in-b already takes the iron plates; the cable belt gets a free input.
    expect(rt.toPort).not.toBe('in-b');
    expect(connectedLine(m, balanced, L, true).outputPerMinute).toBeCloseTo(240, 6);
  });
  it('a belt runs through its anchors in order and they round-trip through a save', () => {
    const anchors: [number, number][] = [
      [2, 3],
      [2.5, -3],
    ];
    const e = normEdits({
      cut: ['cable>circuit'],
      belts: [
        { from: 'cable', to: 'circuit', res: 'cable', fromPort: 'out', toPort: 'in-a', anchors },
      ],
    });
    const back = normEdits(JSON.parse(JSON.stringify(e)));
    expect(back.belts![0].anchors).toEqual(anchors);
    const L = layoutWith(m, balanced, back);
    onPorts(L);
    const rt = L.routes.find((x) => x.from === 'cable' && x.to === 'circuit')!;
    expect(rt.anchors).toEqual(anchors);
    const i0 = rt.pts.findIndex((p, i) => passes(rt.pts.slice(i, i + 2), anchors[0]));
    const i1 = rt.pts.findIndex((p, i) => passes(rt.pts.slice(i, i + 2), anchors[1]));
    expect(i0).toBeGreaterThanOrEqual(0);
    expect(i1).toBeGreaterThanOrEqual(i0);
    expect(layoutIssues(L).filter((i) => i.level === 'error')).toEqual([]);
    // Anchors only change the route: the flow model reads the links, not the length.
    expect(connectedLine(m, balanced, L, true).outputPerMinute).toBeCloseTo(240, 6);
  });
  it('a drawn belt snaps to the nearest free compatible port and is refused when none is free', () => {
    const L = layoutWith(m, balanced, { cut: ['cable>circuit'] });
    const c = checkBelt(L, m, 'cable', 'circuit', undefined, { nearTo: [4, 1] });
    expect(c.why).toBeNull();
    expect(c.toPort).toBe('in-c');
    expect(c.pts![c.pts!.length - 1]).toEqual(
      portPoint(
        L.machines.find((x) => x.id === 'circuit')!,
        portOf(
          L.machines.find((x) => x.id === 'circuit'),
          'in-c',
        )!,
      ),
    );
    // Leave the circuit assembler only its iron-plate input (taken): no free port, no belt.
    const L3: Layout = {
      ...L,
      machines: L.machines.map((x) =>
        x.id === 'circuit'
          ? { ...x, ports: x.ports!.filter((p) => p.dir === 'out' || p.id === 'in-b') }
          : x,
      ),
    };
    expect(checkBelt(L3, m, 'cable', 'circuit').why).toMatch(/No free input/);
  });
  it('a moved or turned station keeps its belts on its ports', () => {
    const L = layoutWith(m, balanced, {});
    const r = placeStation(L, 'chest', [8, -4], 1);
    expect(r.ok).toBe(true);
    if (r.ok) onPorts(r.layout);
  });
});
