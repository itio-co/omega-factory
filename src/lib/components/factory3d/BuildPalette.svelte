<script lang="ts">
  import { ACTIVE } from '../../game/model/active';
  import { isGate } from '../../game/model/layoutRules';
  import { stripCount } from '../../game/model/names';
  import { scopeState as s } from './scope.svelte';

  // Build mode: one icon per station type in the pack. Drag an icon onto the Floor Plan to place a ghost of it,
  // then move, turn and Accept or Reject it there. Tap a station on the plan to move or turn it the same way.
  const types = $derived.by(() => {
    void s.modelRev;
    return ACTIVE.layout.machines.filter((m) => !isGate(m));
  });
  const edited = $derived(
    Object.keys(s.edits.counts).length +
      Object.keys(s.edits.moves).length +
      Object.keys(s.edits.rots ?? {}).length +
      (s.edits.added ?? []).length +
      (s.edits.belts ?? []).length +
      (s.edits.cut ?? []).length >
      0,
  );
  const count = (id: string, counted: boolean) => {
    void s.modelRev;
    return counted ? s.effectiveCount(id) : s.stationsOf(id);
  };
  const counted = (id: string) =>
    ACTIVE.factory.components.find((c) => c.id === id)?.count !== undefined;
  // A glyph per kind of station, from its name and model (generic: unknown kinds get a box).
  const glyph = (id: string, name: string, kind: string) => {
    const n = (id + ' ' + name).toLowerCase();
    if (n.includes('drill')) return 'drill';
    if (n.includes('furnace') || kind === 'smelter') return 'furnace';
    if (n.includes('cable')) return 'cable';
    if (n.includes('circuit')) return 'circuit';
    if (kind === 'storage' || kind === 'buffer') return 'chest';
    if (kind === 'power') return 'power';
    return 'box';
  };
</script>

<div class="palette" role="toolbar" aria-label="Build" data-testid="build-palette">
  <button
    class="ico belt"
    data-testid="palette-belt"
    aria-label="Draw a belt"
    title="Drag from a station output to a station input"
    onpointerdown={(e) => {
      e.preventDefault();
      s.beginBelt?.(e);
    }}
    onclick={(e) => {
      if (e.detail === 0) s.beginBelt?.(null);
    }}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 8h18M3 16h18M7 8v8M12 8v8M17 8v8" />
      <path d="M18 4l3 3-3 3" transform="translate(0 5)" />
    </svg>
    <span class="nm">Belt</span>
  </button>
  {#each types as m (m.id)}
    {@const g = glyph(m.id, m.name, m.kind)}
    <button
      class="ico"
      data-testid={'palette-' + m.id}
      aria-label={'Place ' + stripCount(m.name)}
      title={'Drag onto the floor: ' + stripCount(m.name)}
      onpointerdown={(e) => {
        e.preventDefault();
        s.beginGhost?.(m.id, e);
      }}
      onclick={(e) => {
        if (e.detail === 0) s.beginGhost?.(m.id, null);
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {#if g === 'drill'}<path d="M8 3h8v6l-4 12-4-12z" /><path d="M8 9h8" />
        {:else if g === 'furnace'}<rect x="4" y="6" width="16" height="15" rx="2" /><path
            d="M9 21v-5h6v5M8 6V3h3v3"
          />
        {:else if g === 'cable'}<circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="3" />
        {:else if g === 'circuit'}<rect x="6" y="6" width="12" height="12" rx="1" /><path
            d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"
          />
        {:else if g === 'chest'}<rect x="3" y="8" width="18" height="12" rx="2" /><path
            d="M3 12h18M10 12v3h4v-3M6 8l2-4h8l2 4"
          />
        {:else if g === 'power'}<path d="M13 2 5 14h6l-1 8 8-12h-6z" />
        {:else}<rect x="5" y="5" width="14" height="14" rx="2" />{/if}
      </svg>
      <span class="nm">{stripCount(m.name)}</span>
      <b data-testid={'palette-count-' + m.id}>{count(m.id, counted(m.id))}</b>
    </button>
  {/each}
  {#if edited}<button
      class="reset"
      data-testid="build-reset"
      aria-label="Reset my changes"
      title="Reset my changes"
      onclick={() => s.resetEdits()}>↺</button
    >{/if}
</div>

<style>
  .palette {
    box-sizing: border-box;
    width: 100%;
    max-width: 960px;
    display: flex;
    gap: 4px;
    padding: 5px;
    border: 1px solid var(--line);
    border-radius: var(--r-card);
    background: var(--card);
    box-shadow: var(--shadow);
    overflow-x: auto;
    scrollbar-width: none;
  }
  .ico {
    position: relative;
    flex: 1 0 46px;
    max-width: 84px;
    display: grid;
    justify-items: center;
    gap: 1px;
    padding: 5px 2px 3px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--card);
    color: var(--ink-2);
    font: inherit;
    font-size: 9px;
    font-weight: 600;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    cursor: grab;
  }
  .ico:active {
    cursor: grabbing;
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  /* The icon sits on a soft blue tile, like a console's object glyphs. */
  svg {
    box-sizing: content-box;
    width: 20px;
    height: 20px;
    padding: 3px;
    border-radius: 7px;
    background: var(--accent-soft);
    color: var(--accent);
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .nm {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  b {
    position: absolute;
    top: 2px;
    right: 3px;
    min-width: 16px;
    padding: 0 3px;
    border-radius: 5px;
    background: var(--ink);
    color: #fff;
    font-size: 9px;
    line-height: 15px;
  }
  .ico.belt {
    background: var(--line-2);
  }
  .reset {
    flex: 0 0 34px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--line-2);
    color: var(--ink-2);
    font-size: 18px;
    cursor: pointer;
  }
</style>
