import { describe, expect, it } from 'vitest';
import { deliver, knowledgeOf, remember, staleness, type Known, type Message } from './knowledge';

// Source of every module under src/lib/game, to check the Logic / Information boundary.
const SRC = import.meta.glob(['../**/*.ts', '!../**/*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const imports = (src: string) => [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
const ENGINE =
  /^\.\.\/(engine|factory|flow|types|catalog|transport|transport-model|collection|persistence|quests|things|logic)$/;

describe('game Logic vs in-game Information', () => {
  it('sees both sides', () => {
    expect(SRC['./bridge.ts']).toContain('gameCategory');
    expect(SRC['../engine.ts']).toBeDefined();
  });
  it('only the bridge reads the engine from the model', () => {
    const offenders = Object.entries(SRC)
      .filter(([f]) => f.startsWith('./') && f !== './bridge.ts')
      .filter(([, s]) => imports(s).some((i) => ENGINE.test(i)))
      .map(([f]) => f);
    expect(offenders).toEqual([]);
  });
  it('the bridge only imports engine types and read-only helpers, never engine actions', () => {
    const s = SRC['./bridge.ts'];
    expect(imports(s)).not.toContain('../engine');
    expect(s).not.toMatch(/game\.[a-zA-Z.]+\s*=[^=]/);
  });
  it('the engine does not depend on the model or on knowledge', () => {
    const offenders = Object.entries(SRC)
      .filter(
        ([f]) => f.startsWith('../') && !f.startsWith('../model/') && !f.startsWith('../packs/'),
      )
      .filter(([, s]) => imports(s).some((i) => i.includes('model/')))
      .map(([f]) => f);
    expect(offenders).toEqual([]);
  });
  it('knowledge.ts imports nothing from the engine or the model', () => {
    expect(imports(SRC['./knowledge.ts'])).toEqual([]);
  });
  it('actors only know what has arrived, newest first, and how stale it is', () => {
    const stock = new Map<string, Known<number>>();
    remember(stock, 'stock:f1', deliver(10, 'erp-f1', 0, 5), 3);
    expect(stock.size).toBe(0);
    remember(stock, 'stock:f1', deliver(10, 'erp-f1', 0, 5), 5);
    remember(stock, 'stock:f1', deliver(7, 'erp-f1', 4, 0), 6);
    remember(stock, 'stock:f1', deliver(9, 'erp-f1', 2, 0), 6);
    expect(stock.get('stock:f1')!.value).toBe(7);
    expect(staleness(stock.get('stock:f1')!, 10)).toBe(6);
  });
  it('knowledge comes only from received, arrived, not-lost messages', () => {
    const msg = (o: Partial<Message<number>>): Message<number> => ({
      type: 'stock-report',
      sender: 'wms',
      receiver: 'erp',
      carrier: 'electric',
      size: 200,
      tSent: 0,
      tArrive: 1,
      body: 1,
      ...o,
    });
    const k = knowledgeOf(
      'erp',
      [
        msg({}),
        msg({ tSent: 2, tArrive: 9, body: 2 }),
        msg({ tSent: 3, tArrive: 4, body: 3, lost: true }),
        msg({ receiver: 'mes', body: 4 }),
      ],
      5,
    );
    expect(k.get('stock-report')!.value).toBe(1);
  });
});
