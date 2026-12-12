/**
 * Page links from the hosted scenes as in-app view changes. The hierarchy of views:
 * World map (world.html) -> Place View (place.html, site plot) -> Floor Plan View (index.html, one building level).
 */
export type ViewMode = 'world' | 'place' | 'floor';
export type Nav = { mode: ViewMode; params: URLSearchParams };
const PAGES: Record<string, ViewMode> = { world: 'world', place: 'place', index: 'floor' };
export function parseNav(url: string): Nav | null {
  const m = /^(?:\.\/)?(index|world|place)\.html(?:\?(.*))?$/.exec(url.replace(/^.*\//, './'));
  if (!m) return null;
  return { mode: PAGES[m[1]], params: new URLSearchParams(m[2] ?? '') };
}
