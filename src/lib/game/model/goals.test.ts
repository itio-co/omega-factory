import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCES } from './default';
import { claimGoal, goalProgress, lineBottleneck } from './goals';
import { load } from './load';
import pack from '../packs/electronic-circuits.yaml?raw';

const m = load([...DEFAULT_SOURCES, { name: 'electronic-circuits.yaml', text: pack }]).model!;
const sc = (id: string) => m.scenarios.find((s) => s.id === id)!;

describe('Scenario goals', () => {
  it('cable-starved goal is open with 2 cable assemblers and completes once they go back to 3', () => {
    const s = sc('circuits-cable-starved');
    const goal = s.quests![0];
    expect(goalProgress(goal, { model: m, scenario: s }).complete).toBe(false);
    const fixed = goalProgress(goal, {
      model: m,
      scenario: s,
      overrides: [{ component: 'cable', field: 'count', value: 3 }],
    });
    expect(fixed.complete).toBe(true);
  });
  it('balanced goal needs the throughput held for its duration', () => {
    const s = sc('circuits-balanced');
    const goal = s.quests![0];
    expect(goalProgress(goal, { model: m, scenario: s, heldFor: 0 }).complete).toBe(false);
    expect(goalProgress(goal, { model: m, scenario: s, heldFor: 120 }).complete).toBe(true);
  });
  it('upgrade goal: the bottleneck is a furnace', () => {
    const s = sc('circuits-upgrade');
    expect(['sm', 'copper-furnace']).toContain(lineBottleneck(m, s));
    expect(goalProgress(s.quests![0], { model: m, scenario: s }).complete).toBe(true);
  });
  it('completion is recorded once in the quest claimed list', () => {
    const g = { state: { quests: { claimed: [] as string[] } } };
    const once = claimGoal(g, 'circuits-starved-restore');
    expect(once.state.quests.claimed).toEqual(['circuits-starved-restore']);
    expect(claimGoal(once, 'circuits-starved-restore')).toBe(once);
  });
});
