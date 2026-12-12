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
    padding: 0 12px;
    border: 0;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.9);
    color: var(--ink, #1d2330);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
    box-shadow: 0 4px 14px rgba(60, 70, 50, 0.12);
    flex: none;
  }
  .chip.name {
    flex: 0 1 auto;
  }
  .chip .lbl {
    opacity: 0.65;
  }
  .chip b {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chip.on {
    background: #fff;
    font-weight: 600;
    outline: 2px solid #e9a93b;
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
    border-radius: 12px;
    background: #fff;
    box-shadow: 0 8px 24px rgba(40, 50, 40, 0.2);
  }
  .menu button {
    border: 0;
    background: transparent;
    text-align: left;
    font: inherit;
    font-size: 12px;
    padding: 6px 8px;
    border-radius: 8px;
    cursor: pointer;
  }
</style>
