/**
 * Everything that is not game Logic is content defined in YAML (decision 55). This guard fails when a game
 * content id from the bundled packs (items, components, sites, Systems, externals, Void, information systems)
 * appears as a string literal in engine or UI code. LEGACY lists files that still hold content, each a follow-up.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_MODEL as m } from './default';

const SRC = {
  ...import.meta.glob(['./*.ts', '!./*.test.ts'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  ...import.meta.glob(
    ['../../components/factory3d/**/*.ts', '!../../components/factory3d/**/*.test.ts'],
    {
      query: '?raw',
      import: 'default',
      eager: true,
    },
  ),
} as Record<string, string>;

/** Files that still hardcode content; move it to packs and delete the entry. */
export const LEGACY: Record<string, string> = {
  './bridge.ts':
    'ENGINE_ITEMS / ENGINE_POWER_KW: engine item specs and building power belong in a pack section',
  '../../components/factory3d/scene/board.ts':
    'theme material roles named after items (ore); board machines/sections fallback data',
  '../../components/factory3d/scene/globe.ts':
    'theme material role fallback (ore); continents table',
  '../../components/factory3d/scene/layout.ts':
    'stock simulation names the finished-goods store (fin)',
  '../../components/factory3d/scene/routes.ts':
    'waypoints, chains and access roads of the world map',
  '../../components/factory3d/scene/siteLayer.ts': 'site props coloured by item roles (ore, frame)',
};

/** Content ids that are also generic engine words. */
const GENERIC = new Set(['out', 'power', 'grid']);
const ids = [
  ...m.cargo.map((c) => c.id),
  ...m.factory.components.map((c) => c.id),
  ...m.externals.map((x) => x.id),
  ...m.systems.map((s) => s.id),
  ...m.infoSystems.map((s) => s.id),
  ...m.void.map((v) => v.id),
  ...m.world.sites.map((s) => s.id),
].filter((id) => id.length >= 3 && !m.kinds.has(id) && !GENERIC.has(id));

export function contentLiterals(src: string) {
  return [
    ...new Set(ids.filter((id) => src.includes("'" + id + "'") || src.includes('"' + id + '"'))),
  ];
}

describe('content lives in YAML', () => {
  it('collects content ids from the packs', () => {
    expect(ids.length).toBeGreaterThan(10);
  });
  it('no new content literals in engine or UI code', () => {
    const found = Object.entries(SRC)
      .filter(([f]) => !(f in LEGACY))
      .map(([f, s]) => [f, contentLiterals(s)] as const)
      .filter(([, l]) => l.length)
      .map(([f, l]) => f + ': ' + l.join(', '));
    expect(found).toEqual([]);
  });
  it('legacy entries still hold content (delete them once moved)', () => {
    for (const f of Object.keys(LEGACY)) expect(contentLiterals(SRC[f] ?? ''), f).not.toEqual([]);
  });
});
