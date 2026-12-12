<script lang="ts">
  import { onMount } from 'svelte';
  import './scene/factory3d.css';
  import TimeBar from './TimeBar.svelte';
  import { view } from './view.svelte';
  let { onclose, onboard }: { onclose: () => void; onboard?: (url: string) => void } = $props();
  let root: HTMLDivElement;
  let stage: HTMLDivElement;

  // The globe is a three.js scene class shared with the standalone preview pages; this component hosts it,
  // mounts its HUD inside the overlay and routes its page links back to the app.
  onMount(() => {
    let disposed = false;
    let globe: { dispose(): void; onSync: (ids: string[]) => void } | null = null;
    void (async () => {
      const core = await import('./scene/core');
      core.setMountRoot(root);
      core.setNavHook((url) => (onboard ? onboard(url) : undefined));
      const { startGlobe } = await import('./scene/globe');
      if (disposed) return;
      const g = startGlobe(stage);
      globe = g;
      if (g) {
        g.hud?.addTool('back', 'Back to the factory', onclose);
        const sync = g.onSync;
        g.onSync = (ids: string[]) => {
          sync(ids);
          view.space = ids[0] ?? 'world';
        };
      }
    })();
    return () => {
      disposed = true;
      globe?.dispose();
      void import('./scene/core').then((c) => {
        c.setMountRoot(null);
        c.setNavHook(null);
      });
    };
  });
</script>

<div class="f3d" bind:this={root} data-testid="world-map">
  <div id="stage" bind:this={stage} aria-label="World map"></div>
  <TimeBar />
</div>
