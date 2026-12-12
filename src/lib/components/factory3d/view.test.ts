import { describe, expect, it } from 'vitest';
import { view } from './view.svelte';

describe('shared view coordinate', () => {
  it('addresses the view by space level x time level', () => {
    view.space = 'country:THA';
    view.time = 'month';
    expect(view.key).toBe('country:THA x month');
    expect(view.levelName).toBe('Month');
  });
});
