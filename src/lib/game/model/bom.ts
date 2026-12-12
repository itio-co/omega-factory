/**
 * Component Tree: what each product is made of (multi-level BOM explosion) and where each item is used.
 * Opaque items (no BOM yet) and Void-sourced items are unexpanded leaves; cycles are detected, not followed.
 */
export type BomEntry = {
  product: string;
  makes?: number;
  parts: { item: string; qty: number; scrap?: number }[];
  byproducts?: { item: string; qty: number }[];
};
export type BomNode = {
  item: string;
  qty: number;
  children: BomNode[];
  leaf?: 'opaque' | 'void' | 'raw' | 'cycle';
};

/** Explode a product top-down: quantity of each part for qty of the product, scrap included. */
export function explode(
  bom: BomEntry[],
  product: string,
  qty = 1,
  info: { opaque?: (id: string) => boolean; fromVoid?: (id: string) => boolean } = {},
  path: string[] = [],
): BomNode {
  if (path.includes(product)) return { item: product, qty, children: [], leaf: 'cycle' };
  if (info.opaque?.(product)) return { item: product, qty, children: [], leaf: 'opaque' };
  const e = bom.find((b) => b.product === product);
  if (!e)
    return { item: product, qty, children: [], leaf: info.fromVoid?.(product) ? 'void' : 'raw' };
  const runs = qty / (e.makes ?? 1);
  return {
    item: product,
    qty,
    children: e.parts.map((p) =>
      explode(bom, p.item, (runs * p.qty) / (1 - (p.scrap ?? 0)), info, [...path, product]),
    ),
  };
}
/** Total leaf quantities of an explosion. */
export function leaves(n: BomNode, out = new Map<string, number>()) {
  if (!n.children.length) out.set(n.item, (out.get(n.item) ?? 0) + n.qty);
  for (const c of n.children) leaves(c, out);
  return out;
}
/** Bottom-up: every product that uses an item, directly or through sub-assemblies, with quantity of product per item. */
export function whereUsed(bom: BomEntry[], item: string, qty = 1, path: string[] = []): BomNode {
  const users = bom.filter(
    (b) => b.parts.some((p) => p.item === item) && !path.includes(b.product),
  );
  return {
    item,
    qty,
    children: users.map((b) => {
      const p = b.parts.find((x) => x.item === item)!;
      return whereUsed(bom, b.product, (qty * (b.makes ?? 1)) / p.qty, [...path, item]);
    }),
  };
}
/** BOM cycles, each once, as a path that returns to its start. */
export function bomCycles(bom: BomEntry[]): string[][] {
  const out: string[][] = [];
  const seen = new Set<string>();
  const visit = (id: string, path: string[]) => {
    const i = path.indexOf(id);
    if (i >= 0) {
      const cyc = path.slice(i);
      const key = [...cyc].sort().join('>');
      if (!seen.has(key)) {
        seen.add(key);
        out.push([...cyc, id]);
      }
      return;
    }
    for (const p of bom.find((b) => b.product === id)?.parts ?? []) visit(p.item, [...path, id]);
  };
  for (const b of bom) visit(b.product, []);
  return out;
}
