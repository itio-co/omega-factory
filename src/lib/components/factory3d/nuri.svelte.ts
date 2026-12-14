// Read-only figures for the console-style chrome (KPI cards, Site flow, Place panel, Journey, station table).
// Everything is derived from the same steady-state line the board draws; nothing here writes game state.
import { ACTIVE } from '../../game/model/active';
import { applyOverrides } from '../../game/model/scope';
import { objectiveProgress } from '../../game/model/goals';
import { secondsOf } from '../../game/model/time';
import { scopeState } from './scope.svelte';
import { view } from './view.svelte';

export type Status = 'Running' | 'Bottleneck' | 'Starved' | 'Idle';
export const tone = (s: Status) =>
  s === 'Running' ? 'ok' : s === 'Bottleneck' ? 'warn' : s === 'Starved' ? 'bad' : 'idle';

/** Per-minute (or per the time bar's unit) text for a per-second rate. */
export function rateText(perSec: number) {
  const unit = view.time === 's' ? 's' : view.time === 'h' ? 'h' : 'min';
  const v = perSec * secondsOf(unit);
  return (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10) + '/' + unit;
}

export function facts() {
  // Reading these keeps the callers' $derived in step with Scenario changes and edits.
  void scopeState.modelRev;
  void scopeState.edits;
  const line = scopeState.line();
  const layout = scopeState.layoutNow();
  const model = scopeState.effective ? applyOverrides(ACTIVE, scopeState.effective) : ACTIVE;
  const count = (id: string) => model.factory.components.find((c) => c.id === id)?.count;
  const byId = new Map(line.stations.map((s) => [s.id, s]));
  const status = (id: string): Status => {
    const s = byId.get(id);
    if (!s) return 'Idle';
    if (line.bottleneck === id) return 'Bottleneck';
    if (s.starved) return 'Starved';
    return s.rate > 1e-9 ? 'Running' : 'Idle';
  };
  const machines = layout.machines.filter((m) => !m.gate && m.kind !== 'power');
  const stations = machines.map((m) => {
    const s = byId.get(m.id.split('~')[0]);
    return {
      id: m.id,
      name: m.name,
      kind: m.kind,
      section: m.section,
      count: count(m.id),
      rate: s?.rate ?? 0,
      util: Math.min(1, s?.utilization ?? 0),
      status: status(m.id.split('~')[0]),
      cargo: s?.cargo ?? m.output ?? '',
    };
  });
  const stages = layout.sections.map((sec) => {
    const own = stations.filter((s) => s.section === sec.id);
    return {
      id: sec.id,
      name: sec.name,
      stations: own,
      running: own.filter((s) => s.status === 'Running' || s.status === 'Bottleneck').length,
      rate: Math.max(0, ...own.map((s) => s.rate)),
    };
  });
  const belts = line.flows.map((f) => ({
    id: f.from + '>' + f.to,
    from: layout.machines.find((m) => m.id === f.from)?.name ?? f.from,
    to: layout.machines.find((m) => m.id === f.to)?.name ?? f.to,
    cargo: f.cargo,
    rate: f.rate,
    util: Math.min(1, f.utilization),
    status: (f.utilization > 1.01 ? 'Bottleneck' : f.rate > 1e-9 ? 'Running' : 'Idle') as Status,
  }));
  // The journey of one item: from the inlet along the first outgoing flow of each station to the outlet.
  const inlet = layout.machines.find((m) => m.gate === 'inlet');
  const steps: typeof stations = [];
  const seen = new Set<string>();
  let at = inlet?.id ?? '';
  while (at && !seen.has(at) && steps.length < 12) {
    seen.add(at);
    const next = line.flows.find((f) => f.from === at)?.to;
    if (!next) break;
    const st = stations.find((s) => s.id === next);
    if (st) steps.push(st);
    at = next;
  }
  // Throughput against the active Scenario's quest target, when it has one.
  const sc = scopeState.all.find((x) => x.id === scopeState.scenarioId);
  const goal = sc?.quests
    ?.flatMap((q) => q.objectives)
    .find((o) => o.type === 'metric' && o.metric === 'throughput');
  const prog = goal
    ? objectiveProgress(goal, {
        model: ACTIVE,
        scenario: sc,
        overrides: scopeState.playOverrides,
        line,
        ignore: scopeState.ignoreOverrides,
      })
    : null;
  const busy = stations.filter((s) => s.rate > 1e-9);
  return {
    scenario: sc,
    out: line.outputPerMinute,
    target: prog ? prog.target : null,
    util: busy.length ? busy.reduce((a, s) => a + s.util, 0) / busy.length : 0,
    bottleneck: stations.find((s) => s.status === 'Bottleneck')?.name ?? null,
    stations,
    stages,
    belts,
    steps,
    finished: line.stations.at(-1)?.cargo ?? '',
  };
}
