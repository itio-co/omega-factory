<script lang="ts">
  import { onMount } from 'svelte';
  import {
    ChevronDown,
    Cog,
    Factory,
    Flame,
    House,
    Layers,
    Minus,
    Package,
    Pickaxe,
    Plus,
    Search,
    Warehouse,
  } from '@lucide/svelte';
  import { facts, rateText, tone } from './nuri.svelte';
  import { scopeState } from './scope.svelte';
  import { view } from './view.svelte';
  import StationTable from './StationTable.svelte';
  // The console chrome around the Floor Plan: the top bar's centre (search, Place pill, speed, LIVE), the Site
  // flow card, the Place panel, the map control stack and the station table. Read-only except the speed keys.
  let { session }: { session: { speed: number } } = $props();
  const f = $derived(facts());
  const code = $derived((view.space.split(':')[1] ?? 'f1').toUpperCase());
  let el: HTMLDivElement;
  let q = $state('');
  let flowOpen = $state(
    typeof matchMedia === 'undefined' || matchMedia('(min-width: 760px)').matches,
  );
  let labels = $state<'all' | 'stations' | 'belts'>('all');
  let clock = $state('');
  const tick = () =>
    (clock = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  onMount(() => {
    tick();
    const t = setInterval(tick, 20_000);
    return () => clearInterval(t);
  });
  $effect(() => {
    const root = el?.closest<HTMLElement>('.f3d');
    if (root) root.dataset.labels = labels;
  });
  const root = () => el.closest<HTMLElement>('.f3d')!;
  // Zoom keys send the same wheel step the map takes from a mouse (instant: the camera has no damping).
  function zoom(dir: 1 | -1) {
    const c = root().querySelector('#stage canvas');
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: dir * -240,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2,
        bubbles: true,
        cancelable: true,
      }),
    );
  }
  const home = () => root().querySelector<HTMLButtonElement>('.hud-top [data-act=fit]')?.click();
  // Search opens the Tree with the text in its find box.
  function find(e: SubmitEvent) {
    e.preventDefault();
    const tree = root().querySelector('.tree.open');
    if (!tree) root().querySelector<HTMLButtonElement>('[aria-label="Tree view"]')?.click();
    requestAnimationFrame(() => {
      const inp = root().querySelector<HTMLInputElement>('.tree input');
      if (!inp) return;
      inp.value = q;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  const icon = (i: number) => [Pickaxe, Flame, Cog, Warehouse, Factory, Layers][i % 6];
</script>

<div class="nuri" bind:this={el}>
  <div class="bar-mid">
    <form class="search" role="search" onsubmit={find}>
      <Search size={15} />
      <input bind:value={q} placeholder="Search stations, belts…" aria-label="Search" />
      <kbd>/</kbd>
    </form>
    <div class="place" title="The Place this Floor Plan belongs to">
      <span class="code">{code}</span>
      <span class="pt">
        <b>{f.scenario?.name ?? 'Free play'}</b>
        <small>{f.stations.length} stations · {Math.round(f.out)}/min out</small>
      </span>
      <ChevronDown size={14} />
    </div>
    <div class="speedseg" role="group" aria-label="Top bar speed">
      {#each [1, 2, 4, 8] as s (s)}<button
          class:on={session.speed === s}
          aria-pressed={session.speed === s}
          aria-label="Speed {s}×"
          onclick={() => (session.speed = s)}>×{s}</button
        >{/each}
    </div>
    <span class="live"><i></i>LIVE {clock}</span>
  </div>

  <section class="flow card" class:open={flowOpen} data-testid="site-flow" aria-label="Site flow">
    <button class="head" aria-expanded={flowOpen} onclick={() => (flowOpen = !flowOpen)}>
      <b>Site flow</b><small>{f.stages.length} stages</small><ChevronDown size={16} />
    </button>
    {#if flowOpen}
      <ul>
        {#each f.stages as st, i (st.id)}
          {@const Icon = icon(i)}
          <li>
            <span class="tile"><Icon size={16} /></span>
            <span class="nm"
              ><b>{st.name}</b><small
                >{st.stations.map((s) => s.name).join(' · ') || 'No stations'}</small
              ></span
            >
            <span class="ct"
              ><b>{st.running}/{st.stations.length}</b><small>{rateText(st.rate)}</small></span
            >
          </li>
        {/each}
      </ul>
      <p class="foot">Steady-state line · rates per {view.levelName.toLowerCase()}</p>
    {/if}
  </section>

  <aside class="placepanel card" data-testid="place-panel" aria-label="Place details">
    <header>
      <span class="badge"><Warehouse size={20} /></span>
      <span class="pt">
        <small class="kick">FLOOR PLAN · {code}</small>
        <b>{f.scenario?.name ?? 'Free play'}</b>
      </span>
    </header>
    <p class="state">
      <em class="pill {f.bottleneck ? 'warn' : 'ok'}"
        >{f.bottleneck ? 'Bottleneck' : 'Normal ops'}</em
      >
      {f.stations.filter((s) => s.status !== 'Idle').length}/{f.stations.length} stations running
    </p>
    <div class="tiles">
      <div>
        <small>Output / min</small><b>{Math.round(f.out)}<em>/ {f.target ?? '–'}</em></b>
        <span class="bar"
          ><span style:width={Math.min(100, (f.out / Math.max(1, f.target ?? f.out)) * 100) + '%'}
          ></span></span
        >
      </div>
      <div>
        <small>Utilization</small><b>{Math.round(f.util * 100)}<em>%</em></b>
        <span class="bar"><span style:width={f.util * 100 + '%'}></span></span>
      </div>
      <div>
        <small>Belts</small><b
          >{f.belts.filter((b) => b.rate > 1e-9).length}<em>/ {f.belts.length}</em></b
        >
      </div>
      <div>
        <small>Stages</small><b>{f.stages.length}</b>
      </div>
    </div>
    <h4><span>Key items</span><span>Rate</span></h4>
    <ul>
      {#each f.stations.filter((s, i, a) => s.cargo && a.findIndex((x) => x.cargo === s.cargo) === i) as s (s.id)}
        <li>
          <span class="tile sm"><Package size={14} /></span>
          <span class="nm">{s.cargo}</span>
          <span class="rt">{rateText(s.rate)}</span>
          <em class="pill {tone(s.status)}"
            >{s.status === 'Running' ? 'OK' : s.status === 'Starved' ? 'Low' : s.status}</em
          >
        </li>
      {/each}
    </ul>
  </aside>

  <div class="mapstack" role="group" aria-label="Map controls">
    <div class="keys">
      <button aria-label="Zoom in" title="Zoom in" onclick={() => zoom(1)}
        ><Plus size={18} /></button
      >
      <button aria-label="Zoom out" title="Zoom out" onclick={() => zoom(-1)}
        ><Minus size={18} /></button
      >
      <button aria-label="Home view" title="Home view" onclick={home}><House size={17} /></button>
    </div>
    <div class="labelseg" role="group" aria-label="Labels">
      <small>Labels</small>
      {#each [['stations', 'Stations'], ['belts', 'Belts'], ['all', 'All']] as [id, nm] (id)}<button
          class:on={labels === id}
          aria-pressed={labels === id}
          onclick={() => (labels = id as typeof labels)}>{nm}</button
        >{/each}
    </div>
  </div>

  <div class="dockedtable"><StationTable docked /></div>
</div>

<style>
  .card {
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background: var(--card);
    box-shadow: var(--shadow);
    color: var(--ink);
  }
  .tile,
  .badge {
    display: grid;
    place-items: center;
    flex: none;
    background: var(--accent-soft);
    color: var(--accent);
  }
  .tile {
    width: 30px;
    height: 30px;
    border-radius: 8px;
  }
  /* ---- top bar centre (wide screens only; the hud's brand and tools sit at its ends) ---- */
  .bar-mid {
    position: fixed;
    z-index: 32;
    top: calc(env(safe-area-inset-top) + 8px);
    left: 50%;
    transform: translateX(-50%);
    display: none;
    align-items: center;
    gap: 8px;
    height: 40px;
  }
  .search {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 250px;
    height: 36px;
    padding: 0 8px 0 10px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--card);
    color: var(--muted);
  }
  .search input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 13px;
  }
  kbd {
    padding: 0 5px;
    border: 1px solid var(--line);
    border-radius: 4px;
    font: 11px inherit;
    color: var(--faint);
  }
  .place {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 40px;
    padding: 0 10px 0 4px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--card);
    color: var(--muted);
    max-width: 260px;
  }
  .code {
    padding: 4px 7px;
    border-radius: 6px;
    background: var(--accent);
    color: #fff;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.04em;
  }
  .pt {
    display: grid;
    min-width: 0;
    line-height: 1.2;
  }
  .pt b,
  .pt small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pt b {
    color: var(--ink);
    font-size: 13px;
  }
  .pt small {
    font-size: 11px;
  }
  .speedseg,
  .labelseg {
    display: flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--card);
  }
  .speedseg button,
  .labelseg button {
    height: 30px;
    min-width: 32px;
    padding: 0 6px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .speedseg button.on {
    background: var(--track);
    color: var(--ink);
  }
  .live {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding: 0 12px;
    border-radius: 10px;
    background: var(--ok-soft);
    color: var(--ok);
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
  }
  .live i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--ok);
    box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.18);
  }
  @media (min-width: 1100px) {
    .bar-mid {
      display: flex;
    }
  }
  @media (max-width: 1379px) {
    .search {
      display: none;
    }
  }

  /* ---- Site flow ---- */
  .flow {
    position: fixed;
    z-index: 31;
    left: 10px;
    top: calc(var(--top-h, 180px) + 8px);
    width: 240px;
    max-height: calc(100dvh - var(--top-h, 180px) - var(--bottom-h, 100px) - 24px);
    overflow: auto;
    font-size: 12px;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 10px 12px;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  .head b {
    font-size: 13px;
  }
  .head small {
    margin-right: auto;
    color: var(--faint);
  }
  .flow.open .head :global(svg) {
    transform: rotate(180deg);
  }
  .flow ul,
  .placepanel ul {
    margin: 0;
    padding: 0 6px 4px;
    list-style: none;
  }
  .flow li {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 7px 6px;
  }
  .nm {
    display: grid;
    flex: 1;
    min-width: 0;
  }
  .nm b,
  .nm small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .nm small,
  .ct small {
    color: var(--muted);
    font-size: 11px;
  }
  .ct {
    display: grid;
    justify-items: end;
    font-variant-numeric: tabular-nums;
  }
  .foot {
    margin: 0;
    padding: 8px 12px 10px;
    border-top: 1px solid var(--line-2);
    color: var(--faint);
    font-size: 11px;
  }
  /* The Tree takes the left column while it is open. */
  :global(.f3d:has(.tree.open)) .flow,
  :global(.f3d:not([data-mode='floor'])) .flow,
  :global(.f3d:not([data-mode='floor'])) .placepanel,
  :global(.f3d:not([data-mode='floor'])) .mapstack,
  :global(.f3d:not([data-mode='floor'])) .dockedtable {
    display: none;
  }

  /* ---- Place panel (wide screens) ---- */
  .placepanel {
    position: fixed;
    z-index: 31;
    top: calc(env(safe-area-inset-top) + 64px);
    right: 10px;
    width: 300px;
    max-height: calc(100dvh - 64px - 280px);
    overflow: auto;
    display: none;
    padding: 12px 12px 8px;
    font-size: 12px;
  }
  .placepanel header {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .badge {
    width: 40px;
    height: 40px;
    border-radius: 10px;
  }
  .kick {
    color: var(--accent) !important;
    font-size: 10px !important;
    font-weight: 700;
    letter-spacing: 0.06em;
  }
  .placepanel .pt b {
    font-size: 15px;
    font-weight: 800;
  }
  .state {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 10px 0;
    color: var(--muted);
  }
  .tiles {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .tiles > div {
    display: grid;
    gap: 3px;
    padding: 9px 10px;
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  .tiles small {
    color: var(--muted);
    font-size: 11px;
  }
  .tiles b {
    font-size: 16px;
    font-weight: 800;
  }
  .tiles em {
    margin-left: 3px;
    font-size: 11px;
    font-style: normal;
    font-weight: 500;
    color: var(--muted);
  }
  .bar {
    height: 5px;
    border-radius: 3px;
    background: var(--line-2);
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    border-radius: 3px;
    background: var(--accent);
  }
  .tiles > div:nth-child(2) .bar span {
    background: var(--ok);
  }
  h4 {
    display: flex;
    justify-content: space-between;
    margin: 14px 2px 4px;
    font-size: 12px;
  }
  h4 span + span {
    color: var(--muted);
    font-weight: 500;
  }
  .placepanel li {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    padding: 0 4px;
    border-top: 1px solid var(--line-2);
  }
  .placepanel .nm {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tile.sm {
    width: 24px;
    height: 24px;
    border-radius: 6px;
  }
  .rt {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  /* A station sheet or the Quests panel takes this slot while open. */
  :global(.f3d:has(.sheet.open)) .placepanel,
  :global(.f3d:has([data-testid='scenario-quests'])) .placepanel {
    display: none !important;
  }

  /* ---- map controls ---- */
  .mapstack {
    position: fixed;
    z-index: 31;
    right: 10px;
    top: calc(var(--top-h, 180px) + 8px);
    display: grid;
    justify-items: end;
    gap: 8px;
  }
  .keys {
    display: grid;
    padding: 3px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--card);
    box-shadow: var(--shadow);
  }
  .keys button {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--ink-2);
    cursor: pointer;
  }
  .keys button:hover {
    background: var(--track);
  }
  .labelseg {
    flex-direction: column;
    align-items: stretch;
    box-shadow: var(--shadow);
  }
  .labelseg small {
    padding: 3px 4px 1px;
    color: var(--muted);
    font-size: 10px;
  }
  .labelseg button {
    height: 24px;
    font-size: 11px;
  }
  .labelseg button.on {
    background: var(--accent);
    color: #fff;
  }
  .dockedtable {
    display: none;
  }

  @media (min-width: 1100px) {
    .placepanel {
      display: block;
    }
    .mapstack {
      top: calc(env(safe-area-inset-top) + 64px);
      right: 322px;
    }
    .dockedtable {
      display: block;
    }
    :global(.f3d:has(.sheet.open)) .mapstack,
    :global(.f3d:has([data-testid='scenario-quests'])) .mapstack {
      right: 362px;
    }
  }
  /* Phones: Site flow joins the top column's width, collapsed to its header by default. */
  @media (max-width: 759px) {
    .flow {
      right: 58px;
      width: auto;
      max-height: calc(100dvh - var(--top-h, 180px) - var(--bottom-h, 100px) - 24px);
    }
    .flow .head {
      padding: 8px 10px;
    }
  }
</style>
