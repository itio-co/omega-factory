import { registerGoalIds } from '../../game/persistence';
import { ACTIVE, setActive } from '../../game/model/active';
import { DEFAULT_MODEL, DEFAULT_SOURCES } from '../../game/model/default';
import { load as loadModel } from '../../game/model/load';
import {
  applyOverrides,
  EMPTY_SCOPE,
  parseScenario,
  scenarioToYaml,
  type ScenarioT,
  type Scope,
} from '../../game/model/scope';
import { setNavLock, setShared, shared } from './scene/core';
import {
  editOverrides,
  layoutWith,
  MAX_COUNT,
  normEdits,
  tryPending,
  withoutAdded,
  withPending,
  type Cell,
  type Edits,
  type Pending,
} from '../../game/model/placement';
import { beltKey, checkBelt, connectedLine, type BeltWant } from '../../game/model/belts';

const KEY = 'omega.scenarios';
type FlowRoot = keyof typeof shared.flow;

/**
 * The one Scope shared by every view, and the Scenario picker (decision 64). Selecting a Scenario sets the scope
 * (the System and flow filters reach every scene through the shared state), its view and its metric. Players
 * save their own Scenarios (YAML text in localStorage); packs ship theirs.
 */
class ScopeState {
  scope = $state<Scope>({ ...EMPTY_SCOPE });
  scenarioId = $state('');
  /** 'pick' = the Scenario page shown first; 'play' = the game (Floor Plan and other views). */
  phase = $state<'pick' | 'play'>('pick');
  /** The active Quest (the entry the player chose). */
  questId = $state('');
  /** The player's changes in this Scenario: machine counts per group and station cells (saved per Scenario). */
  edits = $state<Edits>(normEdits({}));
  /** The board registers how to start a ghost from the Build palette (a pointer that left a palette icon). */
  beginGhost: ((type: string, e: PointerEvent | null) => void) | null = null;
  /** The board registers how to arm belt drawing from the Belt icon in the Build palette. */
  beginBelt: ((e: PointerEvent | null) => void) | null = null;
  /** The one open panel next to the game: the Quests or the Build panel ('' = none). */
  panel = $state<'' | 'quests' | 'build'>('');
  /** The station the player tapped on the Floor Plan ('' = none). */
  selected = $state('');
  /** The board registers how to close its Tree sheet, so the Flame and the Tree never both stay open. */
  closeTree: (() => void) | null = null;
  closeSheet: (() => void) | null = null;
  /** Set by an edit: the next Floor Plan build keeps the camera and skips the pop-in. */
  keepView = false;
  /** Count edits as overrides, applied after the Scenario's own (goals and the Flame read them). */
  get playOverrides() {
    const sc = this.all.find((x) => x.id === this.scenarioId);
    const own = sc && !this.ignoreOverrides ? applyOverrides(ACTIVE, sc) : ACTIVE;
    return editOverrides(
      this.edits,
      (id) => own.factory.components.find((c) => c.id === id)?.count,
    );
  }
  /** The active Scenario with the player's own count edits applied: what the line and the Flame compute from. */
  get effective(): ScenarioT | undefined {
    const sc = this.all.find((x) => x.id === this.scenarioId);
    const own = this.ignoreOverrides ? [] : (sc?.overrides ?? []);
    const extra = this.playOverrides;
    if (!sc) return extra.length ? ({ id: 'play', overrides: extra } as ScenarioT) : undefined;
    return extra.length || this.ignoreOverrides ? { ...sc, overrides: [...own, ...extra] } : sc;
  }
  /** The player undid the active Scenario's overrides while playing. */
  ignoreOverrides = $state(false);
  /** Sim seconds the line has met its throughput goal. */
  heldFor = $state(0);
  /** The last started Scenario id (kept in local storage and only preselected on the Scenario page). */
  last = $state('');
  flame = $state(false);
  /** The bottom strip's other tabs (UI only): the Journey stepper or the station table. */
  tab = $state<'' | 'journey' | 'table'>('');
  metric = $state(ACTIVE.metrics.find((m) => m.default)?.id ?? ACTIVE.metrics[0]?.id ?? '');
  mine = $state<ScenarioT[]>(load());
  /** Bumped when a Scenario loads another pack, so the views rebuild from the new model. */
  modelRev = $state(0);
  /** Where a game Scenario wants to open: its one Floor Plan. */
  openFloor = $state<string | null>(null);
  packError = $state('');
  private loadedPack = '';
  private packs = new Map<string, string>();
  get all(): ScenarioT[] {
    return [...ACTIVE.scenarios, ...this.mine];
  }
  /** Replace the scope; the System and flow-type filters are mirrored into the shared 3D state. */
  set(scope: Scope) {
    this.scope = scope;
    const roots = Object.keys(shared.flow) as FlowRoot[];
    const flow = { ...shared.flow };
    for (const r of roots) flow[r] = !scope.kinds?.length || scope.kinds.includes(r);
    setShared({ system: scope.system ?? shared.system, flow });
  }
  /** Bumped by every select(): a slower, older select() (a pack fetch, a lazy import) must not apply after a newer one. */
  private selGen = 0;
  async select(id: string) {
    const my = ++this.selGen;
    const want = this.all.find((s) => s.id === id);
    await this.usePack(want?.pack ?? '', my);
    if (my !== this.selGen) return;
    this.scenarioId = id;
    this.edits = loadEdits(id);
    this.selected = '';
    this.ignoreOverrides = false;
    setNavLock(want?.kind === 'game');
    await this.applyLayout();
    if (my !== this.selGen) return;
    this.modelRev++;
    const sc = this.all.find((s) => s.id === id);
    if (!sc) return this.set({ ...EMPTY_SCOPE });
    this.set({ ...sc.scope });
    if (sc.metric) this.metric = sc.metric;
    if (sc.view) this.flame = sc.view === 'flame' || sc.kind === 'game';
    // A game Scenario opens directly into its one Floor Plan (no World or Place navigation).
    if (sc.kind === 'game' && sc.scope?.places?.length === 1)
      this.openFloor =
        './index.html?site=' +
        sc.scope.places[0] +
        '&building=' +
        (sc.scope.building ?? '') +
        '&level=' +
        (sc.scope.level ?? 1);
  }
  /** The Floor Plan the player sees: the model's layout with the effective counts and the saved moves. */
  async applyLayout() {
    const lay = await import('./scene/layout');
    lay.setFactoryLayout(layoutWith(ACTIVE, this.effective, this.edits));
  }
  private async changed() {
    this.keepView = true;
    saveEdits(this.scenarioId, this.edits);
    await this.applyLayout();
    this.modelRev++;
  }
  /** Add (or remove, with a negative delta) machines in a station group. Returns the new count. */
  async addMachines(id: string, delta: number): Promise<number> {
    const comp = ACTIVE.factory.components.find((c) => c.id === id);
    const cur = this.effectiveCount(id);
    if (!comp || comp.count === undefined) return cur;
    const next = Math.max(1, Math.min(MAX_COUNT, cur + delta));
    if (next === cur) return cur;
    this.edits = { ...this.edits, counts: { ...this.edits.counts, [id]: next } };
    await this.changed();
    return next;
  }
  /** Machines now in a group (the model's count, the Scenario's override, the player's edit). */
  effectiveCount(id: string): number {
    const sc = this.effective;
    const base = sc ? applyOverrides(ACTIVE, sc) : ACTIVE;
    return base.factory.components.find((c) => c.id === id)?.count ?? 1;
  }
  /** Move a station to a cell. Returns why it cannot, or null when it moved. */
  async moveTo(id: string, cell: Cell): Promise<string | null> {
    const m = layoutWith(ACTIVE, this.effective, this.edits).machines.find((x) => x.id === id);
    return this.place({ kind: 'move', id, cell, rot: m?.rot ?? 0 });
  }
  /** Accept a pending placement (a new station, or a station moved or turned). Returns why not, or null. */
  async place(p: Pending): Promise<string | null> {
    const r = tryPending(layoutWith(ACTIVE, this.effective, this.edits), p);
    if (!r.ok) return r.reason;
    this.edits = withPending(this.edits, p);
    await this.changed();
    return null;
  }
  /** Take a station the player placed off the plan again. */
  async removeAdded(id: string) {
    this.edits = withoutAdded(this.edits, id);
    await this.changed();
  }
  /** Stations of a type on the plan: the type's own station plus the ones the player placed. */
  stationsOf(type: string) {
    return 1 + (this.edits.added ?? []).filter((a) => a.type === type).length;
  }
  /** The Floor Plan layout the player sees, synchronously (layoutWith on the active model). */
  layoutNow() {
    return layoutWith(ACTIVE, this.effective, this.edits);
  }
  /** True when the player drew or removed belts in this Scenario. */
  get beltsEdited() {
    return (this.edits.belts?.length ?? 0) + (this.edits.cut?.length ?? 0) > 0;
  }
  /** The line as the belts connect it: stations without an input belt get nothing. */
  line() {
    return connectedLine(ACTIVE, this.effective, this.layoutNow(), this.beltsEdited);
  }
  /** Accept a belt ghost: draw from > to, and drop the belt it replaces (a re-drag). */
  async addBelt(
    from: string,
    to: string,
    replace?: string,
    want: BeltWant = {},
  ): Promise<string | null> {
    const L = this.layoutNow();
    const c = checkBelt(L, ACTIVE, from, to, replace, want);
    if (c.why) return c.why;
    const e = normEdits(this.edits);
    const k = beltKey(from, to);
    let cut = e.cut!.filter((x) => x !== k);
    let belts = e.belts!.filter((b) => beltKey(b.from, b.to) !== k);
    if (replace && replace !== k) {
      belts = belts.filter((b) => beltKey(b.from, b.to) !== replace);
      if (!cut.includes(replace)) cut = [...cut, replace];
    }
    const anchors = (want.anchors ?? []).map((p) => [p[0], p[1]] as [number, number]);
    // A model belt that was removed and is drawn again on its own ports and anchors simply comes back;
    // drawn on other ports or anchors, the model belt stays cut and the player's belt replaces it.
    const mb = ACTIVE.layout.routes.find((r) => beltKey(r.from, r.to) === k);
    const same =
      mb &&
      mb.fromPort === c.fromPort &&
      mb.toPort === c.toPort &&
      JSON.stringify(mb.anchors ?? []) === JSON.stringify(anchors);
    if (!same) {
      belts = [
        ...belts,
        {
          from,
          to,
          res: c.res!,
          ...(c.fromPort ? { fromPort: c.fromPort } : {}),
          ...(c.toPort ? { toPort: c.toPort } : {}),
          anchors,
        },
      ];
      if (mb && !cut.includes(k)) cut = [...cut, k];
    }
    this.edits = { ...e, belts, cut };
    await this.changed();
    return null;
  }
  /** Remove a belt from the plan. */
  async removeBelt(key: string) {
    const e = normEdits(this.edits);
    this.edits = {
      ...e,
      belts: e.belts!.filter((b) => beltKey(b.from, b.to) !== key),
      cut: e.cut!.includes(key) ? e.cut! : [...e.cut!, key],
    };
    await this.changed();
  }
  /** Drop the player's changes in this Scenario. */
  async resetEdits() {
    this.edits = normEdits({});
    await this.changed();
  }
  /** Load a pack on top of the bundled model ('' = back to the bundled model). */
  private async usePack(pack: string, my = this.selGen) {
    if (pack === this.loadedPack) return;
    this.packError = '';
    try {
      let sources = DEFAULT_SOURCES;
      if (pack) {
        let text = this.packs.get(pack);
        if (text === undefined) {
          const res = await fetch(new URL(pack, document.baseURI));
          if (!res.ok) throw new Error('HTTP ' + res.status);
          text = await res.text();
          this.packs.set(pack, text);
        }
        sources = [...DEFAULT_SOURCES, { name: pack.split('/').pop() ?? pack, text }];
      }
      const r = loadModel(sources);
      if (!r.model) throw new Error(r.issues.map((i) => i.msg).join('; '));
      const [lay, wd, rt] = await Promise.all([
        import('./scene/layout'),
        import('./scene/worldData'),
        import('./scene/routes'),
      ]);
      // A newer select() is loading another pack: this one must not become the active model.
      if (my !== this.selGen) return;
      setActive(r.model);
      lay.setFactoryLayout(r.model.layout);
      wd.setWorld(r.model);
      rt.setWorldRoutes(r.model.world);
      this.loadedPack = pack;
      this.modelRev++;
    } catch (err) {
      this.packError = 'Could not load ' + pack + ': ' + (err as Error).message;
    }
  }
  /** Save the current scope (and view and metric) as the player's own Scenario. */
  save(name: string) {
    const id =
      'mine-' +
      (name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'scenario');
    const sc: ScenarioT = {
      id,
      name,
      scope: { ...this.scope },
      metric: this.metric,
      view: this.flame ? 'flame' : undefined,
    };
    this.mine = [...this.mine.filter((s) => s.id !== id), sc];
    try {
      localStorage.setItem(KEY, JSON.stringify(this.mine.map((s) => scenarioToYaml(s))));
    } catch {
      /* storage unavailable: the Scenario lives for this session */
    }
    this.scenarioId = id;
  }
}
function load(): ScenarioT[] {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]).map(parseScenario);
  } catch {
    return [];
  }
}
const EDITS = 'omega.edits';
const editKey = (id: string) => id || 'free';
function loadEdits(id: string): Edits {
  try {
    const all = JSON.parse(localStorage.getItem(EDITS) ?? '{}') as Record<string, Edits>;
    const e = all[editKey(id)];
    return normEdits(e);
  } catch {
    return normEdits({});
  }
}
function saveEdits(id: string, e: Edits) {
  try {
    const all = JSON.parse(localStorage.getItem(EDITS) ?? '{}') as Record<string, Edits>;
    all[editKey(id)] = e;
    localStorage.setItem(EDITS, JSON.stringify(all));
  } catch {
    /* storage unavailable: the edits live for this session */
  }
}
const LAST = 'omega.scenario.last';
/** Start a Quest from the Quests page: load its setup Scenario ('' = free play) and enter the game. */
export async function startScenario(id: string, questId = '') {
  await scopeState.select(id);
  scopeState.questId = questId;
  scopeState.last = questId || id;
  try {
    localStorage.setItem(LAST, id);
  } catch {
    /* storage unavailable */
  }
  scopeState.phase = 'play';
}
/** Leave the game and go back to the Scenario page. */
export function backToScenarios() {
  scopeState.phase = 'pick';
}
/** On load: always the Scenario page, unless ?scenario=<id> names one to start directly. */
export async function bootScenarioPage() {
  try {
    scopeState.last = localStorage.getItem(LAST) ?? '';
  } catch {
    /* ignore */
  }
  const q = new URLSearchParams(location.search).get('scenario');
  if (q !== null && (q === '' || scopeState.all.some((x) => x.id === q))) await startScenario(q);
  else scopeState.phase = 'pick';
}
export const scopeState = new ScopeState();

// Goal ids of every bundled Scenario, so a claimed goal survives save/load.
registerGoalIds(DEFAULT_MODEL.scenarios.flatMap((x) => (x.quests ?? []).map((g) => g.id)));
