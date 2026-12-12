<script lang="ts">
  import { ACTIVE } from '../../game/model/active';
  import { stripCount } from '../../game/model/names';
  import { MAX_COUNT } from '../../game/model/placement';
  import { scopeState as s } from './scope.svelte';

  // Build: add or remove machines in a station group. A group is counted (statistics), never tracked one by one.
  // Moving a station is done on the Floor Plan: tap it, then drag it.
  let { onclose }: { onclose: () => void } = $props();
  const groups = $derived(
    ACTIVE.factory.components.filter((c) => c.type === 'machine' && c.count !== undefined),
  );
  const scenario = $derived(s.all.find((x) => x.id === s.scenarioId));
  const edited = $derived(
    Object.keys(s.edits.counts).length + Object.keys(s.edits.moves).length > 0,
  );
</script>

<aside class="build" role="dialog" aria-label="Build" data-testid="build-panel">
  <header>
    <b>Build · {scenario?.name ?? 'Free play'}</b>
    <button aria-label="Close Build" onclick={onclose}>×</button>
  </header>
  <p class="hint">
    Add machine: pick a type to add one unit to its group. To move a station, tap it on the floor,
    then drag it.
  </p>
  {#each groups as c (c.id)}
    {@const n = s.effectiveCount(c.id)}
    <div class="row" class:sel={s.selected === c.id} data-testid={'build-row-' + c.id}>
      <span class="nm">{stripCount(c.name)}</span>
      <button
        aria-label={'Remove one ' + stripCount(c.name)}
        data-testid={'build-remove-' + c.id}
        disabled={n <= 1}
        onclick={() => s.addMachines(c.id, -1)}>−</button
      >
      <output data-testid={'build-count-' + c.id}>{n}</output>
      <button
        aria-label={'Add one ' + stripCount(c.name)}
        data-testid={'build-add-' + c.id}
        disabled={n >= MAX_COUNT}
        onclick={() => s.addMachines(c.id, 1)}>+ Add</button
      >
    </div>
  {/each}
  {#if edited}<button class="reset" data-testid="build-reset" onclick={() => s.resetEdits()}
      >Reset my changes</button
    >{/if}
</aside>

<style>
  .build {
    position: fixed;
    z-index: 72;
    right: 76px;
    top: calc(64px + env(safe-area-inset-top));
    width: min(340px, calc(100vw - 96px));
    max-height: calc(100dvh - var(--bottom-h, 0px) - 90px);
    overflow: auto;
    padding: 12px 14px;
    border-radius: 16px;
    background: #fff;
    box-shadow: 0 10px 30px rgba(40, 50, 40, 0.22);
    color: #1d2330;
    font-size: 13px;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  header button {
    border: 0;
    background: transparent;
    font-size: 22px;
    cursor: pointer;
  }
  .hint {
    margin: 6px 0 8px;
    opacity: 0.7;
    font-size: 12px;
  }
  .row {
    display: grid;
    grid-template-columns: 1fr auto auto auto;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    border-radius: 10px;
    background: #f7f5ee;
    margin-top: 6px;
  }
  .row.sel {
    outline: 2px solid #e9a93b;
  }
  .row button {
    min-width: 36px;
    height: 32px;
    border: 0;
    border-radius: 999px;
    padding: 0 10px;
    background: #ffe2a8;
    font: inherit;
    cursor: pointer;
  }
  .row button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  output {
    min-width: 24px;
    text-align: center;
    font-weight: 700;
  }
  .reset {
    margin-top: 10px;
    height: 32px;
    border: 0;
    border-radius: 999px;
    padding: 0 12px;
    background: #eee;
    font: inherit;
    cursor: pointer;
  }
  @media (max-width: 759px) {
    .build {
      right: 8px;
      left: 8px;
      top: auto;
      bottom: calc(var(--bottom-h, 0px) + 8px);
      width: auto;
      max-height: calc(100dvh - var(--bottom-h, 0px) - 220px);
    }
  }
</style>
