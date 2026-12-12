import { ICONS } from './icons';
import { ACTIVE } from '../../../game/model/active';
import { GROUPINGS, mountRoot, onShared, setShared, shared, type Grouping } from './core';
import { groupingTree } from './groupings';
import { filterIds, findNode, pathTo, type TreeNode } from './hierarchy';

const KIND_ICON: Record<string, keyof typeof ICONS> = {
  world: 'globe',
  continent: 'globe',
  country: 'flag',
  region: 'grid',
  city: 'building',
  site: 'pin',
  factory: 'factory',
  section: 'layers',
  routes: 'route',
  route: 'route',
  leg: 'route',
  hub: 'dot',
  mode: 'route',
  group: 'layers',
  item: 'crate',
};
const TYPE_ICON: Record<string, keyof typeof ICONS> = {
  road: 'road',
  sea: 'ship',
  rail: 'train',
  air: 'plane',
  port: 'dock',
  storage: 'crate',
  buffer: 'crate',
  factory: 'factory',
  supplier: 'crate',
  market: 'building',
};
export const iconFor = (n: TreeNode): string =>
  ICONS[
    (n.kind !== 'mode' && n.kind !== 'site' ? KIND_ICON[n.kind] : undefined) ??
      TYPE_ICON[n.type ?? ''] ??
      KIND_ICON[n.kind] ??
      'cog'
  ] ?? ICONS.cog;

/**
 * Tree View drawer: icon + name + tiny count badge per row, chevrons to expand, search, and two-way sync
 * (setCurrent highlights a row and opens its ancestors). Bottom sheet on a phone, side panel on a wide screen.
 */
export class TreeView {
  el: HTMLElement;
  private list: HTMLElement;
  private input: HTMLInputElement;
  private open = new Set<string>();
  private cur: string | null = null;
  private q = '';
  isOpen = false;
  constructor(
    private root: TreeNode,
    private onGo: (n: TreeNode) => void,
    private onToggle: (open: boolean) => void = () => {},
    /** Scopes every root (any grouping) to the view; the System list to what lies inside it. */
    private scoper: (root: TreeNode, grouping: Grouping) => TreeNode = (r) => r,
    private systems: () => { id: string; name: string }[] = () => ACTIVE.systems,
    placeLabel = 'Place',
  ) {
    root = scoper(root, 'place');
    this.root = root;
    this.open.add(root.id);
    const el = (this.el = document.createElement('aside'));
    el.className = 'tree';
    el.setAttribute('aria-label', 'Tree view');
    el.innerHTML =
      '<div class="grab"></div><header><span class="ico">' +
      ICONS.tree +
      '</span><label class="find">' +
      ICONS.search +
      '<input type="search" aria-label="Search" autocomplete="off" /></label>' +
      '<select class="grp" aria-label="Group by"></select>' +
      '<select class="sys" aria-label="System"></select>' +
      '<button class="icon close" aria-label="Close">' +
      ICONS.close +
      '</button></header><ul role="tree"></ul>';
    this.list = el.querySelector('ul') as HTMLElement;
    this.place = root;
    const grp = el.querySelector('select.grp') as HTMLSelectElement;
    grp.innerHTML = GROUPINGS.map(
      (g) =>
        '<option value="' + g.id + '">' + (g.id === 'place' ? placeLabel : g.name) + '</option>',
    ).join('');
    grp.value = shared.grouping;
    grp.onchange = () => setShared({ grouping: grp.value as Grouping });
    const sys = el.querySelector('select.sys') as HTMLSelectElement;
    sys.innerHTML = systems()
      .map((s) => '<option value="' + s.id + '">' + s.name + '</option>')
      .join('');
    sys.value = shared.system ?? systems()[0]?.id ?? '';
    sys.hidden = !systems().length;
    sys.onchange = () => setShared({ system: sys.value });
    this.off = onShared(() => {
      grp.value = shared.grouping;
      if (shared.system) sys.value = shared.system;
      this.regroup();
    });
    if (shared.grouping !== 'place')
      this.root = this.scoper(groupingTree(shared.grouping, shared.system), shared.grouping);
    this.input = el.querySelector('input') as HTMLInputElement;
    this.input.addEventListener('input', () => {
      this.q = this.input.value;
      this.render();
    });
    (el.querySelector('.close') as HTMLElement).onclick = () => this.toggle(false);
    this.list.addEventListener('click', (e) => {
      const li = (e.target as HTMLElement).closest('li') as HTMLElement | null;
      if (!li) return;
      const n = findNode(this.root, li.dataset.id!);
      if (!n) return;
      if ((e.target as HTMLElement).closest('.chev')) {
        if (this.open.has(n.id)) this.open.delete(n.id);
        else this.open.add(n.id);
        this.render();
        return;
      }
      this.cur = n.id;
      if (n.children.length) this.open.add(n.id);
      this.render();
      this.onGo(n);
    });
    mountRoot().appendChild(el);
    this.render();
  }
  private place: TreeNode;
  private off: () => void = () => {};
  /** Swap the tree for the current grouping / System (Place keeps the view's own hierarchy). */
  regroup() {
    this.root =
      shared.grouping === 'place'
        ? this.place
        : this.scoper(groupingTree(shared.grouping, shared.system), shared.grouping);
    this.open = new Set([this.root.id]);
    this.cur = null;
    this.render();
  }
  dispose() {
    this.off();
    this.el.remove();
  }
  toggle(open = !this.isOpen) {
    this.isOpen = open;
    this.el.classList.toggle('open', open);
    this.onToggle(open);
    if (open) this.scrollToCurrent();
  }
  /** Highlight the first candidate that exists (deepest first) and open its ancestors. */
  setCurrent(candidates: string[]) {
    const id = candidates.find((c) => findNode(this.root, c)) ?? null;
    if (id === this.cur) return;
    this.cur = id;
    if (id) for (const a of pathTo(this.root, id).slice(0, -1)) this.open.add(a);
    this.render();
    if (this.isOpen) this.scrollToCurrent();
  }
  get current() {
    return this.cur;
  }
  expanded(id: string) {
    return this.open.has(id);
  }
  private scrollToCurrent() {
    const row = this.list.querySelector('li.cur') as HTMLElement | null;
    row?.scrollIntoView?.({ block: 'nearest' });
  }
  private render() {
    const keep = filterIds(this.root, this.q);
    const out: string[] = [];
    const esc = (s: string) =>
      s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    const row = (n: TreeNode, depth: number) => {
      if (keep && !keep.has(n.id)) return;
      const has = n.children.length > 0;
      const isOpen = keep ? has : this.open.has(n.id);
      out.push(
        '<li role="treeitem" data-id="' +
          esc(n.id) +
          '" data-k="' +
          n.kind +
          '"' +
          (has ? ' aria-expanded="' + isOpen + '"' : '') +
          (n.id === this.cur || n.tone
            ? ' class="' +
              (n.id === this.cur ? 'cur ' : '') +
              (n.tone ? 'tone-' + n.tone : '') +
              '"'
            : '') +
          ' style="--d:' +
          depth +
          '"><button class="chev' +
          (has ? (isOpen ? ' on' : '') : ' none') +
          '" tabindex="-1" aria-label="Expand">' +
          ICONS.chevron +
          '</button><span class="ico">' +
          iconFor(n) +
          '</span><span class="nm">' +
          esc(n.name) +
          '</span><i class="ct">' +
          n.count +
          '</i></li>',
      );
      if (has && isOpen) for (const c of n.children) row(c, depth + 1);
    };
    row(this.root, 0);
    this.list.innerHTML = out.join('');
  }
}
