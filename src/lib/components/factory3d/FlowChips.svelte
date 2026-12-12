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
    position: fixed;
    left: 50%;
    top: calc(64px + env(safe-area-inset-top));
    transform: translateX(-50%);
    display: flex;
    gap: 6px;
    z-index: 30;
  }
  button {
    height: 30px;
    padding: 0 12px;
    border: 0;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.55);
    color: inherit;
    font: inherit;
    font-size: 12px;
    opacity: 0.6;
    backdrop-filter: blur(8px);
  }
  button.on {
    opacity: 1;
    background: rgba(255, 255, 255, 0.9);
    font-weight: 600;
  }
</style>
