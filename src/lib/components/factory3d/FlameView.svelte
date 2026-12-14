<script lang="ts">
  import { ACTIVE } from '../../game/model/active';
  import { buildFlame, findFlame, layoutFlame, type MetricSource } from '../../game/model/flame';
  import { scopeState as s } from './scope.svelte';
  import { applyOverrides } from '../../game/model/scope';

  // Flame Profiling: bars are the nested System hierarchy, width is the chosen metric. Click a bar to zoom, click
  // the top bar to zoom out. The metrics are YAML content; the Scope and the active Scenario's overrides apply.
  let zoom = $state('world'),
    chart = $state(false),
    // Folded to its header (phones: the bars would cover the board).
    folded = $state(false);
  const metric = $derived(ACTIVE.metrics.find((m) => m.id === s.metric) ?? ACTIVE.metrics[0]);
  const sc = $derived(s.all.find((x) => x.id === s.scenarioId));
  // The Scenario's changes and the player's own (added machines) both count.
  const model = $derived(s.effective ? applyOverrides(ACTIVE, s.effective) : ACTIVE);
  const tree = $derived(metric ? buildFlame(model, metric.source as MetricSource, s.scope) : null);
  const root = $derived(tree ? (findFlame(tree, zoom) ?? tree) : null);
  const rects = $derived(
    root ? layoutFlame(root, chart && metric?.source === 'time' ? 'chart' : 'graph') : [],
  );
  const rows = $derived(Math.max(1, ...rects.map((r) => r.depth + 1)));
  // A metric with no data here (for example lead time on a pack without station times) falls back to one that has.
  $effect(() => {
    if (root && root.value > 0) return;
    const alt = ACTIVE.metrics.find(
      (m) => m.id !== s.metric && buildFlame(model, m.source as MetricSource, s.scope).value > 0,
    );
    if (alt) s.metric = alt.id;
  });
  const fmt = (v: number) => (v >= 100 ? v.toFixed(0) : v.toFixed(2));
</script>

<section class="flame" class:folded data-testid="flame" aria-label="Flame Profiling">
  <header>
    <button
      class="fold"
      data-testid="flame-fold"
      aria-expanded={!folded}
      aria-label={folded ? 'Show the Flame bars' : 'Fold the Flame to its header'}
      onclick={() => (folded = !folded)}
      ><span aria-hidden="true">{folded ? '▸' : '▾'}</span> <b>Flame</b></button
    >
    <label
      >Metric
      <select aria-label="Metric" bind:value={s.metric}>
        {#each ACTIVE.metrics as m (m.id)}<option value={m.id}>{m.name ?? m.id}</option>{/each}
      </select></label
    >
    {#if metric?.source === 'time'}<label
        ><input type="checkbox" bind:checked={chart} /> Time on x (flame chart)</label
      >{/if}
    {#if sc?.overrides?.length}<span class="whatif">What-if: {sc.name ?? sc.id}</span>{/if}
    {#if root}<span class="tot">{root.name}: {fmt(root.value)} {metric?.unit ?? ''}</span>{/if}
  </header>
  {#if folded}{:else if rects.length > 1}
    <div class="bars" style:height="{rows * 26}px">
      {#each rects as r (r.id)}
        <button
          class="bar l-{r.level}"
          style:left="{r.x0 * 100}%"
          style:width="{(r.x1 - r.x0) * 100}%"
          style:top="{r.depth * 26}px"
          title="{r.name}: {fmt(r.value)} {metric?.unit ?? ''}"
          data-testid="flame-bar"
          onclick={() => (zoom = r.id === root?.id ? 'world' : r.id)}><span>{r.name}</span></button
        >
      {/each}
    </div>
  {:else}<p class="empty">
      Nothing to profile for this metric in this scope. Try another metric.
    </p>{/if}
</section>

<style>
  .flame {
    box-sizing: border-box;
    width: min(960px, 100%);
    max-height: min(26vh, 240px);
    overflow: auto;
    padding: 8px 10px 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background: var(--card);
    box-shadow: var(--shadow);
    font-size: 12px;
    color: var(--ink);
  }
  .fold {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    padding: 0 6px 0 2px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  .fold:hover {
    background: var(--line-2);
  }
  .folded header {
    margin-bottom: 0;
  }
  /* Phones: a shorter panel, so the board keeps most of the screen. */
  @media (max-width: 640px) {
    .flame {
      max-height: min(17vh, 150px);
      padding: 6px 8px 8px;
    }
  }
  header {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 10px;
    align-items: center;
    margin-bottom: 6px;
    color: var(--ink-2);
  }
  header select {
    height: 24px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--line-2);
    color: var(--ink);
    font: inherit;
  }
  .tot {
    margin-left: auto;
    color: var(--muted);
  }
  .whatif {
    background: var(--warn-soft);
    color: var(--warn);
    font-weight: 600;
    border-radius: 5px;
    padding: 1px 7px;
  }
  .bars {
    position: relative;
  }
  .bar {
    position: absolute;
    height: 24px;
    border: 1px solid var(--card);
    border-radius: 5px;
    background: #8aa3ff;
    overflow: hidden;
    white-space: nowrap;
    text-align: left;
    padding: 0 6px;
    cursor: pointer;
    color: inherit;
    font: inherit;
  }
  /* One blue ramp, light (world) to deep (task). */
  .l-world {
    background: #dbe3ff;
  }
  .l-place {
    background: #c3d0ff;
  }
  .l-building {
    background: #a7baff;
  }
  .l-line {
    background: #8aa3ff;
  }
  .l-station {
    background: #5b7bff;
    color: #fff;
  }
  .l-task {
    background: #2f55e6;
    color: #fff;
  }
  .l-outer {
    background: var(--line);
    color: var(--muted);
  }
  .empty {
    margin: 4px 0;
    color: var(--muted);
  }
</style>
