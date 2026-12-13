<script lang="ts">
  import { scopeState as s, backToScenarios } from './scope.svelte';
  import { ACTIVE } from '../../game/model/active';

  // In the game: a chip with the active Scenario name (own row, truncated), then Flame, Build and Views.
  // Tapping the chip asks, then returns to the Scenario page.
  const active = $derived(s.all.find((x) => x.id === s.scenarioId));
  const views = $derived(s.all.filter((x) => x.kind !== 'game'));
  // Build (add and remove machines) shows when the Scenario's pack has machine groups with a count.
  const groups = $derived(
    ACTIVE.factory.components.filter((c) => c.type === 'machine' && c.count !== undefined),
  );
  let menu = $state(false);
  function leave() {
    if (confirm('Back to the Scenario page?')) backToScenarios();
  }
  function flame() {
    if (!s.flame) {
      s.closeTree?.();
      s.closeSheet?.();
    }
    if (!s.flame && s.panel === 'build') s.panel = '';
    s.flame = !s.flame;
  }
  function build() {
    if (s.panel !== 'build') {
      s.flame = false;
      s.closeTree?.();
      s.closeSheet?.();
    }
    s.panel = s.panel === 'build' ? '' : 'build';
  }
</script>

<div class="chips" data-testid="scenario-chip-row">
  <button
    class="chip name"
    data-testid="scenario-chip"
    onclick={leave}
    title="Back to the Scenario page"
  >
    <span class="lbl">Scenario</span><b>{active?.name ?? 'Free play'}</b>
  </button>
  <div class="row">
    <button
      class="chip"
      class:on={s.flame}
      aria-pressed={s.flame}
      data-testid="flame-toggle"
      onclick={flame}>Flame</button
    >
    {#if groups.length}<button
        class="chip"
        class:on={s.panel === 'build'}
        aria-pressed={s.panel === 'build'}
        data-testid="build-toggle"
        onclick={build}>Build</button
      >{/if}
    {#if active?.kind === 'game'}<button
        class="chip"
        class:on={s.panel === 'quests'}
        aria-pressed={s.panel === 'quests'}
        data-testid="quests-chip"
        onclick={() => (s.panel = s.panel === 'quests' ? '' : 'quests')}>Quests</button
      >{/if}
    <button
      class="chip"
      data-testid="views-menu"
      aria-expanded={menu}
      onclick={() => (menu = !menu)}>Views</button
    >
  </div>
  {#if menu}
    <div class="menu" data-testid="views-list">
      {#each views as v (v.id)}
        <button
          class:on={s.scenarioId === v.id}
          onclick={() => {
            void s.select(v.id);
            menu = false;
          }}>{v.name ?? v.id}</button
        >
      {/each}
    </div>
  {/if}
</div>

<style>
  .chips {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    max-width: 100%;
  }
  .row {
    display: flex;
    gap: 6px;
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
    height: 30px;
    padding: 0 11px;
    border: 1px solid var(--line);
    border-radius: var(--r-ctl);
    background: var(--card);
    color: var(--ink-2);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    box-shadow: var(--shadow);
    flex: none;
  }
  .chip.name {
    flex: 0 1 auto;
  }
  .chip .lbl {
    color: var(--muted);
  }
  .chip b {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chip.on {
    border-color: var(--accent-soft);
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
  }
  .menu {
    position: absolute;
    top: 72px;
    left: 0;
    z-index: 2;
    display: grid;
    gap: 4px;
    min-width: 180px;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background: var(--card);
    box-shadow: var(--shadow);
  }
  .menu button {
    border: 0;
    background: transparent;
    text-align: left;
    font: inherit;
    font-size: 12px;
    padding: 7px 8px;
    border-radius: 6px;
    color: var(--ink-2);
    cursor: pointer;
  }
  .menu button:hover {
    background: var(--line-2);
  }
</style>
