import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { Doc } from '../../demo/model/schema';

const FILE = 'src/lib/game/packs/omega.schema.json';
const gen = () =>
  JSON.stringify(z.toJSONSchema(Doc, { io: 'input', unrepresentable: 'any' }), null, 2) + '\n';

describe('JSON Schema', () => {
  it('is up to date with the zod schema (UPDATE_SCHEMA=1 to regenerate)', () => {
    const json = gen();
    if (process.env.UPDATE_SCHEMA || !existsSync(FILE)) writeFileSync(FILE, json);
    expect(readFileSync(FILE, 'utf8')).toBe(json);
  });
});
