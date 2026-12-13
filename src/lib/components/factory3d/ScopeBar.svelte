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
  // When the tabs do not fit (narrow phones), the row scrolls sideways: a fade and a › button show there is more.
  let rowEl: HTMLDivElement | undefined = $state();
  let more = $state(false);
  const measure = () => {
    if (rowEl) more = rowEl.scrollLeft + rowEl.clientWidth < rowEl.scrollWidth - 2;
  };
  $effect(() => {
    if (!rowEl) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(rowEl);
    for (const c of rowEl.children) ro.observe(c);
    return () => ro.disconnect();
  });
  function leave() {
    if (confirm('Back to the Scenario page?')) backToScenarios();
  }
  function flame() {
    if (!s.flame) {
      s.closeTree?.();
      s.closeSheet?.();
    }
    if (!s.flame && s.panel === 'build') s.panel = '';
    if (!s.flame) s.tab = '';
    s.flame = !s.flame;
  }
  // Journey and Table share the bottom strip with the Flame: one panel at a time.
  function tab(t: 'journey' | 'table') {
    if (s.tab !== t) {
      s.flame = false;
      if (s.panel === 'build') s.panel = '';
      s.closeTree?.();
      s.closeSheet?.();
    }
    s.tab = s.tab === t ? '' : t;
  }
  function build() {
    if (s.panel !== 'build') {
      s.flame = false;
      s.tab = '';
      s.closeTree?.();
      s.closeSheet?.();
    }
    s.panel = s.panel === 'build' ? '' : 'build';
  }
</script>

<div class="chips" data-testid="scenario-chip-row" role="tablist" aria-label="Panels">
  <div class="row" class:more bind:this={rowEl} onscroll={measure}>
    <button
      class="chip name"
      data-testid="scenario-chip"
      onclick={leave}
      title="Back to the Scenario page"
    >
      <span class="lbl" aria-label="Scenario">‹</span><b>{active?.name ?? 'Free play'}</b>
    </button>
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
      class:on={s.tab === 'journey'}
      aria-pressed={s.tab === 'journey'}
      data-testid="journey-toggle"
      onclick={() => tab('journey')}>Journey</button
    >
    <button
      class="chip tabletab"
      class:on={s.tab === 'table'}
      aria-pressed={s.tab === 'table'}
      data-testid="table-toggle"
      onclick={() => tab('table')}>Stations</button
    >
    <button
      class="chip"
      data-testid="views-menu"
      aria-expanded={menu}
      onclick={() => (menu = !menu)}>Views</button
    >
  </div>
  {#if more}<button
      class="morebtn"
      data-testid="tabs-more"
      aria-label="More tabs"
      onclick={() => rowEl?.scrollBy({ left: 140, behavior: 'smooth' })}>›</button
    >{/if}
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
  /* The bottom tab strip: Scenario, Flame, Build, Quests, Journey, Stations, Views (scrolls sideways). */
  .chips {
    position: relative;
    max-width: 100%;
  }
  .row {
    display: flex;
    gap: 6px;
    max-width: 100%;
    overflow-x: auto;
    scrollbar-width: none;
    padding: 1px 1px 3px;
  }
  .row::-webkit-scrollbar {
    display: none;
  }
  /* More tabs off to the right: the row fades out under a › button. */
  .row.more {
    mask-image: linear-gradient(to right, #000 calc(100% - 44px), transparent calc(100% - 8px));
  }
  .morebtn {
    position: absolute;
    right: 0;
    top: 1px;
    width: 28px;
    height: 30px;
    border: 1px solid var(--line);
    border-radius: var(--r-ctl);
    background: var(--card);
    color: var(--accent);
    font: inherit;
    font-size: 16px;
    font-weight: 700;
    line-height: 1;
    box-shadow: var(--shadow);
    cursor: pointer;
  }
  /* Narrow phones: tighter tabs, so the whole row fits on most of them. */
  @media (max-width: 480px) {
    .row {
      gap: 4px;
    }
    .chip {
      padding: 0 8px;
    }
  }
  .chip.name {
    max-width: 220px;
  }
  /* The docked station table already shows on wide screens. */
  @media (min-width: 1100px) {
    .chip.tabletab {
      display: none;
    }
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
  .chip .lbl,
  .chip {
    white-space: nowrap;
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
    bottom: calc(100% + 6px);
    right: 0;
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
