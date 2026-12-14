<script lang="ts">
  import { onMount } from 'svelte';
  import './scene/factory3d.css';
  import TimeBar from './TimeBar.svelte';
  import FlowChips from './FlowChips.svelte';
  import ScopeBar from './ScopeBar.svelte';
  import FlameView from './FlameView.svelte';
  import { scopeState } from './scope.svelte';
  import { untrack } from 'svelte';
  import { parseNav, type Nav, type ViewMode } from './nav';
  import PlaceView from './PlaceView.svelte';
  import Journey from './Journey.svelte';
  import StationTable from './StationTable.svelte';
  import { view } from './view.svelte';
  let {
    onclose,
    start = 'world',
    shell = false,
    children,
    top,
    bottom,
    time,
    speed,
  }: {
    onclose?: () => void;
    start?: ViewMode;
    shell?: boolean;
    children?: import('svelte').Snippet;
    /** Rows under the flow chips (model checks). */
    top?: import('svelte').Snippet;
    /** The dock, stacked above the time bar. */
    bottom?: import('svelte').Snippet;
    /** Controls inside the time bar (speed and Save in a game Scenario). */
    time?: import('svelte').Snippet<[() => void]>;
    /** Simulation speed shown on the time button. */
    speed?: number;
  } = $props();
  let bottomEl: HTMLDivElement | undefined = $state();
  let topEl: HTMLDivElement | undefined = $state();
  // The board reads the sim speed from the shared view (belt items move faster with it).
  $effect(() => {
    view.speed = speed ?? 1;
  });
  // The bottom stack (Flame, dock, time bar) is one column, so nothing overlaps. Sheets and panels sit above it.
  $effect(() => {
    if (!bottomEl || !root) return;
    const set = () => root.style.setProperty('--bottom-h', bottomEl!.offsetHeight + 'px');
    set();
    const ro = new ResizeObserver(set);
    ro.observe(bottomEl);
    return () => ro.disconnect();
  });
  // The Tree side panel (wide screens) starts under the top column.
  $effect(() => {
    if (!topEl || !root) return;
    const set = () =>
      root.style.setProperty('--top-h', topEl!.offsetTop + topEl!.offsetHeight + 'px');
    set();
    const ro = new ResizeObserver(set);
    ro.observe(topEl);
    return () => ro.disconnect();
  });
  let root: HTMLDivElement;
  // svelte-ignore state_referenced_locally
  let mode = $state<ViewMode>(start);
  let placeSite = $state('f1');
  let go = $state<(url: string) => void>(() => {});

  // Hosts the three.js scenes shared with the standalone preview pages. Map and board are one overlay: page
  // links switch the scene in place, and the time bar, flow filter, System and Tree grouping are shared.
  // Everything shown is a projection of engine state (ground truth), not in-game Information (decision 54).
  onMount(() => {
    let current: { dispose(): void } | null = null;
    let gen = 0;
    let coreMod: typeof import('./scene/core') | null = null;
    const show = async (nav: Nav) => {
      // A game Scenario stays on its one Floor Plan: no Place View, no World map. A navigation that is
      // ignored must not take a generation, or it would cancel a rebuild already under way.
      if (coreMod?.navLocked() && nav.mode !== 'floor') return;
      const my = ++gen;
      const core = (coreMod = await import('./scene/core'));
      // A newer show() started while this one awaited: it owns the stage now (a late older call would remove
      // the newer #stage and leave the board drawing into a detached div: a blank scene on phones).
      if (my !== gen) return;
      if (core.navLocked() && nav.mode !== 'floor') return;
      current?.dispose();
      current = null;
      root.querySelectorAll(':scope > :not(.keep)').forEach((el) => el.remove());
      core.setMountRoot(root);
      core.setPageParams(nav.params);
      core.setNavHook((url) => {
        const next = parseNav(url);
        if (next) void show(next);
      });
      mode = nav.mode;
      const stage = document.createElement('div');
      if (nav.mode === 'place') {
        // The Place View (site plot) is a Svelte view, not a three.js scene yet.
        placeSite = nav.params.get('site') ?? 'f1';
        view.space = 'site:' + placeSite;
        return;
      }
      stage.id = 'stage';
      stage.setAttribute('aria-label', nav.mode === 'world' ? 'World map' : 'Floor plan');
      root.prepend(stage);
      if (nav.mode === 'world') {
        const { startGlobe } = await import('./scene/globe');
        if (my !== gen) return;
        const g = startGlobe(stage);
        if (!g) return;
        current = g;
        if (onclose) g.hud?.addTool('back', 'Back to the factory', onclose);
        const sync = g.onSync;
        g.onSync = (ids: string[]) => {
          sync(ids);
          view.space = ids[0] ?? 'world';
        };
      } else {
        const { startBoard } = await import('./scene/board');
        if (my !== gen) return;
        const b = startBoard(stage);
        if (!b) return;
        current = b;
        if (onclose) b.hud.addTool('back', 'Back to the factory', onclose);
        view.space = 'site:' + (nav.params.get('site') ?? 'f1');
      }
    };
    go = (url) => {
      const next = parseNav(url);
      if (next) void show(next);
    };
    void show({ mode: start, params: new URLSearchParams() });
    // A game Scenario opens straight into its Floor Plan; a pack change rebuilds the current view.
    let seenRev = scopeState.modelRev;
    $effect(() => {
      const target = scopeState.openFloor;
      const rev = scopeState.modelRev;
      if (!target && rev === seenRev) return;
      untrack(() => {
        seenRev = rev;
        scopeState.openFloor = null;
        if (target) go(target);
        else if (mode !== 'place')
          go(mode === 'world' ? './world.html' : './index.html?site=' + placeSite);
      });
    });
    return () => {
      gen++;
      current?.dispose();
      void import('./scene/core').then((c) => {
        c.setMountRoot(null);
        c.setNavHook(null);
        c.setPageParams(null);
      });
    };
  });
</script>

<div class="f3d" class:shell bind:this={root} data-testid="factory3d" data-mode={mode}>
  <div class="keep">
    {#if mode === 'place'}<PlaceView
        site={placeSite}
        onfloor={(b, l) =>
          go('./index.html?from=place&site=' + placeSite + '&building=' + b + '&level=' + l)}
        onworld={() => go('./world.html?focus=site:' + placeSite + '&level=6')}
      />{/if}
    <div class="topstack" data-testid="topstack" bind:this={topEl}>
      {@render top?.()}<FlowChips />
    </div>
    <div class="bottomstack" data-testid="bottomstack" bind:this={bottomEl}>
      <ScopeBar />{#if scopeState.flame}<FlameView />{/if}{#if scopeState.tab === 'journey'}<Journey
        />{/if}{#if scopeState.tab === 'table'}<StationTable />{/if}{@render bottom?.()}<TimeBar
        extra={time}
        {speed}
      />
    </div>
    {@render children?.()}
  </div>
</div>

<style>
  /* Top-left column: flow chips, model checks, Scenario chips. Each takes its own row. */
  .topstack {
    position: fixed;
    z-index: 31;
    left: 10px;
    top: calc(64px + env(safe-area-inset-top));
    right: 96px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    pointer-events: none;
  }
  .topstack > :global(*) {
    pointer-events: auto;
    max-width: 100%;
  }
  /* Bottom column: Flame sheet, dock, time bar, stacked and opaque (never over each other). */
  .bottomstack {
    position: fixed;
    z-index: 35;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 0 8px calc(8px + env(safe-area-inset-bottom));
    pointer-events: none;
  }
  .bottomstack > :global(*) {
    pointer-events: auto;
  }
  @media (max-width: 1099px) {
    .topstack {
      right: 10px;
    }
  }
  /* Wide screens: the Place panel and map keys take the right edge, the station table the bottom-right corner. */
  @media (min-width: 1100px) {
    .topstack {
      right: 372px;
    }
    .bottomstack {
      right: 430px;
      align-items: flex-start;
      padding-left: 10px;
    }
  }
</style>
