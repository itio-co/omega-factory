import { ACTIVE } from '../../game/model/active';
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
  select(id: string) {
    this.scenarioId = id;
    const sc = this.all.find((s) => s.id === id);
    if (!sc) return this.set({ ...EMPTY_SCOPE });
    this.set({ ...sc.scope });
    if (sc.metric) this.metric = sc.metric;
    if (sc.view) this.flame = sc.view === 'flame';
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
