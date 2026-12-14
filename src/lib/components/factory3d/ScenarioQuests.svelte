<script lang="ts">
  import { ACTIVE } from '../../game/model/active';
  import { claimGoal, goalProgress } from '../../game/model/goals';
  import type { Session } from '../../session.svelte';
  import { scopeState as s } from './scope.svelte';

  // The Quests dock panel: only the active Scenario's quests and their progress. Not an entry point.
  let { session, onclose }: { session: Session; onclose: () => void } = $props();
  const scenario = $derived(s.all.find((x) => x.id === s.scenarioId));
  const claimed = $derived(session.editorGame.state.quests.claimed);
  const rows = $derived(
    (scenario?.quests ?? []).map((q) => ({
      q,
      p: goalProgress(q, {
        model: ACTIVE,
        scenario,
        heldFor: s.heldFor,
        overrides: s.playOverrides,
        line: s.line(),
        ignore: s.ignoreOverrides,
      }),
    })),
  );
  // Completion uses the quest claimed list.
  $effect(() => {
    for (const r of rows)
      if (r.p.complete && !session.editorGame.state.quests.claimed.includes(r.q.id))
        session.act((g) => claimGoal(g, r.q.id), 'Quest completed: ' + r.q.title);
  });
</script>

<aside class="quests" role="dialog" aria-label="Quests" data-testid="scenario-quests">
  <header>
    <b>Quests · {scenario?.name ?? 'Free play'}</b>
    <button aria-label="Close Quests" onclick={onclose}>×</button>
  </header>
  {#if !rows.length}
    <p>This Scenario has no quests.</p>
  {/if}
  {#each rows as r (r.q.id)}
    <div class="quest" class:done={claimed.includes(r.q.id)} data-testid={'quest-' + r.q.id}>
      <b>{claimed.includes(r.q.id) ? '✓' : '○'} {r.q.title}</b>
      {#if r.q.description}<small>{r.q.description}</small>{/if}
      {#each r.p.objectives as o (o.label)}
        <span class="obj"
          >{o.label}: {o.complete
            ? 'done'
            : Math.round(o.current * 10) / 10 + ' / ' + o.target}</span
        >
      {/each}
    </div>
  {/each}
  {#if scenario?.overrides?.length}
    <button
      class="undo"
      data-testid="restore-setup"
      onclick={() => (s.ignoreOverrides = !s.ignoreOverrides)}
      >{s.ignoreOverrides ? 'Apply' : 'Undo'} the Scenario's changes</button
    >
  {/if}
</aside>

<style>
  .quests {
    position: fixed;
    z-index: 72;
    right: 76px;
    top: calc(64px + env(safe-area-inset-top));
    width: min(340px, calc(100vw - 96px));
    max-height: calc(100dvh - var(--bottom-h, 0px) - 90px);
    overflow: auto;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background: var(--card);
    box-shadow: var(--shadow);
    color: var(--ink);
    font-size: 13px;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  header button {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: 6px;
    background: var(--track);
    color: var(--ink-2);
    font-size: 18px;
    line-height: 1;
    cursor: pointer;
  }
  .quest {
    display: grid;
    gap: 3px;
    margin-top: 8px;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--line-2);
  }
  .quest small,
  .obj {
    color: var(--muted);
    font-size: 12px;
  }
  .undo {
    margin-top: 10px;
    height: 32px;
    border: 0;
    border-radius: var(--r-ctl);
    padding: 0 12px;
    background: var(--accent-soft);
    color: var(--accent);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  /* Wide screens: the right panel slot, above the station table. */
  @media (min-width: 1100px) {
    .quests {
      right: 10px;
      max-height: calc(100dvh - 64px - 280px);
    }
  }
  @media (max-width: 759px) {
    .quests {
      right: 8px;
      left: 8px;
      top: auto;
      bottom: calc(var(--bottom-h, 0px) + 8px);
      width: auto;
      max-height: calc(100dvh - var(--bottom-h, 0px) - 220px);
    }
  }
</style>
