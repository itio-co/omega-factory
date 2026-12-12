import { LineCounter, parseDocument } from 'yaml';

/** A position in the source text, 1-based. */
export type Located = { line?: number; col?: number };
export type FrontendResult = {
  /** Plain data (objects, arrays, numbers, strings) for the schema; absent when the text did not parse. */
  data?: unknown;
  errors: ({ msg: string } & Located)[];
  /** Where a schema path (e.g. ['factory', 'components', 3]) sits in the source, nearest ancestor first. */
  locate(path: (string | number)[]): Located;
};
/**
 * A source language for the model. The schema and validator only see plain data, so a new language plugs in
 * here without touching them. YAML is the first frontend; a Yai Lang frontend comes in phase 2 and must depend
 * on the pinned published YaiLang Core release (yailang-core-v0.1.0), not a local checkout.
 */
export interface ModelFrontend {
  id: string;
  /** File extensions this frontend reads, e.g. ['.yaml', '.yml']. */
  extensions: string[];
  parse(text: string): FrontendResult;
}

export const yamlFrontend: ModelFrontend = {
  id: 'yaml',
  extensions: ['.yaml', '.yml'],
  parse(text) {
    const lc = new LineCounter();
    const doc = parseDocument(text, { lineCounter: lc, prettyErrors: false });
    const errors = doc.errors.map((err) => ({
      msg: err.message.split('\n')[0],
      ...lc.linePos(err.pos[0]),
    }));
    return {
      data: errors.length ? undefined : doc.toJS(),
      errors,
      locate(path) {
        for (let n = path.length; n >= 0; n--) {
          const node = doc.getIn(path.slice(0, n), true) as
            { range?: [number, number, number] } | undefined;
          if (node && node.range) return lc.linePos(node.range[0]);
        }
        return {};
      },
    };
  },
};

const FRONTENDS: ModelFrontend[] = [yamlFrontend];
/** Register another source language (phase 2: Yai Lang). */
export function registerFrontend(f: ModelFrontend) {
  if (!FRONTENDS.some((x) => x.id === f.id)) FRONTENDS.unshift(f);
}
/** The frontend for a file name; YAML when nothing else claims it. */
export const frontendFor = (name: string) =>
  FRONTENDS.find((f) => f.extensions.some((e) => name.endsWith(e))) ?? yamlFrontend;
