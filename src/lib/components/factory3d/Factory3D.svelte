<script lang="ts">
  import { onMount } from 'svelte';
  import './scene/factory3d.css';
  import TimeBar from './TimeBar.svelte';
  import FlowChips from './FlowChips.svelte';
  import { parseNav, type Nav } from './nav';
  import { view } from './view.svelte';
  let { onclose }: { onclose: () => void } = $props();
  let root: HTMLDivElement;
  let mode = $state<'world' | 'board'>('world');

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
      stage.id = 'stage';
      stage.setAttribute('aria-label', nav.mode === 'world' ? 'World map' : 'Factory board');
      root.prepend(stage);
      if (nav.mode === 'world') {
        const { startGlobe } = await import('./scene/globe');
        if (my !== gen) return;
        const g = startGlobe(stage);
        if (!g) return;
        current = g;
        g.hud?.addTool('back', 'Back to the factory', onclose);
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
        b.hud.addTool('back', 'Back to the factory', onclose);
        view.space = 'site:' + (nav.params.get('site') ?? 'f1');
      }
    };
    void show({ mode: 'world', params: new URLSearchParams() });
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

<div class="f3d" bind:this={root} data-testid="factory3d" data-mode={mode}>
  <div class="keep"><FlowChips /><TimeBar /></div>
</div>
