import { z } from 'zod';
import type { Chemical, CustomGroupDef, Formulation, GroupEntry } from '../engine/types';
import { builtinLibrary } from '../engine/library';
import { nowIso, uid } from '../engine';
import { industrial } from '../engine/groups';
import { migrateSeriesFields } from '../engine/series';

/**
 * Local-first persistence. The whole database is one JSON document in localStorage under a
 * versioned key. Writes are synchronous after every change; a backup file can be exported and
 * restored. Schema version upgrades are applied by `migrate`.
 */
export const SCHEMA_VERSION = 1;
export const STORAGE_KEY = 'polylab.db.v1';

export interface Settings {
  massDecimals: number;
  sigFigs: number;
  massUnit: 'auto' | 'mg' | 'g' | 'kg';
  showAdvanced: boolean;
  lastBackupAt?: string;
  /** Visible optional columns of the formulation table (column id → shown). */
  columns?: Record<string, boolean>;
  /** Library ids marked as favourites. */
  favorites?: string[];
  /** Backup reminder dismissed until this time (ISO). */
  backupReminderSnoozedUntil?: string;
  /** Weighing mode: tolerance for "on target" (% of the target amount). */
  weighTolerancePct?: number;
  /** Workspace list: how formulations are grouped. */
  savedGroupBy?: 'project' | 'reaction' | 'series' | 'none';
  /** Workspace list sort order. */
  savedSort?: 'updated' | 'name' | 'sample';
  /** Table row density. */
  density?: 'compact' | 'comfortable';
  /** Most recently opened formulation ids, newest first. */
  recentIds?: string[];
  /** Optional name for the greeting on the Workspace page (stays on this device). */
  displayName?: string;
  /** Workspace project sidebar collapsed. */
  sidebarCollapsed?: boolean;
}

export interface Database {
  schemaVersion: number;
  app: 'PolyLab AI';
  library: Chemical[];
  formulations: Formulation[];
  customGroups: CustomGroupDef[];
  settings: Settings;
  savedAt?: string;
}

export const DEFAULT_SETTINGS: Settings = { massDecimals: 4, sigFigs: 4, massUnit: 'g', showAdvanced: false };

export function emptyDatabase(): Database {
  return { schemaVersion: SCHEMA_VERSION, app: 'PolyLab AI', library: builtinLibrary(), formulations: [], customGroups: [], settings: { ...DEFAULT_SETTINGS } };
}

// --- Validation (structural; tolerant of additional fields) ------------------------------
const num = z.number().finite();
const groupEntry = z.object({ group: z.string(), count: num.optional(), ew: num.optional() }).passthrough();
const chemicalSchema = z
  .object({ id: z.string(), name: z.string(), kind: z.string(), category: z.string(), groups: z.array(groupEntry), revision: num })
  .passthrough();
const lineSchema = z.object({ id: z.string(), chemical: chemicalSchema, role: z.string(), processingFate: z.enum(['removed','retained_liquid']).optional() }).passthrough();
const constraintSchema = z.object({ id: z.string(), type: z.enum(['value', 'ratio']), value: num }).passthrough();
const formulationSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    reactions: z.array(z.object({ id: z.string(), name: z.string(), config: z.object({ modelId: z.string() }).passthrough(), stage: num }).passthrough()),
    lines: z.array(lineSchema),
    constraints: z.array(constraintSchema),
    actuals: z.array(z.any()),
    history: z.array(z.any()),
    revision: num,
  })
  .passthrough();
export const databaseSchema = z
  .object({
    schemaVersion: num,
    library: z.array(chemicalSchema),
    formulations: z.array(formulationSchema),
    customGroups: z.array(z.object({ id: z.string(), name: z.string(), symbol: z.string() }).passthrough()).default([]),
    settings: z.any().optional(),
  })
  .passthrough();
export const formulationFileSchema = z.object({ kind: z.literal('polylab-formulation'), formulation: formulationSchema }).passthrough();

/** IDs identify mutable records; chemical snapshots may legitimately reuse a library ID.
 * Reject ambiguous records before migration, never silently merge or deduplicate them. */
export function databaseIdentityErrors(d:Database):string[]{
  const errors:string[]=[];
  const unique=(scope:string,rows:{id:string}[])=>{
    const seen=new Set<string>();
    for(const row of rows){
      if(!row.id.trim()||seen.has(row.id)) {errors.push(scope+': empty or duplicate ID "'+row.id+'".');break;}
      seen.add(row.id);
    }
  };
  unique('Material library',d.library);
  unique('Formulations',d.formulations);
  unique('Custom groups',d.customGroups);
  for(const f of d.formulations){
    unique('Recipe '+f.name+' lines',f.lines);
    unique('Recipe '+f.name+' constraints',f.constraints);
    unique('Recipe '+f.name+' reactions',f.reactions);
    if(errors.length>=5)break;
  }
  return errors;
}

export function validateDatabase(data: unknown): { ok: true; db: Database } | { ok: false; error: string } {
  const r = databaseSchema.safeParse(data);
  if (!r.success) return { ok: false, error: r.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  const d = r.data as unknown as Database;
  if (d.schemaVersion > SCHEMA_VERSION) return { ok: false, error: `Backup was made with a newer PolyLab AI (schema ${d.schemaVersion}).` };
  const duplicates=databaseIdentityErrors(d);
  if(duplicates.length) return {ok:false,error:duplicates.join('; ')};
  return { ok: true, db: migrate({ ...d, app: 'PolyLab AI', settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) } }) };
}

export function migrate(db: Database): Database {
  // schema 1 is current; future upgrades go here.
  // Ensure built-in records that are missing (new in this version) are added without touching user edits.
  const ids = new Set(db.library.map((c) => c.id));
  const missing = builtinLibrary().filter((c) => !ids.has(c.id));
  // 1.3: series members get explicit variable/value and a shared seriesId (grouping no longer uses the label).
  return { ...db, schemaVersion: SCHEMA_VERSION, library: [...db.library, ...missing], formulations: migrateSeriesFields(db.formulations) };
}

// --- Legacy prototype import (keys 'materials', 'calculations') -------------------------
const LEGACY_GROUP: Record<string, string> = {
  amine_primary: 'amine_primary',
  amine_secondary: 'amine_secondary',
  hydroxyl: 'hydroxyl',
  epoxy: 'epoxide',
  carboxyl: 'carboxylic_acid',
  isocyanate: 'isocyanate',
  anhydride: 'anhydride',
  acrylate: 'acrylate',
  thiol: 'thiol',
  phenolic: 'phenol',
  maleimide: 'maleimide',
  cyanate: 'cyanate',
  silane: 'silane_h',
};

interface LegacyMaterial {
  id: string;
  name: string;
  batch?: string;
  supplier?: string;
  mw?: number;
  density?: number;
  purity_percent?: number;
  cost_per_kg?: number;
  groups?: { type: string; count: number }[];
  industrial_standards?: { eew?: number; ahew?: number; amine_value?: number; acid_value?: number; oh_value?: number; isocyanate_percent?: number };
  notes?: string;
  category?: string;
}

export function convertLegacyMaterial(m: LegacyMaterial): Chemical {
  const std = m.industrial_standards ?? {};
  const groups: GroupEntry[] = (m.groups ?? [])
    .filter((g) => LEGACY_GROUP[g.type])
    .map((g) => ({ group: LEGACY_GROUP[g.type], count: g.count, countKind: 'nominal' as const }));
  const setEw = (group: string, ew: number | undefined, src: string) => {
    if (!ew || !(ew > 0)) return;
    const e = groups.find((g) => g.group === group);
    if (e) Object.assign(e, { ew, ewBasis: 'as_supplied', ewSource: src });
  };
  setEw('epoxide', std.eew, 'EEW (imported from prototype)');
  if (std.oh_value) setEw('hydroxyl', industrial.ewFromKohValue(std.oh_value), `OH value ${std.oh_value} mg KOH/g`);
  if (std.acid_value) setEw('carboxylic_acid', industrial.ewFromKohValue(std.acid_value), `Acid value ${std.acid_value} mg KOH/g`);
  if (std.isocyanate_percent) setEw('isocyanate', industrial.ewFromNcoPercent(std.isocyanate_percent), `NCO ${std.isocyanate_percent} %`);
  const cat = m.category === 'catalyst' ? 'catalyst' : m.category === 'additive' ? 'additive' : 'monomer';
  const t = nowIso();
  return {
    id: uid('chem'),
    name: m.name,
    kind: 'small_molecule',
    category: cat,
    mw: m.mw && m.mw > 0 ? m.mw : undefined,
    density: m.density && m.density > 0 ? m.density : undefined,
    purity: m.purity_percent,
    groups,
    ahew: std.ahew,
    supplier: m.supplier,
    lot: m.batch,
    costPerKg: m.cost_per_kg,
    notes: m.notes,
    propertySource: 'Imported from the earlier PolyLab prototype — please verify values.',
    createdAt: t,
    updatedAt: t,
    revision: 1,
  };
}

// --- Store ---------------------------------------------------------------------------
export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

/** A failed load is not an empty database. Preserve the original storage key and block editing. */
export class LocalDatabaseRecoveryError extends Error {
  constructor(public readonly reason: 'future-schema' | 'corrupt', public readonly raw: string, message: string) {
    super(message);
    this.name = 'LocalDatabaseRecoveryError';
  }
}

export function loadDatabase(kv: KV): { db: Database; notices: string[] } {
  const notices: string[] = [];
  const raw = kv.getItem(STORAGE_KEY);
  if (raw !== null) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new LocalDatabaseRecoveryError('corrupt', raw, 'Stored data is not valid JSON.');
    }
    const version = (parsed as { schemaVersion?: unknown } | null)?.schemaVersion;
    if (typeof version === 'number' && version > SCHEMA_VERSION) {
      throw new LocalDatabaseRecoveryError('future-schema', raw,
        `Stored data was made with a newer PolyLab AI (schema ${version}). Open it with a compatible version.`);
    }
    try {
      const v = validateDatabase(parsed);
      if (v.ok) return { db: v.db, notices };
      throw new Error(v.error);
    } catch (e) {
      throw new LocalDatabaseRecoveryError('corrupt', raw, `Stored data could not be read (${String(e)}).`);
    }
  }
  const db = emptyDatabase();
  const legacy = kv.getItem('materials');
  if (legacy) {
    try {
      const mats = JSON.parse(legacy) as LegacyMaterial[];
      if (Array.isArray(mats) && mats.length) {
        db.library.push(...mats.map(convertLegacyMaterial));
        notices.push(`Imported ${mats.length} materials from the earlier PolyLab prototype into the chemical library. Please verify their properties.`);
      }
    } catch {
      /* ignore unreadable legacy data */
    }
  }
  return { db, notices };
}

export function saveDatabase(kv: KV, db: Database): { ok: boolean; error?: string } {
  try {
    const errors=databaseIdentityErrors(db);
    if(errors.length) return {ok:false,error:errors.join('; ')};
    kv.setItem(STORAGE_KEY, JSON.stringify({ ...db, savedAt: nowIso() }));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Stage an insert-only material import and publish it only after persistence succeeds.
 * The caller supplies the active storage transaction. No mutation on quota or lock errors. */
export function importMaterialsTransaction(db:Database,materials:Chemical[],persist:(next:Database)=>{ok:boolean;error?:string}):Database{
  if(!materials.length)return db;
  const next={...db,library:[...materials,...db.library]};
  const errors=databaseIdentityErrors(next);
  if(errors.length)throw Error(errors.join('; '));
  const saved=persist(next);
  if(!saved.ok)throw Error('Material import could not be saved: '+saved.error+'; no materials imported.');
  return next;
}

/** Save a formulation, creating a revision snapshot of the previous stored version. */
export function upsertFormulation(db: Database, f: Formulation, note?: string): Database {
  const idx = db.formulations.findIndex((x) => x.id === f.id);
  const t = nowIso();
  if (idx < 0) {
    const saved = { ...f, revision: Math.max(1, f.revision), createdAt: f.createdAt ?? t, updatedAt: t };
    return { ...db, formulations: [saved, ...db.formulations] };
  }
  const prev = db.formulations[idx];
  const { history: _h, ...snapshot } = prev;
  void _h;
  const history = [{ revision: prev.revision, savedAt: prev.updatedAt, note, snapshot }, ...(prev.history ?? [])].slice(0, 50);
  const saved: Formulation = { ...f, history, revision: prev.revision + 1, updatedAt: t };
  const formulations = [...db.formulations];
  formulations[idx] = saved;
  return { ...db, formulations };
}

export function duplicateFormulation(f: Formulation, name?: string): Formulation {
  const t = nowIso();
  const g = structuredClone(f);
  return { ...g, id: uid('f'), name: name ?? `${f.name} (copy)`, parentId: f.id, history: [], revision: 0, actuals: [], createdAt: t, updatedAt: t };
}

export function restoreRevision(f: Formulation, revision: number): Formulation | undefined {
  const r = f.history.find((h) => h.revision === revision);
  if (!r) return undefined;
  return { ...structuredClone(r.snapshot), history: f.history, id: f.id };
}

/** Library records changed since a formulation line's snapshot was taken. */
export function staleLines(db: Database, f: Formulation): { lineId: string; libraryRevision: number; lineRevision: number }[] {
  const out: { lineId: string; libraryRevision: number; lineRevision: number }[] = [];
  for (const l of f.lines) {
    const lib = db.library.find((c) => c.id === l.libraryId);
    if (lib && lib.revision !== l.chemical.revision) out.push({ lineId: l.id, libraryRevision: lib.revision, lineRevision: l.chemical.revision });
  }
  return out;
}

/* ---------------- Data-safety helpers ---------------- */

/** Where the database is kept before a restore or reset, so the step can be undone. */
export const BEFORE_RESTORE_KEY = `${STORAGE_KEY}.before-restore`;
/** Indicative local-storage budget (characters), not a guaranteed browser quota. */
export const STORAGE_BUDGET_CHARS = 5_000_000;

/** Approximate storage used by the database, in characters, and as a fraction of the budget. */
export function storageUsage(kv: KV): { chars: number; fraction: number } {
  try {
    const chars = (kv.getItem(STORAGE_KEY)?.length ?? 0) + (kv.getItem(BEFORE_RESTORE_KEY)?.length ?? 0);
    return { chars, fraction: chars / STORAGE_BUDGET_CHARS };
  } catch { return {chars:0,fraction:0}; } // access failure is surfaced by saveDatabase, not a render crash
}

/** Keep a copy of the current database so a restore/reset can be undone. Returns false when it did not fit. */
export function keepBeforeRestore(kv: KV, db: Database): boolean {
  try {
    kv.setItem(BEFORE_RESTORE_KEY, JSON.stringify({ ...db, keptAt: nowIso() }));
    return true;
  } catch {
    return false;
  }
}

/** The database kept before the last restore/reset, if any. */
export function readBeforeRestore(kv: KV): { db: Database; keptAt?: string } | undefined {
  const raw = kv.getItem(BEFORE_RESTORE_KEY);
  if (!raw) return undefined;
  try {
    const data = JSON.parse(raw);
    const v = validateDatabase(data);
    return v.ok ? { db: migrate(v.db), keptAt: typeof data.keptAt === 'string' ? data.keptAt : undefined } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Should the app remind the user to export a backup?
 * Yes when formulations changed since the last backup (or none was ever made) and either
 * 7 days have passed since the backup/first change, or 10 or more formulations changed.
 */
export function backupReminder(db: Database, now = new Date()): { due: boolean; changed: number } {
  const s = db.settings;
  if (s.backupReminderSnoozedUntil && s.backupReminderSnoozedUntil > now.toISOString()) return { due: false, changed: 0 };
  const since = s.lastBackupAt ?? '';
  const changed = db.formulations.filter((f) => f.updatedAt > since).length;
  if (changed === 0) return { due: false, changed };
  const week = 7 * 24 * 3600 * 1000;
  const ref = s.lastBackupAt ?? db.formulations.reduce((m, f) => (f.createdAt < m ? f.createdAt : m), now.toISOString());
  const old = now.getTime() - new Date(ref).getTime() >= week;
  return { due: old || changed >= 10, changed };
}
