<script lang="ts">
  import { onMount } from 'svelte';
  import { TIME_LEVELS } from '../../game/model/time';
  import { view } from './view.svelte';
  // The time bar is one compact button ("day · 1×"); tapping it opens the time scales, the slider and, in the
  // game, the speed and Save. A choice or a tap outside closes it.
  let { extra, speed }: { extra?: import('svelte').Snippet<[() => void]>; speed?: number } =
    $props();
  let open = $state(false);
  let el: HTMLDivElement;
  const close = () => (open = false);
  onMount(() => {
    const out = (e: PointerEvent) => {
      if (open && !el.contains(e.target as Node)) open = false;
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') open = false;
    };
    addEventListener('pointerdown', out, true);
    addEventListener('keydown', esc);
    return () => {
      removeEventListener('pointerdown', out, true);
      removeEventListener('keydown', esc);
    };
  });
</script>

<div class="timebar" role="group" aria-label="Time scale" bind:this={el}>
  {#if open}
    <div class="tpop" data-testid="time-pop">
      <div class="levels">
        {#each TIME_LEVELS as l (l.id)}<button
            class:on={view.time === l.id}
            aria-pressed={view.time === l.id}
            title={l.name}
            onclick={() => {
              view.time = l.id;
              close();
            }}>{l.id}</button
          >{/each}
      </div>
      <input
        type="range"
        min="0"
        max="1"
        step="0.001"
        bind:value={view.at}
        aria-label={'Position in the ' + view.levelName.toLowerCase()}
      />
      {#if extra}<div class="extra">{@render extra(close)}</div>{/if}
    </div>
  {/if}
  <button
    class="main"
    data-testid="time-menu"
    aria-expanded={open}
    aria-label="Time and speed"
    onclick={() => (open = !open)}
    >{view.time}{#if speed}&nbsp;·&nbsp;{speed}×{/if}<span aria-hidden="true">▴</span></button
  >
  <small data-testid="view-coord" hidden>{view.key}</small>
</div>

<style>
  .timebar {
    position: relative;
    display: flex;
    justify-content: center;
    font-size: 12px;
    color: var(--ink);
  }
  .main {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 34px;
    padding: 0 12px 0 14px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--card);
    box-shadow: var(--shadow);
    color: inherit;
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
  .main[aria-expanded='true'] {
    border-color: var(--accent);
    color: var(--accent);
  }
  .main span {
    font-size: 10px;
    color: var(--muted);
  }
  .tpop {
    position: absolute;
    bottom: calc(100% + 8px);
    left: 50%;
    transform: translateX(-50%);
    width: max-content;
    max-width: calc(100vw - 20px);
    box-sizing: border-box;
    display: grid;
    gap: 8px;
    padding: 8px;
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background: var(--card);
    box-shadow: var(--shadow);
    z-index: 5;
  }
  .levels,
  .extra {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 2px;
  }
  /* A segmented track: the chosen scale is a raised white key. */
  .levels {
    padding: 2px;
    border-radius: var(--r-ctl);
    background: var(--track);
  }
  .levels button {
    min-width: 34px;
    height: 28px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .levels button.on {
    background: var(--card);
    color: var(--ink);
    box-shadow: 0 1px 2px rgba(18, 25, 51, 0.12);
  }
  input {
    width: 100%;
    accent-color: var(--accent);
  }
  /* Wide screens: the time button sits at the bottom-left, so its menu opens to the right of it. */
  @media (min-width: 1100px) {
    .timebar {
      justify-content: flex-start;
    }
    .tpop {
      left: 0;
      transform: none;
    }
  }
</style>
