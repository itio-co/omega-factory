<script lang="ts">
  import { Check, Route } from '@lucide/svelte';
  import { facts, rateText, tone } from './nuri.svelte';
  // The journey of one item through the line, station by station. "Follow" steps it on by hand (no auto motion).
  const f = $derived(facts());
  let at = $state(0);
  const cur = $derived(f.steps.length ? at % f.steps.length : 0);
</script>

<section class="journey" data-testid="journey" aria-label="Journey of one item">
  <header>
    <span class="tile"><Route size={16} /></span>
    <b>Journey of one {f.finished || 'item'}</b>
    <small>{f.steps.map((s) => s.cargo).join(' → ')}</small>
    <button class="follow" disabled={!f.steps.length} onclick={() => at++}>Follow ›</button>
  </header>
  <ol>
    {#each f.steps as s, i (s.id)}
      <li class:done={i < cur} class:on={i === cur}>
        <span class="dot"
          >{#if i < cur}<Check size={13} />{:else}{i + 1}{/if}</span
        >
        <b>{s.name}</b>
        <small>{s.cargo} · {rateText(s.rate)}</small>
        <em class="pill {tone(s.status)}">{s.status}</em>
      </li>
    {:else}<li class="none">No connected line: draw belts from the inlet to the outlet.</li>{/each}
  </ol>
</section>

<style>
  .journey {
    box-sizing: border-box;
    width: min(960px, 100%);
    padding: 10px 12px 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background: var(--card);
    box-shadow: var(--shadow);
    color: var(--ink);
    font-size: 12px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .tile {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 7px;
    background: var(--warn-soft);
    color: var(--warn);
    flex: none;
  }
  header b {
    font-size: 13px;
    white-space: nowrap;
  }
  header small {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
  }
  .follow {
    height: 28px;
    padding: 0 12px;
    border: 0;
    border-radius: var(--r-ctl);
    background: var(--accent);
    color: #fff;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    flex: none;
  }
  .follow:disabled {
    background: var(--line-2);
    color: var(--faint);
  }
  ol {
    display: flex;
    gap: 4px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
    overflow-x: auto;
    scrollbar-width: none;
  }
  li {
    position: relative;
    flex: 1 0 92px;
    display: grid;
    justify-items: center;
    gap: 2px;
    text-align: center;
  }
  /* The rail between steps. */
  li + li::before {
    content: '';
    position: absolute;
    top: 13px;
    right: calc(50% + 16px);
    width: calc(100% - 28px);
    height: 2px;
    background: var(--line);
  }
  li.done + li::before,
  li.done + li.on::before {
    background: var(--accent);
  }
  .dot {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border: 1.5px solid var(--line);
    border-radius: 50%;
    background: var(--card);
    color: var(--muted);
    font-weight: 700;
  }
  .done .dot {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
  }
  .on .dot {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }
  li b {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
  }
  li small {
    color: var(--muted);
    font-size: 10px;
    white-space: nowrap;
  }
  .none {
    display: block;
    color: var(--muted);
  }
</style>
