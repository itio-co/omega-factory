<script lang="ts">
  import { ACTIVE } from '../../game/model/active';
  import { scopeBalance, scopeView } from '../../game/model/scope';
  import { scopeState as s } from './scope.svelte';

  // The compact scope bar: the Scenario picker (saved scopes), the Place filter, Save and the Flame view toggle.
  // The Outer line shows the aggregate rates of everything outside the scope.
  const places = ACTIVE.world.sites;
  const place = $derived(s.scope.places?.[0] ?? '');
  const view = $derived(scopeView(ACTIVE, s.scope));
  const rate = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
  const outer = $derived({
    i: rate(view.inbound),
    o: rate(view.outbound),
    n: ACTIVE.C.objects.size - view.inside.size,
  });
  const bal = $derived(scopeBalance(view));
  let naming = $state(false),
    name = $state('');
</script>

<div class="scopebar" role="group" aria-label="Scope" data-testid="scopebar">
  <label
    >Scenario
    <select
      aria-label="Scenario"
      value={s.scenarioId}
      onchange={(e) => s.select(e.currentTarget.value)}
    >
      <option value="">All (no scope)</option>
      {#each s.all as sc (sc.id)}<option value={sc.id}>{sc.name ?? sc.id}</option>{/each}
    </select></label
  >
  <label
    >Place
    <select
      aria-label="Place"
      value={place}
      onchange={(e) => {
        const v = e.currentTarget.value;
        s.scenarioId = '';
        s.set({ ...s.scope, places: v ? [v] : undefined });
      }}
    >
      <option value="">All places</option>
      {#each places as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
    </select></label
  >
  {#if naming}
    <input aria-label="Scenario name" placeholder="Name" bind:value={name} />
    <button
      disabled={!name.trim()}
      onclick={() => {
        s.save(name.trim());
        naming = false;
        name = '';
      }}>Save</button
    >
  {:else}<button onclick={() => (naming = true)} title="Save this scope as a Scenario"
      >Save as…</button
    >{/if}
  <button
    class:on={s.flame}
    aria-pressed={s.flame}
    data-testid="flame-toggle"
    onclick={() => (s.flame = !s.flame)}>Flame</button
  >
  {#if view.inside.size < ACTIVE.C.objects.size}<span
      class="outer"
      data-testid="outer"
      title="Everything outside the scope is one Outer node"
      >Outer: {outer.n} things · in {outer.i.toFixed(2)}/s · out {outer.o.toFixed(2)}/s{bal.sum ===
      bal.total
        ? ''
        : ' !'}</span
    >{/if}
</div>

<style>
  .scopebar {
    position: fixed;
    left: 12px;
    bottom: calc(12px + env(safe-area-inset-bottom));
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    z-index: 30;
    font-size: 12px;
    max-width: min(320px, 30vw);
  }
  label {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  select,
  input,
  button {
    height: 28px;
    border: 0;
    border-radius: 999px;
    padding: 0 10px;
    background: rgba(255, 255, 255, 0.55);
    color: inherit;
    font: inherit;
  }
  button.on {
    background: #fff;
    font-weight: 600;
  }
  .outer {
    opacity: 0.8;
  }
  @media (max-width: 700px) {
    .scopebar {
      max-width: 94vw;
      bottom: calc(64px + env(safe-area-inset-bottom));
    }
  }
</style>
