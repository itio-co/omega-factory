/** Page links from the hosted scenes ('./index.html?…' board, './world.html?…' map) as in-app view changes. */
export type Nav = { mode: 'world' | 'board'; params: URLSearchParams };
export function parseNav(url: string): Nav | null {
  const m = /^(?:\.\/)?(index|world)\.html(?:\?(.*))?$/.exec(url.replace(/^.*\//, './'));
  if (!m) return null;
  return { mode: m[1] === 'index' ? 'board' : 'world', params: new URLSearchParams(m[2] ?? '') };
}
