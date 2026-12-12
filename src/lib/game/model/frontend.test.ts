import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCES } from './default';
import { frontendFor, registerFrontend, yamlFrontend, type ModelFrontend } from './frontend';
import { load } from './load';
import { parse } from 'yaml';

describe('model frontends', () => {
  it('YAML is the default and reports positions', () => {
    expect(frontendFor('x.yaml')).toBe(yamlFrontend);
    const r = yamlFrontend.parse('a:\n  b: [1, 2\n');
    expect(r.data).toBeUndefined();
    expect(r.errors[0].line).toBeGreaterThan(0);
    const ok = yamlFrontend.parse('a:\n  b: 1\n');
    expect(ok.locate(['a', 'b'])).toEqual({ line: 2, col: 6 });
  });
  it('the validator is independent of the parser: a JSON frontend loads the same model', () => {
    const json: ModelFrontend = {
      id: 'json',
      extensions: ['.json'],
      parse: (text) => ({ data: JSON.parse(text), errors: [], locate: () => ({}) }),
    };
    registerFrontend(json);
    const asJson = DEFAULT_SOURCES.map((s) => ({
      name: s.name.replace('.yaml', '.json'),
      text: JSON.stringify(parse(s.text)),
    }));
    const a = load(DEFAULT_SOURCES).model!;
    const b = load(asJson);
    expect(b.issues).toEqual([]);
    expect(b.model!.C.mors.length).toBe(a.C.mors.length);
    expect(b.model!.factory.components.map((c) => c.id)).toEqual(
      a.factory.components.map((c) => c.id),
    );
  });
});
