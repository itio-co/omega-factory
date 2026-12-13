<script lang="ts">
  import { facts, rateText, tone } from './nuri.svelte';
  // A tabbed table of the line's stations and belts: status tag, utilization bar, rate.
  let { docked = false }: { docked?: boolean } = $props();
  let tab = $state<'stations' | 'belts'>('stations');
  const f = $derived(facts());
  const rows = $derived(
    tab === 'stations'
      ? f.stations.map((s) => ({
          id: s.id,
          name: s.name,
          sub: s.cargo,
          status: s.status,
          util: s.util,
          rate: s.rate,
        }))
      : f.belts.map((b) => ({
          id: b.id,
          name: b.from,
          sub: '→ ' + b.to + ' · ' + b.cargo,
          status: b.status,
          util: b.util,
          rate: b.rate,
        })),
  );
</script>

<section class="table" class:docked data-testid={docked ? 'station-table' : 'station-table-tab'}>
  <div class="tabs" role="tablist" aria-label="Table">
    <button
      role="tab"
      aria-selected={tab === 'stations'}
      class:on={tab === 'stations'}
      onclick={() => (tab = 'stations')}>Stations <i>{f.stations.length}</i></button
    >
    <button
      role="tab"
      aria-selected={tab === 'belts'}
      class:on={tab === 'belts'}
      onclick={() => (tab = 'belts')}>Belts <i>{f.belts.length}</i></button
    >
  </div>
  <ul>
    {#each rows as r (r.id)}
      <li>
        <span class="nm"><b>{r.name}</b><small>{r.sub}</small></span>
        <em class="pill {tone(r.status)}">{r.status}</em>
        <span class="bar" title={Math.round(r.util * 100) + '% utilized'}
          ><span style:width={Math.round(r.util * 100) + '%'}></span></span
        >
        <span class="rt">{rateText(r.rate)}</span>
      </li>
    {:else}<li class="none">Nothing on this plan yet.</li>{/each}
  </ul>
</section>

<style>
  .table {
    box-sizing: border-box;
    width: min(960px, 100%);
    max-height: min(30vh, 260px);
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background: var(--card);
    box-shadow: var(--shadow);
    color: var(--ink);
    font-size: 12px;
    overflow: hidden;
  }
  .tabs {
    display: flex;
    gap: 2px;
    margin: 8px 8px 4px;
    padding: 2px;
    border-radius: var(--r-ctl);
    background: var(--track);
    align-self: flex-start;
  }
  .tabs button {
    height: 26px;
    padding: 0 10px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .tabs button.on {
    background: var(--card);
    color: var(--ink);
    box-shadow: 0 1px 2px rgba(18, 25, 51, 0.12);
  }
  .tabs i {
    font-style: normal;
    font-weight: 500;
    color: var(--faint);
  }
  ul {
    margin: 0;
    padding: 0 4px 6px;
    list-style: none;
    overflow: auto;
  }
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 64px 58px;
    align-items: center;
    gap: 8px;
    min-height: 40px;
    padding: 4px 8px;
    border-radius: var(--r-ctl);
  }
  li + li {
    border-top: 1px solid var(--line-2);
  }
  .nm {
    display: grid;
    min-width: 0;
  }
  .nm b,
  .nm small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .nm b {
    font-weight: 700;
  }
  .nm small {
    color: var(--muted);
    font-size: 11px;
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
    background: var(--ok);
  }
  .rt {
    text-align: right;
    color: var(--ink-2);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .none {
    display: block;
    color: var(--muted);
  }
  /* Desktop: a card of its own in the bottom-right corner (the bottom tab is hidden there). */
  .docked {
    position: fixed;
    right: 10px;
    bottom: calc(10px + env(safe-area-inset-bottom));
    z-index: 34;
    width: 410px;
    max-height: 250px;
  }
</style>
