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
    font:
      12px system-ui,
      sans-serif;
    color: #3f4637;
  }
  .main {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 34px;
    padding: 0 14px;
    border: 0;
    border-radius: 999px;
    background: #fbfaf5;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.12);
    color: inherit;
    font:
      600 13px system-ui,
      sans-serif;
    cursor: pointer;
  }
  .main span {
    font-size: 10px;
    opacity: 0.6;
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
    padding: 10px;
    border-radius: 16px;
    background: #fbfaf5;
    box-shadow: 0 10px 30px rgba(40, 50, 40, 0.22);
    z-index: 5;
  }
  .levels,
  .extra {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 2px;
  }
  .levels button {
    min-width: 34px;
    height: 30px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .levels button.on {
    background: #e9a93b;
    color: #fff;
  }
  input {
    width: 100%;
    accent-color: #e9a93b;
  }
</style>
