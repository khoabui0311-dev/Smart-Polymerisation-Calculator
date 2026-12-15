import { describe, expect, it } from 'vitest';
import { newFormulation } from '../src/engine';
import {
  BEFORE_RESTORE_KEY,
  validateDatabase,
  loadDatabase,
  importMaterialsTransaction,
  STORAGE_KEY,
  backupReminder,
  emptyDatabase,
  keepBeforeRestore,
  readBeforeRestore,
  saveDatabase,
  storageUsage,
  upsertFormulation,
  type Database,
  type KV,
} from '../src/storage/db';

class MemKV implements KV {
  m = new Map<string, string>();
  limit = Infinity;
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    const used = [...this.m.entries()].filter(([x]) => x !== k).reduce((n, [, y]) => n + y.length, 0);
    if (used + v.length > this.limit) throw new Error('QuotaExceededError');
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

const DAY = 864e5;
function dbWith(n: number, at: string): Database {
  let db = emptyDatabase();
  for (let i = 0; i < n; i++) {
    const f = newFormulation(`F${i}`, 'none');
    db = upsertFormulation(db, { ...f, createdAt: at, updatedAt: at });
  }
  db.formulations = db.formulations.map((f) => ({ ...f, createdAt: at, updatedAt: at }));
  return db;
}

describe('backup reminder', () => {
  const now = new Date('2026-06-10T12:00:00Z');
  it('no formulations → no reminder', () => {
    expect(backupReminder(emptyDatabase(), now).due).toBe(false);
  });
  it('fresh work without backup is not nagged on day one', () => {
    expect(backupReminder(dbWith(2, new Date(now.getTime() - DAY).toISOString()), now)).toEqual({ due: false, changed: 2 });
  });
  it('a week of un-backed-up work → reminder', () => {
    expect(backupReminder(dbWith(2, new Date(now.getTime() - 8 * DAY).toISOString()), now).due).toBe(true);
  });
  it('10 changed formulations → reminder even within a week', () => {
    expect(backupReminder(dbWith(10, new Date(now.getTime() - DAY).toISOString()), now).due).toBe(true);
  });
  it('nothing changed since the backup → no reminder', () => {
    const db = dbWith(3, new Date(now.getTime() - 30 * DAY).toISOString());
    db.settings.lastBackupAt = new Date(now.getTime() - 20 * DAY).toISOString();
    expect(backupReminder(db, now)).toEqual({ due: false, changed: 0 });
  });
  it('snooze suppresses it', () => {
    const db = dbWith(3, new Date(now.getTime() - 30 * DAY).toISOString());
    db.settings.backupReminderSnoozedUntil = new Date(now.getTime() + DAY).toISOString();
    expect(backupReminder(db, now).due).toBe(false);
  });
});

describe('safe restore and storage', () => {
  it('keeps the previous database so a restore can be undone', () => {
    const kv = new MemKV();
    const before = dbWith(3, '2026-01-01T00:00:00.000Z');
    saveDatabase(kv, before);
    expect(keepBeforeRestore(kv, before)).toBe(true);
    saveDatabase(kv, emptyDatabase()); // the restore/reset
    const back = readBeforeRestore(kv);
    expect(back?.db.formulations.map((f) => f.name).sort()).toEqual(['F0', 'F1', 'F2']);
    expect(back?.keptAt).toBeTypeOf('string');
  });
  it('a corrupt undo copy is ignored, not thrown', () => {
    const kv = new MemKV();
    kv.setItem(BEFORE_RESTORE_KEY, '{oops');
    expect(readBeforeRestore(kv)).toBeUndefined();
  });
  it('reports usage and fails visibly (not silently) when storage is full', () => {
    const kv = new MemKV();
    const db = dbWith(5, '2026-01-01T00:00:00.000Z');
    expect(saveDatabase(kv, db).ok).toBe(true);
    const u = storageUsage(kv);
    expect(u.chars).toBe(kv.getItem(STORAGE_KEY)!.length);
    expect(u.fraction).toBeGreaterThan(0);
    kv.limit = u.chars; // no room to grow
    const bigger = dbWith(6, '2026-01-01T00:00:00.000Z');
    const r = saveDatabase(kv, bigger);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/Quota/);
    // the previously stored data are still intact
    expect(JSON.parse(kv.getItem(STORAGE_KEY)!).formulations).toHaveLength(5);
    expect(keepBeforeRestore(kv, bigger)).toBe(false);
  });
});

describe('D-2: reject ambiguous identity without modifying the stored bytes',()=>{
  it('refuses duplicate material IDs before migration and on save',()=>{
    const kv=new MemKV(), db=emptyDatabase();
    const duplicate={...db,library:[...db.library,{...db.library[0],name:'Conflicting material'}]};
    const raw=JSON.stringify(duplicate);
    kv.setItem(STORAGE_KEY,raw);
    const v=validateDatabase(duplicate);
    expect(v.ok).toBe(false);
    if(!v.ok)expect(v.error).toMatch(/duplicate ID/);
    expect(()=>loadDatabase(kv)).toThrow(/duplicate ID/);
    expect(kv.getItem(STORAGE_KEY)).toBe(raw);
    expect(saveDatabase(kv,duplicate).ok).toBe(false);
    expect(kv.getItem(STORAGE_KEY)).toBe(raw);
  });
  it('does not silently merge duplicate formulations',()=>{
    const db=dbWith(1,'2026-01-01T00:00:00.000Z');
    expect(validateDatabase({...db,formulations:[db.formulations[0],db.formulations[0]]}).ok).toBe(false);
  });
});

describe('D-3: transactional material imports',()=>{
  it('keeps the previous in-memory database and disk bytes if an import crosses the quota',()=>{
    const kv=new MemKV(),db=emptyDatabase();
    expect(saveDatabase(kv,db).ok).toBe(true);
    const before=kv.getItem(STORAGE_KEY)!;
    kv.limit=before.length;
    const material={...db.library[0],id:'new-material',notes:'x'.repeat(10000)};
    expect(()=>importMaterialsTransaction(db,[material],next=>saveDatabase(kv,next))).toThrow(/QuotaExceededError.*no materials imported/);
    expect(db.library.some(c=>c.id==='new-material')).toBe(false);
    expect(kv.getItem(STORAGE_KEY)).toBe(before);
    kv.limit=Infinity;
    const imported=importMaterialsTransaction(db,[material],next=>saveDatabase(kv,next));
    expect(imported.library[0]).toEqual(material);
    expect(loadDatabase(kv).db.library[0]).toEqual(material);
  });
  it('rejects duplicate imports without starting a write',()=>{
    const db=emptyDatabase();
    expect(()=>importMaterialsTransaction(db,[db.library[0]],()=>{throw Error('unexpected write')})).toThrow(/duplicate ID/);
  });
});
