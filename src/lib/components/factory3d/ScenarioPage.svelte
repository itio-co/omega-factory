<script lang="ts">
  import { ACTIVE } from '../../game/model/active';
  import { scopeBalance, scopeView, type ScenarioT } from '../../game/model/scope';
  import { scopeState as s, startScenario } from './scope.svelte';
  import type { Session } from '../../session.svelte';
  let { session }: { session?: Session } = $props();
  const claimed = $derived(session?.editorGame.state.quests.claimed ?? []);

  // The Scenario page: the single entry into the game. Each card is a game Scenario (start state) with its
  // Quests (goals) listed. Free play is a Scenario with no quests. Saved views and what-ifs are in a separate
  // section marked as non-game.
  let chosen = $state<string | null>(null);
  const games = $derived.by(() => {
    void s.modelRev;
    return s.all.filter((x) => x.kind === 'game');
  });
  const others = $derived.by(() => {
    void s.modelRev;
    return s.all.filter((x) => x.kind !== 'game');
  });
  const selected = $derived(chosen ?? s.last);
  const places = $derived(ACTIVE.world.sites);
  const place = $derived(s.scope.places?.[0] ?? '');
  const view = $derived.by(() => {
    void s.modelRev;
    return scopeView(ACTIVE, s.scope);
  });
  const rate = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
  const outer = $derived({
    i: rate(view.inbound),
    o: rate(view.outbound),
    n: ACTIVE.C.objects.size - view.inside.size,
  });
  const bal = $derived(scopeBalance(view));
  let naming = $state(false),
    name = $state(''),
    starting = $state(false);
  const factsOf = (sc: ScenarioT) =>
    [...(sc.floorPlan ? ['Floor plan ' + sc.floorPlan] : []), ...(sc.facts ?? [])].filter(
      (f, i, a) => a.indexOf(f) === i,
    );
  async function start() {
    starting = true;
    await startScenario(selected);
    starting = false;
  }
</script>

<main class="page f3d-page" data-testid="scenario-page" aria-label="Scenarios">
  <header>
    <h1>Scenarios</h1>
    <p>Pick a Scenario, then press Start.</p>
  </header>

  <button
    class="card free"
    class:on={selected === ''}
    aria-pressed={selected === ''}
    data-testid="scenario-none"
    onclick={() => (chosen = '')}
  >
    <b>Free play</b>
    <small>The default factory. A Scenario with no quests.</small>
  </button>

  <div class="cards">
    {#each games as sc (sc.id)}
      <button
        class="card"
        class:on={selected === sc.id}
        aria-pressed={selected === sc.id}
        data-testid={'scenario-' + sc.id}
        onclick={() => (chosen = sc.id)}
      >
        <b>{sc.name ?? sc.id}</b>
        {#if sc.description}<small>{sc.description}</small>{/if}
        <span class="facts">
          {#if sc.floorPlan}<i>Floor plan {sc.floorPlan}</i>{/if}
          {#each (sc.facts ?? []).filter((f) => !f.startsWith('Floor plan')) as f (f)}<i>{f}</i
            >{/each}
        </span>
        {#if sc.quests?.length}
          <ul class="goals">
            {#each sc.quests as g (g.id)}
              <li class:done={claimed.includes(g.id)} data-testid={'quest-' + g.id}>
                {claimed.includes(g.id) ? '✓' : '○'}
                {g.title}
              </li>
            {/each}
          </ul>
        {:else}<small>No quests.</small>{/if}
      </button>
    {/each}
  </div>

  {#if others.length}
    <h2>Views and what-ifs (not a game)</h2>
    <div class="cards">
      {#each others as sc (sc.id)}
        <button
          class="card view"
          class:on={selected === sc.id}
          aria-pressed={selected === sc.id}
          data-testid={'scenario-' + sc.id}
          onclick={() => (chosen = sc.id)}
        >
          <b>{sc.name ?? sc.id}</b>
          {#if sc.description}<small>{sc.description}</small>{/if}
        </button>
      {/each}
    </div>
  {/if}

  <section class="scope" aria-label="Scope">
    <label
      >Place
      <select
        aria-label="Place"
        value={place}
        onchange={(e) => {
          const v = e.currentTarget.value;
          s.scenarioId = '';
          s.set({ ...s.scope, places: v ? [v] : undefined });
        }}
      >
        <option value="">All places</option>
        {#each places as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
      </select></label
    >
    {#if naming}
      <input aria-label="Scenario name" placeholder="Name" bind:value={name} />
      <button
        disabled={!name.trim()}
        onclick={() => {
          s.save(name.trim());
          naming = false;
          name = '';
        }}>Save</button
      >
    {:else}<button onclick={() => (naming = true)} title="Save this scope as a Scenario"
        >Save as…</button
      >{/if}
    {#if view.inside.size < ACTIVE.C.objects.size}<span class="outer" data-testid="outer"
        >Outer: {outer.n} things · in {outer.i.toFixed(2)}/s · out {outer.o.toFixed(
          2,
        )}/s{bal.sum === bal.total ? '' : ' !'}</span
      >{/if}
    {#if s.packError}<span class="err">{s.packError}</span>{/if}
  </section>

  <footer>
    <button class="start" data-testid="scenario-start" disabled={starting} onclick={start}
      >Start</button
    >
  </footer>
</main>

<style>
  .page {
    position: fixed;
    inset: 0;
    z-index: 20;
    overflow: auto;
    padding: calc(24px + env(safe-area-inset-top)) 16px calc(96px + env(safe-area-inset-bottom));
    background: var(--canvas);
    color: var(--ink);
    font-family:
      'Pretendard Variable',
      Pretendard,
      Inter,
      system-ui,
      -apple-system,
      'Segoe UI',
      Roboto,
      'Noto Sans Thai',
      sans-serif;
    font-size: 14px;
  }
  header,
  h2,
  .cards,
  .scope,
  .free {
    max-width: 980px;
    margin-left: auto;
    margin-right: auto;
  }
  h1 {
    margin: 0 0 4px;
    font-size: 24px;
    font-weight: 800;
    letter-spacing: -0.02em;
  }
  header p {
    margin: 0 0 14px;
    color: var(--muted);
  }
  h2 {
    margin: 18px auto 6px;
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 10px;
  }
  .card {
    display: grid;
    justify-items: start;
    justify-content: stretch;
    align-content: start;
    gap: 4px;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background: var(--card);
    box-shadow: var(--shadow);
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .card b {
    font-size: 15px;
    font-weight: 700;
  }
  .card small {
    color: var(--muted);
  }
  .goals {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
    font-size: 13px;
    color: var(--ink-2);
  }
  .goals .done {
    color: var(--ok);
  }
  .free {
    width: 100%;
    margin-bottom: 12px;
  }
  .card.on {
    border-color: var(--accent);
    box-shadow:
      0 0 0 1px var(--accent),
      var(--shadow);
  }
  .free {
    width: 100%;
    display: grid;
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 2px;
  }
  .facts i {
    padding: 1px 7px;
    border-radius: 5px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 11px;
    font-weight: 600;
    font-style: normal;
  }
  .scope {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 20px;
    font-size: 13px;
  }
  select,
  input,
  .scope button {
    height: 32px;
    border: 1px solid var(--line);
    border-radius: var(--r-ctl);
    padding: 0 12px;
    background: var(--card);
    color: inherit;
    font: inherit;
  }
  .outer {
    opacity: 0.8;
  }
  .err {
    color: var(--bad);
  }
  footer {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    justify-content: center;
    padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
    background: linear-gradient(rgba(231, 235, 246, 0), var(--canvas) 40%);
  }
  .start {
    min-width: 200px;
    height: 46px;
    border: 0;
    border-radius: 10px;
    background: var(--accent);
    box-shadow: 0 6px 16px rgba(47, 85, 230, 0.28);
    color: #fff;
    font: inherit;
    font-size: 16px;
    font-weight: 600;
    cursor: pointer;
  }
</style>
