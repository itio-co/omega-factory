<script lang="ts">
  import { Gauge, PackageCheck, ShieldCheck, TriangleAlert } from '@lucide/svelte';
  import type { ComponentProps } from 'svelte';
  import ModelChecks from './ModelChecks.svelte';
  import { facts } from './nuri.svelte';
  // Top-left KPI cards: icon tile, label, big number, small delta (a console overview of the line).
  let {
    game,
    issues,
    checks = $bindable(false),
  }: {
    game: ComponentProps<typeof ModelChecks>['game'];
    issues: number;
    checks?: boolean;
  } = $props();
  const f = $derived(facts());
  const delta = $derived(f.target === null ? null : Math.round(f.out - f.target));
</script>

<div class="kpis" data-testid="kpis">
  <div class="kpi">
    <span class="tile"><PackageCheck size={18} /></span>
    <span class="txt">
      <small>Output / min</small>
      <b>{Math.round(f.out)}<em>{f.finished}</em></b>
      {#if delta !== null}<i class:bad={delta < 0} class:ok={delta >= 0}
          >{delta >= 0 ? '▲' : '▼'}{Math.abs(delta)} vs target {f.target}</i
        >{/if}
    </span>
  </div>
  <div class="kpi">
    <span class="tile"><Gauge size={18} /></span>
    <span class="txt">
      <small>Utilization</small>
      <b>{Math.round(f.util * 100)}<em>%</em></b>
      <i>{f.bottleneck ? 'Bottleneck: ' + f.bottleneck : 'No bottleneck'}</i>
    </span>
  </div>
  <button
    class="kpi rules"
    class:warn={issues > 0}
    aria-expanded={checks}
    aria-label="Model checks"
    onclick={() => (checks = !checks)}
  >
    <span class="tile"
      >{#if issues}<TriangleAlert size={18} />{:else}<ShieldCheck size={18} />{/if}</span
    >
    <span class="txt">
      <small>Rules</small>
      <b>{issues ? issues + ' to check' : 'Rules hold'}</b>
      <i>{issues ? 'Tap to see them' : 'Model checks pass'}</i>
    </span>
  </button>
</div>
{#if checks}<div class="checkpanel"><ModelChecks {game} /></div>{/if}

<style>
  .kpis {
    display: flex;
    gap: 8px;
    max-width: 100%;
    overflow-x: auto;
    scrollbar-width: none;
    padding: 1px 1px 3px;
  }
  .kpi {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 150px;
    padding: 9px 12px 9px 9px;
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background: var(--card);
    box-shadow: var(--shadow);
    color: var(--ink);
    font: inherit;
    text-align: left;
  }
  button.kpi {
    cursor: pointer;
  }
  .tile {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: var(--accent-soft);
    color: var(--accent);
    flex: none;
  }
  .rules .tile {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .rules.warn .tile {
    background: var(--warn-soft);
    color: var(--warn);
  }
  .txt {
    display: grid;
    line-height: 1.2;
    min-width: 0;
  }
  small {
    color: var(--muted);
    font-size: 11px;
  }
  b {
    font-size: 18px;
    font-weight: 800;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }
  .rules b {
    font-size: 14px;
    color: var(--ok);
  }
  .rules.warn b {
    color: var(--warn);
  }
  b em {
    margin-left: 4px;
    font-size: 11px;
    font-style: normal;
    font-weight: 500;
    color: var(--muted);
  }
  i {
    font-size: 10px;
    font-style: normal;
    color: var(--faint);
    white-space: nowrap;
  }
  i.ok {
    color: var(--ok);
  }
  i.bad {
    color: var(--bad);
  }
  .checkpanel {
    width: min(360px, 100%);
  }
  .checkpanel :global(.model-checks) {
    margin-top: 0;
    background: var(--card);
    box-shadow: var(--shadow);
  }
  /* Phones: three equal compact cards across the width (nothing scrolls off-screen). */
  @media (max-width: 759px) {
    .kpis {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      width: 100%;
      overflow: visible;
    }
    .kpi {
      min-width: 0;
      padding: 7px 10px 7px 7px;
      gap: 8px;
    }
    .tile {
      width: 28px;
      height: 28px;
      border-radius: 8px;
    }
    b {
      font-size: 15px;
    }
    i {
      display: none;
    }
    .txt,
    b {
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
  @media (max-width: 419px) {
    .tile {
      display: none;
    }
    .kpi {
      padding-left: 10px;
    }
  }
</style>
