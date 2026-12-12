/**
 * Scenario goals = Quest goals (decision: Scenario = start state + Quest goals). A goal has the Quest shape
 * (id, title, description, objectives, reward) and its completion is recorded in the same claimed list the
 * Quests panel uses. Two generic condition types are added for lines: a metric held against a value, and the
 * bottleneck being one of the named stations. Values live in YAML.
 */
import { parseQty } from './physics';
import type { Model } from './load';
import { applyOverrides, type ScenarioT } from './scope';
import { stationLoad, steadyState, type LineResult } from './line';

export type Goal = NonNullable<ScenarioT['quests']>[number];
export type GoalObjective = Goal['objectives'][number];

const seconds = (v: string | number | undefined) => {
  if (v === undefined) return 0;
  try {
    const q = parseQty(String(v));
    return q.dim === 'time' ? q.v : 0;
  } catch {
    return 0;
  }
};

/** The station with the highest load against its consumers: the line's bottleneck. */
export function lineBottleneck(m: Model, scenario?: ScenarioT): string | null {
  const mm = scenario ? applyOverrides(m, scenario) : m;
  const line = steadyState(mm);
  let best: string | null = null,
    top = -1;
  for (const s of line.stations) {
    const load = stationLoad(line, mm, s.id);
    if (load > top + 1e-9) {
      top = load;
      best = s.id;
    }
  }
  return best;
}

export type GoalContext = {
  model: Model;
  scenario?: ScenarioT;
  /** Seconds of sim time the throughput condition has held (0 if unknown). */
  heldFor?: number;
  /** Extra overrides the player made while playing (for example adding a cable assembler). */
  overrides?: ScenarioT['overrides'];
  /** Ignore the Scenario's own overrides (the player undid them). */
  ignore?: boolean;
  /** The line as the belts on the plan connect it (player belts); omitted = the unconstrained line. */
  line?: LineResult;
};

export function objectiveProgress(o: GoalObjective, ctx: GoalContext) {
  const sc: ScenarioT | undefined = ctx.scenario
    ? {
        ...ctx.scenario,
        overrides: [
          ...(ctx.ignore ? [] : (ctx.scenario.overrides ?? [])),
          ...(ctx.overrides ?? []),
        ],
      }
    : ctx.overrides?.length
      ? ({ id: 'play', overrides: ctx.overrides } as ScenarioT)
      : undefined;
  const mm = sc ? applyOverrides(ctx.model, sc) : ctx.model;
  if (o.type === 'bottleneck') {
    const b = lineBottleneck(ctx.model, sc);
    const ok = !!b && o.stations.includes(b);
    return {
      label: 'Bottleneck: ' + o.stations.join(' or '),
      current: ok ? 1 : 0,
      target: 1,
      complete: ok,
    };
  }
  if (o.metric === 'count') {
    const c = mm.factory.components.find((x) => x.id === o.component);
    const n = c?.count ?? 1;
    const ok = o.op === '>=' ? n >= o.value : n <= o.value;
    return {
      label: (o.component ?? '') + ' count ' + o.op + ' ' + o.value,
      current: n,
      target: o.value,
      complete: ok,
    };
  }
  const perMin = (ctx.line ?? steadyState(mm)).outputPerMinute;
  const meets = o.op === '>=' ? perMin >= o.value - 1e-9 : perMin <= o.value + 1e-9;
  const need = seconds(o.hold);
  const held = need > 0 ? Math.min(ctx.heldFor ?? 0, need) : 0;
  const ok = meets && (need <= 0 || (ctx.heldFor ?? 0) >= need);
  return {
    label:
      'Throughput ' + o.op + ' ' + o.value + '/min' + (need > 0 ? ' for ' + String(o.hold) : ''),
    current: meets ? (need > 0 ? held : perMin) : perMin,
    target: need > 0 ? need : o.value,
    complete: ok,
    perMinute: perMin,
  };
}

export function goalProgress(g: Goal, ctx: GoalContext) {
  const objectives = g.objectives.map((o) => objectiveProgress(o, ctx));
  return { objectives, complete: objectives.every((x) => x.complete) };
}

/** Same completion path as quests: a finished goal is recorded once in state.quests.claimed. */
export function claimGoal<T extends { state: { quests: { claimed: string[] } } }>(
  game: T,
  goalId: string,
): T {
  if (game.state.quests.claimed.includes(goalId)) return game;
  const next = structuredClone(game);
  next.state.quests.claimed.push(goalId);
  return next;
}
