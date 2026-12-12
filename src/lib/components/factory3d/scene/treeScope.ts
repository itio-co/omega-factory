/**
 * The Tree always shows only what is inside the current view's scope (Floor Plan: that plan's stations, Place View:
 * that Place, World map: the world), intersected with the active Scope filter. Generic rules over the Tree rows;
 * the content is whatever the packs define.
 */
import type { Model } from '../../../game/model/load';
import { inScope, siteOf, type Scope } from '../../../game/model/scope';
import { inBoundary } from '../../../game/model/category';
import { pruneBelowPlace, type TreeNode } from './hierarchy';

export type ViewKind = 'world' | 'place' | 'floor';
export type TreeViewScope = { kind: ViewKind; site?: string };

const recount = (n: TreeNode): TreeNode => {
  const children = n.children.map(recount);
  const leaves = children.reduce((s, c) => s + Math.max(1, c.count), 0);
  return { ...n, children, count: children.length ? leaves : n.count };
};

/** Does the object belong to this view (its Place for the Place and Floor Plan views) and to the Scope filter? */
function objectIn(m: Model, view: TreeViewScope, scope: Scope, oid: string) {
  if (view.kind !== 'world' && siteOf(oid) !== view.site) return false;
  const o = m.C.objects.get(oid);
  return o ? inScope(m, scope, o) : view.kind === 'world';
}
function oidOf(m: Model, n: TreeNode): string | null {
  if (n.id.startsWith('obj:')) return n.id.slice(4);
  if (n.kind === 'component' && n.ref) return m.factory.site + '/' + n.ref;
  if (n.kind === 'site' && n.ref) return n.ref;
  return null;
}
/** Systems whose whole boundary lies inside the view (a System that reaches outside would escape its scope). */
export function systemsIn(m: Model, view: TreeViewScope, scope: Scope) {
  return m.systems.filter((s) => {
    const inside = [...m.C.objects.values()].filter((o) => o.type !== 'void' && inBoundary(s, o));
    return inside.length > 0 && inside.every((o) => objectIn(m, view, scope, o.id));
  });
}

function prune(
  n: TreeNode,
  keepLeaf: (n: TreeNode) => boolean | null,
  inheritKept: boolean,
): TreeNode | null {
  const own = keepLeaf(n);
  if (own === false) return null;
  const kids = n.children
    .map((c) => prune(c, keepLeaf, inheritKept || own === true))
    .filter((c): c is TreeNode => !!c);
  if (n.children.length && !kids.length && own !== true) return null;
  if (!n.children.length && own === null && !inheritKept) return null;
  return { ...n, children: kids };
}

/** Scope a Tree root (built for the Place grouping or any other grouping) to the view and the Scope filter. */
export function scopeTree(
  root: TreeNode,
  grouping: string,
  view: TreeViewScope,
  m: Model,
  scope: Scope,
): TreeNode {
  const refOk = (ref: string) => objectIn(m, view, scope, m.factory.site + '/' + ref);
  const keep = (n: TreeNode): boolean | null => {
    const oid = oidOf(m, n);
    if (oid) return objectIn(m, view, scope, oid);
    if (n.kind === 'item') return n.ref ? refOk(n.ref) : null;
    return null;
  };
  if (grouping === 'place') {
    if (view.kind === 'world') {
      const cut = pruneBelowPlace(root);
      const sites = prune(
        cut,
        (n) => (n.kind === 'site' ? objectIn(m, view, scope, n.ref ?? '') : null),
        false,
      );
      return recount(sites ?? { ...cut, children: [] });
    }
    const find = (n: TreeNode, kind: TreeNode['kind']): TreeNode | null =>
      n.kind === kind && n.ref === view.site
        ? n
        : (n.children.map((c) => find(c, kind)).find(Boolean) ?? null);
    const at = find(root, view.kind === 'floor' ? 'factory' : 'site');
    if (!at) return { ...root, children: [] };
    const pr = prune(at, (n) => (n.kind === 'component' ? keep(n) : null), false);
    return recount(pr ?? { ...at, children: [] });
  }
  const pr = prune(root, keep, false);
  return recount(pr ?? { ...root, children: [] });
}
