import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BEFORE_RESTORE_KEY, loadDatabase, readBeforeRestore, restoreRevision, saveDatabase, STORAGE_KEY, upsertFormulation, validateDatabase, type KV } from '../src/storage/db';
import { damaged, rawOf, SCOPES, validDatabase } from './identity-fixtures';

const { createWorkspaceManager, checked } = createRequire(import.meta.url)('../electron/workspace.cjs');
const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } satisfies KV & { m: Map<string, string> };
};
let root: string;
beforeEach(() => void (root = mkdtempSync(join(tmpdir(), 'kpa-identity-'))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('ambiguous identity is refused at every storage boundary, with the bytes unchanged', () => {
  for (const { name } of SCOPES) {
    it(`browser storage: ${name}`, () => {
      const raw = rawOf(damaged(name));
      const kv = memory({ [STORAGE_KEY]: raw, [BEFORE_RESTORE_KEY]: raw });
      expect(validateDatabase(JSON.parse(raw)).ok).toBe(false);
      expect(() => loadDatabase(kv)).toThrow(/duplicate/);
      expect(readBeforeRestore(kv)).toBeUndefined();
      expect([...kv.m.values()]).toEqual([raw, raw]);
      const valid = rawOf(validDatabase());
      kv.setItem(STORAGE_KEY, valid);
      expect(saveDatabase(kv, damaged(name)).ok).toBe(false);
      expect(kv.getItem(STORAGE_KEY)).toBe(valid);
    });
    it(`desktop workspace file: ${name}`, () => {
      const raw = rawOf(damaged(name));
      expect(() => checked(raw)).toThrow(/duplicate/);
      const profile = join(root, 'profile'), folder = join(root, 'data'), file = join(folder, 'w.json');
      mkdirSync(profile);
      mkdirSync(folder);
      const w = createWorkspaceManager(profile);
      const valid = rawOf(validDatabase());
      w.activate(w.prepare(file, 'create').token, valid);
      expect(() => w.save(raw)).toThrow(/duplicate/);
      expect(() => w.keepUndo(raw)).toThrow(/duplicate/);
      expect(readFileSync(file, 'utf8')).toBe(valid);
      writeFileSync(file, raw);
      expect(() => createWorkspaceManager(profile).bootstrap()).toThrow(/duplicate/);
      expect(readFileSync(file, 'utf8')).toBe(raw);
      expect(readdirSync(folder)).toEqual(['w.json']);
    });
  }

  it('accepts valid, shared and legacy references', () => {
    const db = validDatabase();
    const other = structuredClone(db.formulations[0]); // same line, record and chemical IDs in another recipe
    other.id = 'recipe-2';
    other.seriesId = db.formulations[0].seriesId = 'series';
    db.formulations.push(other);
    const legacy = structuredClone(other);
    legacy.id = 'recipe-3';
    legacy.actuals = [{ id: 'legacy', sampleId: 'S', date: '2024-01-01', createdAt: '2024-01-01', entries: [{ lineId: 'line-removed-since', mass: 1 }, { lineId: 'line-1' }] }];
    legacy.history = [];
    db.formulations.push(legacy);
    const raw = rawOf(db);
    expect(validateDatabase(JSON.parse(raw)).ok).toBe(true);
    expect(checked(raw)).toBe(raw);
    const loaded = loadDatabase(memory({ [STORAGE_KEY]: raw })).db;
    expect(loaded.formulations.map((f) => f.actuals)).toEqual(db.formulations.map((f) => f.actuals));
  });
});

describe('restoring a saved version changes the recipe, not the lab records', () => {
  it('keeps records weighed and finalized after that version', () => {
    let db = validDatabase();
    db = upsertFormulation(db, { ...db.formulations[0], actuals: [...db.formulations[0].actuals, { ...db.formulations[0].actuals[1], id: 'later', sampleId: 'later' }] });
    const now = db.formulations[0];
    const back = restoreRevision(now, 1)!;
    expect(back.lines).toEqual(now.history.find((h) => h.revision === 1)!.snapshot.lines);
    expect(back.actuals).toEqual(now.actuals);
    const saved = upsertFormulation(db, back).formulations[0];
    expect(saved.actuals.map((a) => a.id)).toEqual(['draft', 'final', 'later']);
    expect(saved.revision).toBe(now.revision + 1);
  });
});
