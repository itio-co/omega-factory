<script lang="ts">
  import type { Game } from '../../game/types';
  import { gameIssues, gameSummary } from '../../game/model/bridge';
  let { game }: { game: Game } = $props();
  // Structure only: recompute when the factory definition changes, not every tick.
  const issues = $derived(gameIssues(game));
  const flow = $derived([...gameSummary(game).totals.values()].reduce((s, v) => s + v, 0));
</script>

<section class="model-checks" data-testid="model-checks" aria-label="Model checks">
  <header>
    <strong>Model</strong>
    <small
      >{issues.length ? issues.length + ' to check' : 'All rules hold'} · {flow.toFixed(1)}/s</small
    >
  </header>
  {#if issues.length}
    <ul>
      {#each issues as i (i.msg)}<li class={i.level}>{i.msg}</li>{/each}
    </ul>
  {/if}
</section>

<style>
  .model-checks {
    margin-top: 12px;
    padding: 10px 12px;
    border: 1px solid var(--line, #e7eaf2);
    border-radius: 10px;
    background: var(--line-2, #f0f2f7);
    font-size: 12px;
  }
  header {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  ul {
    margin: 6px 0 0;
    padding-left: 16px;
  }
  .error {
    color: var(--bad, #dc2626);
  }
  .warning {
    color: var(--warn, #d97706);
  }
</style>
