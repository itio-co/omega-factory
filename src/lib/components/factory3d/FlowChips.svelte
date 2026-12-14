<script lang="ts">
  import { onMount } from 'svelte';
  import { onShared, setShared, shared } from './scene/core';
  import { ACTIVE } from '../../game/model/active';
  // Root flow kinds and their names come from the YAML packs (flowKinds), not from code.
  const roots = ACTIVE.kindTree.map((k) => ({
    id: k.id as keyof typeof shared.flow,
    name: k.name ?? k.id,
  }));
  let flow = $state({ ...shared.flow });
  onMount(() => onShared(() => (flow = { ...shared.flow })));
</script>

<div class="flowchips" role="group" aria-label="Flow kinds">
  {#each roots as r (r.id)}<button
      class:on={flow[r.id]}
      aria-pressed={flow[r.id]}
      data-testid={'flow-' + r.id}
      onclick={() => setShared({ flow: { ...shared.flow, [r.id]: !shared.flow[r.id] } })}
      >{r.name}</button
    >{/each}
</div>

<style>
  .flowchips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  button {
    height: 30px;
    padding: 0 11px;
    border: 1px solid var(--line);
    border-radius: var(--r-ctl);
    background: var(--card);
    box-shadow: var(--shadow);
    color: var(--faint);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
  }
  button.on {
    border-color: var(--accent-soft);
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
  }
</style>
