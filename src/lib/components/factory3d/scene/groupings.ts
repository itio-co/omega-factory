/**
 * Alternative Tree View groupings (partitions of the same category): by place, process stage, role, transport
 * mode, Inner/Outer relative to the active System, and the Component Tree (made of / used in).
 */
import { ACTIVE } from '../../../game/model/active';
import { bomCycles, explode, whereUsed, type BomNode } from '../../../game/model/bom';
import { byMode, byRole, byStage, inBoundary, type Obj } from '../../../game/model/category';
import type { Model } from '../../../game/model/load';
import { classify } from '../../../game/model/origin';
import type { Grouping } from './core';
import type { TreeNode } from './hierarchy';
import { demoTree } from './treeData';

/** Group names come from the packs (flow kind names); other partition keys are shown as their id. */
const nameOf = (m: Model, key: string) => {
  const id = key.split(':').pop()!;
  return m.kinds.get(id)?.name ?? id.charAt(0).toUpperCase() + id.slice(1);
};
const count = (n: TreeNode): number =>
  n.children.length ? n.children.reduce((s, c) => s + count(c), 0) : 1;
const finish = (n: TreeNode): TreeNode => {
  n.children.forEach(finish);
  n.count = n.children.length ? count(n) : 0;
  return n;
};

/** A category object as a Tree row that the map and board know how to fly to. */
export function leafOf(o: Obj, tone?: TreeNode['tone']): TreeNode {
  const own = o.path[o.path.length - 1] ?? o.id;
  const [pre, ...rest] = own.split(':');
  const ref = rest.join(':');
  const kind: TreeNode['kind'] = pre === 'site' ? 'site' : pre === 'cmp' ? 'component' : 'group';
  return {
    id: kind === 'group' ? 'obj:' + o.id : own,
    kind,
    name: o.name,
    count: 0,
    children: [],
    ref: kind === 'group' ? undefined : ref,
    type: o.type,
    tone,
  };
}
function byPartition(m: Model, part: (o: Obj) => string, title: string): TreeNode {
  const groups = new Map<string, TreeNode>();
  for (const o of m.C.objects.values()) {
    const k = part(o);
    if (!groups.has(k))
      groups.set(k, {
        id: 'grp:' + k,
        kind: 'group',
        name: nameOf(m, k),
        count: 0,
        children: [],
      });
    groups.get(k)!.children.push(leafOf(o, o.type === 'void' ? 'void' : undefined));
  }
  return finish({
    id: 'grp:root',
    kind: 'group',
    name: title,
    count: 0,
    children: [...groups.values()],
  });
}
export function activeSystem(m: Model, id: string | null) {
  return m.systems.find((s) => s.id === id) ?? m.systems[0];
}
function byOrigin(m: Model, systemId: string | null): TreeNode {
  const sys = activeSystem(m, systemId);
  if (!sys)
    return finish({ id: 'grp:root', kind: 'group', name: 'No System', count: 0, children: [] });
  const inner: TreeNode[] = [],
    outer: TreeNode[] = [];
  for (const o of m.C.objects.values()) {
    const isIn = o.type !== 'void' && inBoundary(sys, o);
    (isIn ? inner : outer).push(leafOf(o, o.type === 'void' ? 'void' : isIn ? 'inner' : 'outer'));
  }
  const flows: Record<string, TreeNode[]> = { imported: [], exported: [], internal: [] };
  for (const mor of m.C.mors) {
    if (mor.layer !== 'flow') continue;
    const c = classify(m.C, mor, sys);
    if (c === 'external') continue;
    const name =
      (m.cargo.find((x) => x.id === mor.cargo)?.name ?? mor.cargo) +
      ': ' +
      short(m, mor.from) +
      ' → ' +
      short(m, mor.to);
    flows[c].push({
      id: 'flow:' + mor.id,
      kind: 'group',
      name,
      count: 0,
      children: [],
      tone: c === 'internal' ? 'inner' : (c as 'imported' | 'exported'),
    });
  }
  const grp = (
    id: string,
    name: string,
    children: TreeNode[],
    tone?: TreeNode['tone'],
  ): TreeNode => ({ id, kind: 'group', name, count: 0, children, tone });
  return finish(
    grp('grp:root', sys.name, [
      grp('grp:inner', 'Inner', inner, 'inner'),
      grp('grp:outer', 'Outer', outer, 'outer'),
      grp('grp:imported', 'Imported', flows.imported, 'imported'),
      grp('grp:exported', 'Exported', flows.exported, 'exported'),
      grp('grp:internal', 'Made inside', flows.internal, 'inner'),
    ]),
  );
}
const short = (m: Model, id: string) => m.C.objects.get(id)?.name ?? id.split('/').pop()!;

function bomRows(m: Model, used: boolean): TreeNode {
  const name = (id: string) => m.cargo.find((c) => c.id === id)?.name ?? id;
  const opaque = (id: string) => !!m.cargo.find((c) => c.id === id)?.opaque;
  const voidIds = new Set(m.void.map((v) => v.id));
  const fromVoid = (id: string) =>
    m.factory.flows.some((f) => f.cargo === id && voidIds.has(f.from));
  const maker = (id: string) =>
    m.factory.flows.find(
      (f) =>
        f.cargo === id && m.factory.components.some((c) => c.id === f.from) && !voidIds.has(f.from),
    )?.from;
  const fmt = (q: number) => (Number.isInteger(q) ? String(q) : q.toFixed(2));
  let seq = 0;
  const toRow = (n: BomNode, root = false): TreeNode => ({
    id: 'item:' + n.item + ':' + seq++,
    kind: 'item',
    name: name(n.item) + (root ? '' : ' ×' + fmt(n.qty)),
    count: 0,
    children: n.children.map((c) => toRow(c)),
    ref: maker(n.item),
    type: n.item,
    tone:
      n.leaf === 'opaque' ? 'opaque' : n.leaf === 'void' || fromVoid(n.item) ? 'void' : undefined,
  });
  const products = [...new Set(m.bom.map((b) => b.product))];
  const items = used ? [...new Set(m.bom.flatMap((b) => b.parts.map((p) => p.item)))] : products;
  const cyc = new Set(bomCycles(m.bom).flat());
  const rows = items.map((id) =>
    toRow(
      used
        ? whereUsed(m.bom, id)
        : explode(m.bom, id, 1, { opaque, fromVoid: (x) => fromVoid(x) && !cyc.has(x) }),
      true,
    ),
  );
  return finish({
    id: 'grp:root',
    kind: 'group',
    name: used ? 'Used in' : 'Made of',
    count: 0,
    children: rows,
  });
}

/** The Tree View root for a grouping. */
export function groupingTree(g: Grouping, systemId: string | null, m: Model = ACTIVE): TreeNode {
  switch (g) {
    case 'stage':
      return byPartition(m, byStage, 'By stage');
    case 'role':
      return byPartition(m, byRole, 'By role');
    case 'mode':
      return byPartition(m, byMode, 'By transport');
    case 'origin':
      return byOrigin(m, systemId);
    case 'bom':
      return bomRows(m, false);
    case 'used':
      return bomRows(m, true);
    default:
      return demoTree();
  }
}
