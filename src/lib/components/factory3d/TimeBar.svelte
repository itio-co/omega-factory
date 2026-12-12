<script lang="ts">
  import { TIME_LEVELS } from '../../game/model/time';
  import { view } from './view.svelte';
</script>

<div class="timebar" role="group" aria-label="Time scale">
  <div class="levels">
    {#each TIME_LEVELS as l (l.id)}<button
        class:on={view.time === l.id}
        aria-pressed={view.time === l.id}
        title={l.name}
        onclick={() => (view.time = l.id)}>{l.id}</button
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
  <small data-testid="view-coord">{view.key}</small>
</div>

<style>
  .timebar {
    position: fixed;
    left: 50%;
    bottom: calc(12px + env(safe-area-inset-bottom));
    transform: translateX(-50%);
    z-index: 60;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.78);
    backdrop-filter: blur(10px);
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.12);
    font:
      12px system-ui,
      sans-serif;
    color: #3f4637;
    max-width: calc(100vw - 24px);
  }
  .levels {
    display: flex;
    gap: 2px;
  }
  button {
    min-width: 30px;
    height: 28px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  button.on {
    background: #e9a93b;
    color: #fff;
  }
  input {
    width: 120px;
    accent-color: #e9a93b;
  }
  small {
    white-space: nowrap;
    opacity: 0.7;
  }
  @media (max-width: 560px) {
    input {
      width: 70px;
    }
    small {
      display: none;
    }
  }
</style>
