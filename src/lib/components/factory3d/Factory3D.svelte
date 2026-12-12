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
  import { view } from './view.svelte';
  let {
    onclose,
    start = 'world',
    shell = false,
    children,
  }: {
    onclose?: () => void;
    start?: ViewMode;
    shell?: boolean;
    children?: import('svelte').Snippet;
  } = $props();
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
    const show = async (nav: Nav) => {
      const my = ++gen;
      const core = await import('./scene/core');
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
    <FlowChips /><ScopeBar />{#if scopeState.flame}<FlameView />{/if}<TimeBar
    />{@render children?.()}
  </div>
</div>
