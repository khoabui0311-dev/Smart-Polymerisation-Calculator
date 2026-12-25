import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { calculate } from '../src/engine';
import { updateActualRecord } from '../src/engine/series';
import {
  BEFORE_RESTORE_KEY, databaseIdentityErrors, describeRecovery, importFormulationTransaction, loadDatabase, planIdentityRecovery, recoverLocalDatabase,
  recoveryOriginals, saveDatabase, STORAGE_KEY, validateDatabase, withCurrentRecords, type Database, type KV,
} from '../src/storage/db';
import { damaged, rawOf, SCOPES, validDatabase } from './identity-fixtures';

const { createWorkspaceManager, checked } = createRequire(import.meta.url)('../electron/workspace.cjs');
class Memory implements KV {
  m = new Map<string, string>();
  limit = Infinity;
  constructor(init: Record<string, string> = {}) { this.m = new Map(Object.entries(init)); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) {
    if ([...this.m].filter(([x]) => x !== k).reduce((n, [, y]) => n + y.length, v.length) > this.limit) throw new Error('QuotaExceededError');
    this.m.set(k, v);
  }
  removeItem(k: string) { this.m.delete(k); }
}
/** Everything except identifiers and links, to show that recovery touches nothing else. */
const content = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'id' || k === 'libraryId' ? undefined : v)));

describe('recovery plan', () => {
  for (const { name, outcome } of SCOPES)
    it(`${name}: ${outcome}`, () => {
      const db = damaged(name);
      const raw = rawOf(db);
      const plan = planIdentityRecovery(raw)!;
      expect(databaseIdentityErrors(plan.db)).toEqual([]);
      expect(checked(rawOf(plan.db))).toBeTruthy(); // the desktop accepts it too
      if (outcome === 'repair') {
        expect(plan.setAside).toEqual([]);
        expect(plan.changes.length).toBeGreaterThan(0);
        expect(content(plan.db.formulations)).toEqual(content(db.formulations));
        expect(content(plan.db.library.slice(0, db.library.length))).toEqual(content(db.library));
        expect(content(plan.db.customGroups)).toEqual(content(db.customGroups));
        for (const f of plan.db.formulations) expect(calculate(f).solve.status).toBe('solved');
      } else {
        expect(plan.setAside).toHaveLength(1);
        expect(plan.db.formulations).toEqual([]);
        expect(plan.db.library).toHaveLength(db.library.length);
      }
      expect(describeRecovery(plan)).toContain(outcome === 'repair' ? 'Kept with a new ID' : 'NOT in the copy');
      expect(planIdentityRecovery(raw)).toEqual(plan); // deterministic
    });

  it('sets aside only the affected recipe', () => {
    const db = damaged('weighed entries');
    db.formulations.push({ ...structuredClone(validDatabase().formulations[0]), id: 'healthy' });
    expect(planIdentityRecovery(rawOf(db))!.db.formulations.map((f) => f.id)).toEqual(['healthy']);
  });

  it('follows a material link only when the line itself says which material is meant', () => {
    const db = damaged('material library');
    const id = db.library[0].id;
    const f = db.formulations[0];
    f.lines.push({ ...structuredClone(f.lines[0]), id: 'line-2' }, { ...structuredClone(f.lines[0]), id: 'line-3' });
    f.lines[1].chemical.name = 'Other material';
    f.lines[2].chemical.name = 'Renamed since';
    const plan = planIdentityRecovery(rawOf(db))!;
    const renamed = plan.db.library.find((c) => c.name === 'Other material')!;
    expect(renamed.id).not.toBe(id);
    expect(plan.db.formulations[0].lines.map((l) => l.libraryId)).toEqual([id, renamed.id, undefined]);
    expect(plan.changes.join()).toMatch(/1 recipe lines .*lose the link/);
  });

  it('gives a copied lab record the same new ID in the recipe and its saved versions', () => {
    const db = damaged('lab records');
    db.formulations[0].history[0].snapshot.actuals = structuredClone(db.formulations[0].actuals);
    const f = planIdentityRecovery(rawOf(db))!.db.formulations[0];
    expect(f.history[0].snapshot.actuals.map((a) => a.id)).toEqual(f.actuals.map((a) => a.id));
    expect(new Set(f.actuals.map((a) => a.id)).size).toBe(3);
  });

  it('is offered only for ambiguous IDs, not for valid, corrupt, malformed or newer data', () => {
    expect(planIdentityRecovery(rawOf(validDatabase()))).toBeUndefined();
    expect(planIdentityRecovery('{oops')).toBeUndefined();
    expect(planIdentityRecovery('{"schemaVersion":1}')).toBeUndefined();
    expect(planIdentityRecovery(rawOf({ ...damaged('lab records'), schemaVersion: 2 }))).toBeUndefined();
  });
});

describe('browser recovery keeps the source byte for byte', () => {
  const raw = rawOf(damaged('lab records'));
  const plan = () => planIdentityRecovery(raw)!.db;

  it('stores the original first, leaves the undo copy alone, and opens', () => {
    const kv = new Memory({ [STORAGE_KEY]: raw, [BEFORE_RESTORE_KEY]: 'undo bytes' });
    const { originalKey } = recoverLocalDatabase(kv, raw, plan());
    expect(kv.getItem(originalKey)).toBe(raw);
    expect(kv.getItem(BEFORE_RESTORE_KEY)).toBe('undo bytes');
    expect(loadDatabase(kv).db.formulations[0].actuals).toHaveLength(3);
    // a second recovery never replaces the first original
    const other = rawOf(damaged('material library'));
    kv.setItem(STORAGE_KEY, other);
    recoverLocalDatabase(kv, other, planIdentityRecovery(other)!.db);
    expect(recoveryOriginals(kv).map((o) => o.raw)).toEqual([raw, other]);
  });

  it('changes nothing without room for the original, without room for the copy, or if the data changed meanwhile', () => {
    for (const limit of [raw.length + 10, raw.length * 1.5, raw.length * 2]) {
      const kv = new Memory({ [STORAGE_KEY]: raw });
      kv.limit = limit;
      // At 2× the original fits, but a copy larger than the source (here: with a long note) does not.
      expect(() => recoverLocalDatabase(kv, raw, { ...plan(), settings: { ...plan().settings, displayName: 'x'.repeat(raw.length) } })).toThrow(/Nothing was changed/);
      expect([...kv.m]).toEqual([[STORAGE_KEY, raw]]);
    }
    const kv = new Memory({ [STORAGE_KEY]: raw + ' ' });
    expect(() => recoverLocalDatabase(kv, raw, plan())).toThrow(/changed since/);
    expect([...kv.m]).toEqual([[STORAGE_KEY, raw + ' ']]);
  });
});

describe('desktop recovery writes a separate file', () => {
  let root: string;
  beforeEach(() => void (root = mkdtempSync(join(tmpdir(), 'kpa-recovery-'))));
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  it('leaves the refused workspace and its folder untouched', () => {
    const [profile, folder, target] = ['profile', 'data', 'copy'].map((d) => join(root, d));
    [profile, folder, target].forEach((d) => mkdirSync(d));
    const file = join(folder, 'polylab-workspace.json');
    const first = createWorkspaceManager(profile);
    expect(first.readSource()).toBeNull();
    first.activate(first.prepare(file, 'create').token, rawOf(validDatabase()));
    const raw = rawOf(damaged('lab records'));
    writeFileSync(file, raw);
    const w = createWorkspaceManager(profile);
    expect(() => w.bootstrap()).toThrow(/duplicate/);
    expect(w.readSource()).toEqual({ file, data: raw });
    expect(() => w.prepare(file, 'fork')).toThrow(/already contains/);
    const copy = join(target, 'polylab-workspace.json');
    const fixed = JSON.stringify(planIdentityRecovery(raw)!.db);
    w.activate(w.prepare(copy, 'fork').token, fixed);
    expect(createWorkspaceManager(profile).bootstrap()).toMatchObject({ file: copy, data: fixed });
    expect(readFileSync(file, 'utf8')).toBe(raw);
    expect(readdirSync(folder)).toEqual(['polylab-workspace.json']);
  });
});

describe('importing a formulation file is all or nothing', () => {
  const base = validDatabase();
  const file = (db: Database) => ({ ...structuredClone(db.formulations[0]), id: 'imported' });
  for (const name of SCOPES.filter((s) => !['material library', 'formulations', 'custom groups'].includes(s.name)).map((s) => s.name))
    it(`refuses ${name} before writing`, () => {
      const before = rawOf(base);
      expect(() => importFormulationTransaction(base, file(damaged(name)), () => { throw Error('unexpected write'); })).toThrow(/duplicate ID/);
      expect(rawOf(base)).toBe(before);
    });
  it('adds a valid file, and nothing when it cannot be saved or the ID exists', () => {
    const kv = new Memory();
    expect(saveDatabase(kv, base).ok).toBe(true);
    const before = kv.getItem(STORAGE_KEY)!;
    kv.limit = before.length;
    expect(() => importFormulationTransaction(base, file(base), (n) => saveDatabase(kv, n))).toThrow(/nothing was imported/);
    expect(() => importFormulationTransaction(base, base.formulations[0], (n) => saveDatabase(kv, n))).toThrow(/already exists/);
    expect(kv.getItem(STORAGE_KEY)).toBe(before);
    kv.limit = Infinity;
    const next = importFormulationTransaction(base, file(base), (n) => saveDatabase(kv, n));
    expect(next.formulations.map((f) => f.id)).toEqual(['imported', 'recipe']);
    expect(loadDatabase(kv).db.formulations[0].actuals).toEqual(base.formulations[0].actuals);
  });
});

describe('finalized lab records', () => {
  const f = validDatabase().formulations[0];
  it('change only by reopening, and an edit reaches only the record it names', () => {
    expect(updateActualRecord(f.actuals, 'final', { sampleId: 'x' })).toBe(f.actuals);
    expect(updateActualRecord(f.actuals, 'final', { entries: [] })).toBe(f.actuals);
    expect(updateActualRecord(f.actuals, 'missing', { sampleId: 'x' })).toBe(f.actuals);
    const edited = updateActualRecord(f.actuals, 'draft', { sampleId: 'x' });
    expect(edited[0].sampleId).toBe('x');
    expect(edited[1]).toBe(f.actuals[1]);
    const ambiguous = [f.actuals[0], { ...f.actuals[1], id: 'draft' }];
    expect(updateActualRecord(ambiguous, 'draft', { sampleId: 'x' })).toBe(ambiguous);
    const reopened = updateActualRecord(f.actuals, 'final', { status: 'draft', finalizedAt: undefined });
    expect(updateActualRecord(reopened, 'final', { sampleId: 'x' })[1].sampleId).toBe('x');
  });
  it('survive undo of a recipe edit, together with the saved versions', () => {
    const earlier = { ...f, name: 'before', actuals: [], history: [], revision: 1 };
    const back = withCurrentRecords(earlier, f);
    expect(back).toEqual({ ...f, name: 'before' });
    expect(validateDatabase({ ...validDatabase(), formulations: [back] }).ok).toBe(true);
  });
});
