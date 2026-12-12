import { ACTIVE, setActive } from '../../game/model/active';
import { DEFAULT_SOURCES } from '../../game/model/default';
import { load as loadModel } from '../../game/model/load';
import {
  EMPTY_SCOPE,
  parseScenario,
  scenarioToYaml,
  type ScenarioT,
  type Scope,
} from '../../game/model/scope';
import { setShared, shared } from './scene/core';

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
  flame = $state(false);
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
  async select(id: string) {
    const want = this.all.find((s) => s.id === id);
    await this.usePack(want?.pack ?? '');
    this.scenarioId = id;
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
  /** Load a pack on top of the bundled model ('' = back to the bundled model). */
  private async usePack(pack: string) {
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
      setActive(r.model);
      const [lay, wd, rt] = await Promise.all([
        import('./scene/layout'),
        import('./scene/worldData'),
        import('./scene/routes'),
      ]);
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
export const scopeState = new ScopeState();
