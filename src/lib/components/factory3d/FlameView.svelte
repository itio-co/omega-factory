<script lang="ts">
  import { ACTIVE } from '../../game/model/active';
  import { buildFlame, findFlame, layoutFlame, type MetricSource } from '../../game/model/flame';
  import { scopeState as s } from './scope.svelte';
  import { applyOverrides } from '../../game/model/scope';

  // Flame Profiling: bars are the nested System hierarchy, width is the chosen metric. Click a bar to zoom, click
  // the top bar to zoom out. The metrics are YAML content; the Scope and the active Scenario's overrides apply.
  let zoom = $state('world'),
    chart = $state(false);
  const metric = $derived(ACTIVE.metrics.find((m) => m.id === s.metric) ?? ACTIVE.metrics[0]);
  const sc = $derived(s.all.find((x) => x.id === s.scenarioId));
  const model = $derived(sc ? applyOverrides(ACTIVE, sc) : ACTIVE);
  const tree = $derived(metric ? buildFlame(model, metric.source as MetricSource, s.scope) : null);
  const root = $derived(tree ? (findFlame(tree, zoom) ?? tree) : null);
  const rects = $derived(
    root ? layoutFlame(root, chart && metric?.source === 'time' ? 'chart' : 'graph') : [],
  );
  const rows = $derived(Math.max(1, ...rects.map((r) => r.depth + 1)));
  const fmt = (v: number) => (v >= 100 ? v.toFixed(0) : v.toFixed(2));
</script>

<section class="flame" data-testid="flame" aria-label="Flame Profiling">
  <header>
    <b>Flame</b>
    <label
      >Metric
      <select aria-label="Metric" bind:value={s.metric}>
        {#each ACTIVE.metrics as m (m.id)}<option value={m.id}>{m.name ?? m.id}</option>{/each}
      </select></label
    >
    {#if metric?.source === 'time'}<label
        ><input type="checkbox" bind:checked={chart} /> Time on x (flame chart)</label
      >{/if}
    {#if sc?.overrides?.length}<span class="tag">What-if: {sc.name ?? sc.id}</span>{/if}
    {#if root}<span class="tot">{root.name}: {fmt(root.value)} {metric?.unit ?? ''}</span>{/if}
  </header>
  {#if rects.length > 1}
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
      Nothing to profile for this metric in this scope. Load a pack with station times, for example
      packs/v8-line.yaml.
    </p>{/if}
</section>

<style>
  .flame {
    position: fixed;
    left: 50%;
    transform: translateX(-50%);
    bottom: calc(92px + env(safe-area-inset-bottom));
    width: min(960px, 94vw);
    padding: 8px 10px 10px;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.82);
    backdrop-filter: blur(8px);
    z-index: 40;
    font-size: 12px;
    color: #1d2330;
  }
  @media (max-width: 759px) {
    /* The mobile dock sits at the bottom; keep the Flame panel above it so the dock stays tappable. */
    .flame {
      bottom: calc(150px + env(safe-area-inset-bottom));
    }
  }
  header {
    display: flex;
    gap: 10px;
    align-items: center;
    margin-bottom: 6px;
  }
  .tot {
    margin-left: auto;
  }
  .tag {
    background: #ffd36b;
    border-radius: 999px;
    padding: 1px 8px;
  }
  .bars {
    position: relative;
  }
  .bar {
    position: absolute;
    height: 24px;
    border: 1px solid rgba(255, 255, 255, 0.8);
    border-radius: 4px;
    background: #f5a35c;
    overflow: hidden;
    white-space: nowrap;
    text-align: left;
    padding: 0 6px;
    cursor: pointer;
    color: inherit;
    font: inherit;
  }
  .l-world {
    background: #f2c14e;
  }
  .l-place {
    background: #f5a35c;
  }
  .l-building {
    background: #ee8860;
  }
  .l-line {
    background: #e56f74;
  }
  .l-station {
    background: #c8688f;
    color: #fff;
  }
  .l-task {
    background: #9a6aa8;
    color: #fff;
  }
  .l-outer {
    background: #b8bcc6;
  }
  .empty {
    margin: 4px 0;
    opacity: 0.7;
  }
</style>
