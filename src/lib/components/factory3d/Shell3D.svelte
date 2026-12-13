<script lang="ts">
  import { onMount } from 'svelte';
  import {
    BookOpen,
    ChevronDown,
    CircleHelp,
    Download,
    Flag,
    FlaskConical,
    RotateCcw,
    Save,
    ShieldCheck,
    Sparkles,
    TriangleAlert,
    Upload,
  } from '@lucide/svelte';
  import type { Session } from '../../session.svelte';
  import { gameIssues, gameSummary } from '../../game/model/bridge';
  import Factory3D from './Factory3D.svelte';
  import ModelChecks from './ModelChecks.svelte';
  import { setLive } from './scene/core';
  import { scopeState } from './scope.svelte';
  import { bootScenarioPage, backToScenarios } from './scope.svelte';
  import ScenarioPage from './ScenarioPage.svelte';
  import ScenarioQuests from './ScenarioQuests.svelte';
  import BuildPalette from './BuildPalette.svelte';
  import { ACTIVE } from '../../game/model/active';
  import { claimGoal, goalProgress, objectiveProgress } from '../../game/model/goals';

  let {
    session,
    wishes = false,
    onwish,
    onimport,
    onreset,
  }: {
    session: Session;
    wishes?: boolean;
    onwish: () => void;
    onimport: () => void;
    onreset: () => void;
  } = $props();
  let files = $state(false),
    checks = $state(false);
  const game = $derived(session.editorGame);
  const issues = $derived(gameIssues(game).length);
  const gameOn = $derived(
    scopeState.all.find((x) => x.id === scopeState.scenarioId)?.kind === 'game',
  );

  // The main page of the app with factory3d on: the full-screen 3D scene (factory board or World map) with
  // the shared HUD. The running game feeds the HUD numbers; everything else in the old shell stays reachable
  // from the dock. The scene only reads engine state (a projection of ground truth), it never writes to it.
  onMount(() => {
    void bootScenarioPage();
    setLive(() => ({
      credits: session.editorGame.state.credits,
      rate: [...gameSummary(session.editorGame).totals.values()].reduce((s, v) => s + v, 0),
    }));
    // Quest progress: count sim seconds while the active Scenario's throughput quests hold, and record completion
    // in the quest claimed list (the same path quests use).
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      if (scopeState.phase !== 'play') return;
      const sc = scopeState.all.find((x) => x.id === scopeState.scenarioId);
      if (!sc?.quests?.length) return;
      const ctx = {
        model: ACTIVE,
        scenario: sc,
        overrides: scopeState.playOverrides,
        line: scopeState.line(),
        ignore: scopeState.ignoreOverrides,
      };
      const holds = sc.quests
        .flatMap((q) => q.objectives)
        .filter((o) => o.type === 'metric' && o.metric === 'throughput');
      const met =
        holds.length > 0 &&
        holds.every(
          (o) => o.type === 'metric' && objectiveProgress({ ...o, hold: undefined }, ctx).complete,
        );
      scopeState.heldFor = met ? scopeState.heldFor + dt * session.speed : 0;
      for (const q of sc.quests) {
        if (session.editorGame.state.quests.claimed.includes(q.id)) continue;
        if (goalProgress(q, { ...ctx, heldFor: scopeState.heldFor }).complete)
          session.act((g) => claimGoal(g, q.id), 'Quest completed: ' + q.title);
      }
    }, 1000);
    return () => {
      clearInterval(timer);
      setLive(null);
    };
  });
</script>

{#if scopeState.phase === 'play'}
  <Factory3D start="floor" shell speed={session.speed}>
    {#snippet time(close: () => void)}
      <div class="tspeed" role="group" aria-label="Simulation speed">
        {#each [1, 2, 4] as s (s)}<button
            class:on={session.speed === s}
            aria-label="{s}× speed"
            aria-pressed={session.speed === s}
            onclick={() => {
              session.speed = s;
              close();
            }}>{s}×</button
          >{/each}
      </div>
      <button
        class="tsave"
        aria-label="Save factory"
        title="Save factory"
        data-testid="time-save"
        onclick={() => {
          session.save();
          close();
        }}><Save size={16} /> Save</button
      >
    {/snippet}
    {#snippet bottom()}
      {#if scopeState.panel === 'build'}<BuildPalette />{/if}
      <!-- In a game Scenario the dock is gone (more map): speed and Save sit in the time bar, Quests on the chip. -->
      {#if !gameOn}<nav class="dock" aria-label="Main navigation" data-testid="dock">
          <button
            aria-label="Open quest board"
            title="Quests"
            data-testid="dock-quests"
            aria-expanded={scopeState.panel === 'quests'}
            onclick={() => (scopeState.panel = scopeState.panel === 'quests' ? '' : 'quests')}
            ><Flag size={20} /><span>Quests</span></button
          >
          <button
            aria-label="Open Logic Lab"
            title="Logic Lab"
            onclick={() => (session.panel = 'lab')}
            ><FlaskConical size={20} /><span>Discover</span></button
          >
          <button
            aria-label="Open Insight Journal"
            title="Insight Journal"
            onclick={() => (session.panel = 'journal')}
            ><BookOpen size={20} /><span>Journal</span>{#if game.state.journal.length}<i
                >{game.state.journal.length}</i
              >{/if}</button
          >
          <button
            aria-label="Open field guide"
            title="Field guide"
            onclick={() => (session.panel = 'help')}
            ><CircleHelp size={20} /><span>Guide</span></button
          >
          {#if wishes}<button aria-label="Make a Wish" title="Make a Wish" onclick={onwish}
              ><Sparkles size={20} /><span>Wish</span></button
            >{/if}
          <span class="sep"></span>
          <div class="speed" role="group" aria-label="Simulation speed">
            {#each [1, 2, 4] as s (s)}<button
                class:on={session.speed === s}
                aria-label="{s}× speed"
                aria-pressed={session.speed === s}
                onclick={() => (session.speed = s)}>{s}×</button
              >{/each}
          </div>
          <span class="sep"></span>
          <button aria-label="Save factory" title="Save factory" onclick={() => session.save()}
            ><Save size={20} /><span>Save</span></button
          >
          <div class="menu">
            <button aria-expanded={files} aria-label="Factory menu" onclick={() => (files = !files)}
              ><ChevronDown size={20} /><span>Factory</span></button
            >
            {#if files}<div class="pop">
                <button
                  onclick={() => {
                    session.export();
                    files = false;
                  }}><Download size={16} />Export save</button
                ><button
                  onclick={() => {
                    onimport();
                    files = false;
                  }}><Upload size={16} />Import save</button
                ><button
                  onclick={() => {
                    onreset();
                    files = false;
                  }}><RotateCcw size={16} />Start a new factory</button
                >
              </div>{/if}
          </div>
        </nav>{/if}
    {/snippet}
    {#snippet top()}
      <div class="checks">
        <button
          class:warn={issues > 0}
          aria-expanded={checks}
          aria-label="Model checks"
          onclick={() => (checks = !checks)}
          >{#if issues}<TriangleAlert size={16} />{issues} to check{:else}<ShieldCheck
              size={16}
            />Rules hold{/if}</button
        >
        {#if checks}<ModelChecks {game} />{/if}
      </div>
    {/snippet}
    {#if scopeState.panel === 'quests'}<ScenarioQuests
        {session}
        onclose={() => (scopeState.panel = '')}
      />{/if}
  </Factory3D>
{:else}
  <ScenarioPage {session} />
{/if}

<style>
  .dock {
    box-sizing: border-box;
    width: 100%;
    max-width: 960px;
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 4px;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background: var(--card);
    box-shadow: var(--shadow);
    overflow-x: auto;
    justify-content: space-between;
  }
  .dock button {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 1px;
    min-width: 52px;
    padding: 6px 4px;
    border: 0;
    border-radius: var(--r-ctl);
    background: transparent;
    color: var(--ink-2);
    font: inherit;
    font-size: 10px;
    font-weight: 500;
    cursor: pointer;
  }
  .dock button:hover {
    background: var(--line-2);
  }
  .dock button[aria-expanded='true'],
  .dock .speed button.on {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .dock i {
    position: absolute;
    top: 2px;
    right: 8px;
    min-width: 15px;
    padding: 0 4px;
    border-radius: 5px;
    background: var(--accent);
    color: #fff;
    font-size: 9px;
    font-weight: 700;
    font-style: normal;
  }
  .sep {
    height: 1px;
    margin: 2px 6px;
    background: var(--line);
  }
  .speed {
    display: flex;
    flex-direction: column;
  }
  .speed button {
    font-size: 12px;
    padding: 4px;
  }
  .menu {
    position: relative;
  }
  .pop {
    position: absolute;
    right: calc(100% + 8px);
    bottom: 0;
    display: grid;
    min-width: 190px;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background: var(--card);
    box-shadow: var(--shadow);
  }
  .pop button {
    display: flex;
    justify-items: start;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    padding: 8px 10px;
  }
  .checks {
    display: grid;
    gap: 6px;
    width: min(320px, calc(100vw - 100px));
  }
  .checks > button {
    justify-self: start;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-ctl);
    background: var(--card);
    box-shadow: var(--shadow);
    color: var(--ok);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .checks > button.warn {
    border-color: var(--warn-soft);
    background: var(--warn-soft);
    color: var(--warn);
  }
  .speed {
    display: flex;
  }
  .dock button {
    min-width: 44px;
  }
  .sep {
    width: 1px;
    height: auto;
    align-self: stretch;
    margin: 4px 2px;
  }
  .pop {
    right: 0;
    bottom: calc(100% + 8px);
  }
  /* Wide screens: the dock is a column down the right edge (out of the bottom stack). */
  @media (min-width: 760px) {
    .dock {
      position: fixed;
      right: 10px;
      top: calc(64px + env(safe-area-inset-top));
      width: auto;
      flex-direction: column;
      overflow: visible;
    }
    .speed {
      flex-direction: column;
    }
    .sep {
      width: auto;
      height: 1px;
      margin: 2px 6px;
    }
    .pop {
      right: calc(100% + 8px);
      bottom: 0;
    }
  }
  .tspeed {
    display: flex;
    gap: 2px;
    padding: 2px;
    border-radius: var(--r-ctl);
    background: var(--track);
  }
  .tspeed button,
  .tsave {
    min-width: 30px;
    height: 28px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .tspeed button.on {
    background: var(--card);
    color: var(--ink);
    box-shadow: 0 1px 2px rgba(18, 25, 51, 0.12);
  }
  .tsave {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 0 10px;
    border-radius: var(--r-ctl);
    background: var(--accent-soft);
    color: var(--accent);
  }
</style>
