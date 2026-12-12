<script lang="ts">
  import { scopeState as s, backToScenarios } from './scope.svelte';
  import { ACTIVE } from '../../game/model/active';

  // In the game: only a small chip with the active Scenario name, top-left under the model checks.
  // Tapping it asks, then returns to the Scenario page. The Flame toggle sits next to it.
  const active = $derived(s.all.find((x) => x.id === s.scenarioId));
  const views = $derived(s.all.filter((x) => x.kind !== 'game'));
  let menu = $state(false);
  function leave() {
    if (confirm('Back to the Scenario page?')) backToScenarios();
  }
</script>

<div class="chips" data-testid="scenario-chip-row">
  <button
    class="chip"
    data-testid="scenario-chip"
    onclick={leave}
    title="Back to the Scenario page"
  >
    <span class="lbl">Scenario</span><b>{active?.name ?? 'Free play'}</b>
  </button>
  <button
    class="chip flame"
    class:on={s.flame}
    aria-pressed={s.flame}
    data-testid="flame-toggle"
    onclick={() => (s.flame = !s.flame)}>Flame</button
  >
  <button class="chip" data-testid="views-menu" aria-expanded={menu} onclick={() => (menu = !menu)}
    >Views</button
  >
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
    position: fixed;
    left: 10px;
    top: calc(100px + env(safe-area-inset-top));
    z-index: 31;
    display: flex;
    gap: 6px;
    max-width: calc(100vw - 96px);
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    height: 30px;
    padding: 0 12px;
    border: 0;
    border-radius: 999px;
    background: var(--glass, rgba(255, 255, 255, 0.8));
    backdrop-filter: blur(8px);
    color: var(--ink, #1d2330);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
    box-shadow: 0 4px 14px rgba(60, 70, 50, 0.12);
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
  }
  @media (max-width: 759px) {
    .chips {
      top: calc(140px + env(safe-area-inset-top));
      max-width: calc(100vw - 20px);
    }
  }
  .menu {
    position: absolute;
    top: 34px;
    left: 0;
    display: grid;
    gap: 4px;
    min-width: 180px;
    padding: 6px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.95);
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
  .chips {
    position: fixed;
  }
</style>
