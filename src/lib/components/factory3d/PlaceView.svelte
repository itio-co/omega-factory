<script lang="ts">
  import { onMount } from 'svelte';
  import { ACTIVE } from '../../game/model/active';
  import { onShared, setShared, shared } from './scene/core';
  let {
    site,
    onfloor,
    onworld,
  }: { site: string; onfloor: (building: string, level: number) => void; onworld: () => void } =
    $props();
  const place = $derived(ACTIVE.world.sites.find((s) => s.id === site));
  const kind = $derived(ACTIVE.world.placeKinds.find((k) => k.id === place?.type));
  // Placeholder: buildings come from the layout once Place layouts exist in YAML (docs/adr/0001, Place View).
  // Until then a Place with an inside view has one building, one level, whose Floor Plan is the factory board.
  const buildings = $derived(
    kind?.inside === 'board' && ACTIVE.factory.site === site
      ? [{ id: site, name: place?.name ?? site, levels: 1 }]
      : [],
  );
  let system = $state(shared.system ?? ACTIVE.systems[0]?.id ?? '');
  onMount(() => onShared(() => (system = shared.system ?? system)));
</script>

<section class="placeview" data-testid="place-view" aria-label="Place View">
  <div class="body">
    <nav class="trail" aria-label="Where you are">
      <button onclick={onworld}>World map</button><span>›</span><b>{place?.name ?? site}</b>
      <span>›</span><span>Floor plan</span>
    </nav>
    <h2>{place?.name ?? site}<small>{kind?.name ?? 'Place'} · Place View</small></h2>
    {#if ACTIVE.systems.length}<label class="sys"
        >System
        <select bind:value={system} onchange={() => setShared({ system })} aria-label="System">
          {#each ACTIVE.systems as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
        </select></label
      >{/if}
    <div class="plot" aria-label="Site plot (not built yet)">
      <p>
        Site plot: buildings, yards, parking, docks and the paths between them. The fence is the
        System boundary.
      </p>
      <small>Planned. The editor is a later slice.</small>
    </div>
    <h3>Buildings</h3>
    <ul>
      {#each buildings as b (b.id)}
        {#each { length: b.levels } as _, i (i)}
          <li>
            <span>{b.name} · level {i + 1}</span>
            <button onclick={() => onfloor(b.id, i + 1)}>Open Floor Plan</button>
          </li>
        {/each}
      {:else}
        <li class="none">No inside view for this kind of Place yet.</li>
      {/each}
    </ul>
  </div>
</section>

<style>
  .placeview {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    /* Starts under the top column and ends above the bottom column, so scrolling never slides under them. */
    padding: calc(var(--top-h, 112px) + 12px) 24px calc(var(--bottom-h, 100px) + 12px);
    overflow: clip;
    background: var(--canvas);
    color: var(--ink);
  }
  .body {
    display: grid;
    align-content: start;
    gap: 12px;
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
  .trail {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    color: var(--muted);
  }
  .trail button,
  li button {
    border: 1px solid var(--line);
    border-radius: var(--r-ctl);
    padding: 6px 12px;
    background: var(--card);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  li button {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
    font-weight: 600;
  }
  h2 {
    margin: 0;
    font-size: 22px;
    font-weight: 800;
    letter-spacing: -0.01em;
  }
  h2 small {
    display: block;
    font-size: 12px;
    font-weight: 400;
    color: var(--muted);
  }
  h3 {
    margin: 8px 0 0;
    font-size: 14px;
  }
  .sys {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 12px;
  }
  .plot {
    display: grid;
    place-items: center;
    min-height: 180px;
    padding: 16px;
    border: 1.5px dashed var(--faint);
    border-radius: var(--r-card);
    text-align: center;
    color: var(--muted);
  }
  ul {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 10px 14px;
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background: var(--card);
    box-shadow: var(--shadow);
  }
  .none {
    color: var(--muted);
  }
</style>
