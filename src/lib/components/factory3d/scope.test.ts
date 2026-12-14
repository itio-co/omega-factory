import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { shared } from './scene/core';
import { scopeState } from './scope.svelte';
import { ACTIVE } from '../../game/model/active';

// A slow pack fetch (CI, a phone) must not let an older select() apply after a newer one: the newer
// Scenario's scope (flow chips) and model win.
describe('Scenario select race', () => {
  it('a newer select() wins over an older one still loading its pack', async () => {
    const pack = readFileSync('public/packs/electronic-circuits.yaml', 'utf8');
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.stubGlobal('document', { baseURI: 'http://localhost/' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        await gate;
        return new Response(pack);
      }),
    );
    const game = scopeState.all.find((s) => s.pack)!;
    const view = scopeState.all.find((s) => !s.pack && s.scope?.kinds?.length === 1)!;
    const older = scopeState.select(game.id);
    const newer = scopeState.select(view.id);
    await newer;
    release();
    await older;
    expect(scopeState.scenarioId).toBe(view.id);
    expect(shared.flow.energy).toBe(false);
    expect(ACTIVE.cargo.some((c) => game.pack && c.shape === 'coil')).toBe(false);
    vi.unstubAllGlobals();
  });
});
