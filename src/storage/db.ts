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
const bottleSchema = z.object({ id: z.string(), label: z.string() }).passthrough();
const sourceSchema = z.object({ kind: z.enum(['calculated', 'published', 'datasheet', 'typical', 'measured', 'entered']), ref: z.string().optional(), url: z.string().optional() }).passthrough();
const chemicalSchema = z
  .object({
    id: z.string(), name: z.string(), kind: z.string(), category: z.string(), groups: z.array(groupEntry), revision: num,
    bottles: z.array(bottleSchema).optional(),
    sources: z.record(z.string(), sourceSchema).optional(),
  })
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

type Row = Record<string, unknown>;
type RecipeScope = 'lines' | 'constraints' | 'reactions' | 'actuals' | 'entries' | 'history';
/** Records and versions are only loosely validated (`any`): look at the objects in them and skip anything else. */
const rowsOf = (x: unknown): Row[] => (Array.isArray(x) ? x.filter((r) => r !== null && typeof r === 'object') : []);

/** Visit every list with its own identity in a recipe: the live recipe, its saved versions, its lab records and their recipe snapshots. */
function visitRecipe(recipe: unknown, label: string, visit: (scope: RecipeScope, rows: Row[], label: string) => void): void {
  if (recipe === null || typeof recipe !== 'object') return;
  const f = recipe as Row;
  visit('lines', rowsOf(f.lines), `${label} lines`);
  visit('constraints', rowsOf(f.constraints), `${label} constraints`);
  visit('reactions', rowsOf(f.reactions), `${label} reactions`);
  const actuals = rowsOf(f.actuals);
  visit('actuals', actuals, `${label} lab records`);
  for (const r of actuals) {
    const record = `${label}, lab record ${String(r.sampleId ?? r.id)}`;
    visit('entries', rowsOf(r.entries), `${record} weighed amounts`);
    visitRecipe((r.recipe as Row | null | undefined)?.snapshot, `${record}, weighed recipe`, visit);
  }
  const history = rowsOf(f.history);
  visit('history', history, `${label} saved versions`);
  for (const h of history) visitRecipe(h.snapshot, `${label}, version ${String(h.revision)}`, visit);
}

/** Entries are identified by their line and saved versions by their number; everything else by `id`. */
function identityError(scope: RecipeScope | 'id', rows: Row[], label: string): string | undefined {
  const key = scope === 'entries' ? 'lineId' : scope === 'history' ? 'revision' : 'id';
  const seen = new Set<unknown>();
  for (const row of rows) {
    const id = row[key];
    if (key !== 'id' && id === undefined) continue;
    if (seen.has(id) || (key === 'id' && (typeof id !== 'string' || !id.trim()))) return `${label}: empty or duplicate ID "${String(id)}".`;
    seen.add(id);
  }
  return undefined;
}

/** IDs identify mutable records within their parent; snapshots and other recipes may legitimately reuse them.
 * Reject ambiguous records before migration, never silently merge or deduplicate them. */
export function databaseIdentityErrors(d: Database): string[] {
  const errors: string[] = [];
  const check = (scope: RecipeScope | 'id', rows: Row[], label: string) => {
    const e = identityError(scope, rows, label);
    if (e) errors.push(e);
  };
  check('id', rowsOf(d.library), 'Material library');
  check('id', rowsOf(d.formulations), 'Formulations');
  check('id', rowsOf(d.customGroups), 'Custom groups');
  for (const f of d.formulations) {
    if (errors.length >= 5) break;
    visitRecipe(f, `Recipe ${f.name}`, check);
  }
  return errors.slice(0, 5);
}

/** Weighed amounts of a lab record: absent, or a number. */
const READINGS = { mass: 'mass', volume: 'volume', stockValue: 'stock concentration' };
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/**
 * Numbers the schema leaves loose: targets, weighed amounts and tolerances in the live recipe, its saved versions, its lab
 * records and their recipe snapshots. JSON has no Infinity, so a mass that was too large once came back as null.
 * `found` gets each row that holds something else than a number, and the key.
 */
function visitMissingNumbers(recipe: unknown, label: string, found: (row: Row, key: 'value' | 'tolerancePct' | keyof typeof READINGS, what: string) => void): void {
  const names = new Map<unknown, string>();
  visitRecipe(recipe, label, (scope, rows, at) => {
    if (scope === 'lines') for (const l of rows) names.set(l.id, String((l.chemical as Row | undefined)?.name ?? l.id));
    if (scope === 'constraints')
      for (const c of rows)
        if (!finite(c.value)) {
          const basis = (c.target as Row | undefined)?.basis;
          found(c, 'value', `${at.replace(/ constraints$/, '')}: ${c.ownerLineId ? `the amount or target of ${names.get(c.ownerLineId) ?? String(c.ownerLineId)}` : basis ? `the batch size (${String(basis)})` : 'a ratio or other target'}`);
        }
    if (scope === 'actuals') for (const r of rows) if (r.tolerancePct !== undefined && !finite(r.tolerancePct)) found(r, 'tolerancePct', `${at.replace(/ lab records$/, '')}, lab record ${String(r.sampleId ?? r.id)}: the tolerance`);
    if (scope === 'entries')
      for (const e of rows)
        for (const k of Object.keys(READINGS) as (keyof typeof READINGS)[])
          if (e[k] !== undefined && !finite(e[k])) found(e, k, `${at.replace(/ weighed amounts$/, '')}: the ${READINGS[k]} of ${names.get(e.lineId) ?? String(e.lineId)}`);
  });
}
function missingNumbers(f: unknown, label: string): string[] {
  const out: string[] = [];
  visitMissingNumbers(f, label, (_row, _key, what) => out.push(`${what} is not a number.`));
  return out;
}
/** Anything infinite or NaN, anywhere: JSON would store it as null. Checked parts are remembered, as they are never mutated. */
const allFinite = new WeakSet<object>();
function hasNonFinite(x: unknown): boolean {
  if (typeof x === 'number') return !Number.isFinite(x);
  if (x === null || typeof x !== 'object' || allFinite.has(x)) return false;
  if (Object.values(x).some(hasNonFinite)) return true;
  allFinite.add(x);
  return false;
}

/** Objects already found readable. They are never mutated, so an unchanged recipe is checked once, not on every save. */
const readable = new WeakSet<object>();
function unreadable(schema: z.ZodType, row: object, label: string): string | undefined {
  if (readable.has(row)) return undefined;
  const r = schema.safeParse(row);
  if (r.success) {
    const loose = schema === formulationSchema ? missingNumbers(row, label)[0] : undefined;
    if (loose) return loose;
    if (hasNonFinite(row)) return `${label}: a number is too large or missing.`;
    readable.add(row);
    return undefined;
  }
  return `${label}: ${r.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`;
}
/**
 * Why a recipe could not be opened again if it were stored (a target without a number, an infinite amount, …).
 * The rules are those of `validateDatabase`: whatever loading refuses must never be written.
 */
export const formulationValueError = (f: Formulation): string | undefined => unreadable(formulationSchema, f, `Recipe ${f.name}`);
export function databaseValueErrors(d: Database): string[] {
  const errors = [...d.formulations.map(formulationValueError), ...d.library.map((c) => unreadable(chemicalSchema, c, `Material ${c.name}`))];
  return errors.filter((e): e is string => !!e).slice(0, 5);
}

export function validateDatabase(data: unknown): { ok: true; db: Database } | { ok: false; error: string } {
  const r = databaseSchema.safeParse(data);
  if (!r.success) return { ok: false, error: r.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  const d = r.data as unknown as Database;
  if (d.schemaVersion > SCHEMA_VERSION) return { ok: false, error: `Backup was made with a newer PolyLab AI (schema ${d.schemaVersion}).` };
  const duplicates=databaseIdentityErrors(d);
  if(duplicates.length) return {ok:false,error:duplicates.join('; ')};
  const missing = d.formulations.flatMap((f) => missingNumbers(f, `Recipe ${f.name}`));
  if (missing.length) return { ok: false, error: missing.slice(0, 3).join('; ') };
  return { ok: true, db: migrate({ ...d, app: 'PolyLab AI', settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) } }) };
}

export function migrate(db: Database): Database {
  // schema 1 is current; future upgrades go here.
  // Ensure built-in records that are missing (new in this version) are added without touching user edits.
  const ids = new Set(db.library.map((c) => c.id));
  const shipped = builtinLibrary();
  const missing = shipped.filter((c) => !ids.has(c.id));
  // 2.3: a built-in record that was never edited and still has the shipped values gets their sources. No value changes.
  const byId = new Map(shipped.map((c) => [c.id, c]));
  const library = db.library.map((c) => {
    const s = c.builtin && c.revision === 1 && !c.sources ? byId.get(c.id) : undefined;
    return s && s.density === c.density && s.mw === c.mw && s.mn === c.mn && s.ahew === c.ahew ? { ...c, sources: s.sources } : c;
  });
  // 1.3: series members get explicit variable/value and a shared seriesId (grouping no longer uses the label).
  return { ...db, schemaVersion: SCHEMA_VERSION, library: [...library, ...missing], formulations: migrateSeriesFields(db.formulations) };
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
    if(!errors.length) errors.push(...databaseValueErrors(db)); // the stored data stay as they are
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

/** Import one formulation file: check it, persist it, and only then publish it. Throws without any change. */
export function importFormulationTransaction(db: Database, f: Formulation, persist: (next: Database) => { ok: boolean; error?: string }): Database {
  if (db.formulations.some((x) => x.id === f.id)) throw Error(`a formulation with ID "${f.id}" already exists; nothing was replaced.`);
  const next = upsertFormulation(db, f);
  const errors = databaseIdentityErrors(next);
  if (errors.length) throw Error(errors.join('; '));
  const saved = persist(next);
  if (!saved.ok) throw Error(`the formulation could not be saved: ${saved.error}; nothing was imported.`);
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
  // Lab records are measurements, not part of the recipe version: keep those made since.
  return { ...structuredClone(r.snapshot), actuals: f.actuals, history: f.history, id: f.id };
}

/** Undo/redo of a recipe edit: an earlier recipe with the current lab records and saved versions. */
export function withCurrentRecords(earlier: Formulation, current: Formulation): Formulation {
  return { ...earlier, actuals: current.actuals, history: current.history, revision: current.revision };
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
    const chars = (kv.getItem(STORAGE_KEY)?.length ?? 0) + (kv.getItem(BEFORE_RESTORE_KEY)?.length ?? 0) + recoveryOriginals(kv).reduce((n, o) => n + o.raw.length, 0);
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

/* ---------------- Recovery of refused data ---------------- */

export interface IdentityRecovery {
  db: Database;
  /** Records kept under a new ID. */
  changes: string[];
  /** Recipes left out of the copy, because including them would mean choosing between conflicting data. */
  setAside: string[];
  /** Targets, weighed amounts and tolerances left out of the copy, because no number is stored for them. */
  withoutValue?: string[];
}

/** Keep the ID of one holder and give the others a new one; `renamed` receives each changed row and its old ID. */
function reissueIds(rows: Row[], keep: 'first' | 'last', renamed: (row: Row, old: string) => void): void {
  const taken = new Set(rows.map((r) => r.id));
  const seen = new Set<string>();
  for (const row of keep === 'last' ? [...rows].reverse() : rows) {
    const old = typeof row.id === 'string' ? row.id : '';
    if (old.trim() && !seen.has(old)) {
      seen.add(old);
      continue;
    }
    let n = 2;
    while (taken.has(`${old.trim() || 'record'}-recovered-${n}`)) n++;
    row.id = `${old.trim() || 'record'}-recovered-${n}`;
    taken.add(row.id);
    renamed(row, old);
  }
}

/**
 * Prepare (not apply) a usable copy of data refused only because of ambiguous IDs; undefined in every other case.
 * No record is merged, deleted or reinterpreted. Where nothing else depends on which holder an ID means, all are
 * kept and the extra ones get a new ID. Where something does (targets → lines, amounts → lines, version numbers),
 * the whole recipe is set aside and stays only in the preserved original.
 */
export function planIdentityRecovery(raw: string): IdentityRecovery | undefined {
  try {
    const parsed = databaseSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return undefined;
    const d = structuredClone(parsed.data) as unknown as Database;
    if (d.schemaVersion > SCHEMA_VERSION || !databaseIdentityErrors(d).length) return undefined;
    const changes: string[] = [];
    const setAside: string[] = [];
    const asRows = (x: unknown) => x as Row[];

    d.formulations = d.formulations.filter((f) => {
      const conflicts: string[] = [];
      visitRecipe(f, `Recipe ${f.name}`, (scope, rows, label) => {
        const e = identityError(scope, rows, label);
        if (!e) return;
        if (scope === 'constraints' || scope === 'actuals')
          reissueIds(rows, 'first', (row, old) => changes.push(`${label}: ${String(row.sampleId ?? 'one entry')} kept with a new ID (was "${old}").`));
        else conflicts.push(e);
      });
      if (conflicts.length) setAside.push(conflicts[0]);
      return !conflicts.length;
    });

    // A line's link to an ambiguous library ID is kept only if its own snapshot tells which material is meant.
    const holders = new Map<string, Chemical[]>();
    for (const c of d.library) holders.set(c.id, [...(holders.get(c.id) ?? []), c]);
    reissueIds(asRows(d.library), 'first', (row, old) => changes.push(`Material library: ${String(row.name)} kept with a new ID (was "${old}").`));
    let unlinked = 0;
    const relink = (rows: Row[]) => {
      for (const line of rows) {
        const candidates = holders.get(line.libraryId as string);
        if (!candidates || candidates.length < 2) continue;
        const named = candidates.filter((c) => c.name === (line.chemical as Chemical | undefined)?.name);
        if (named.length === 1) line.libraryId = named[0].id;
        else {
          delete line.libraryId;
          unlinked++;
        }
      }
    };
    for (const f of d.formulations) visitRecipe(f, '', (scope, rows) => scope === 'lines' && relink(rows));
    if (unlinked) changes.push(`${unlinked} recipe lines (saved versions and lab records included) keep their own material data but lose the link to the library, because it was ambiguous.`);

    reissueIds(asRows(d.formulations), 'first', (row, old) => {
      const derived = d.formulations.filter((f) => f.parentId === old).length;
      changes.push(`Formulations: ${String(row.name)} kept with a new ID (was "${old}").${derived ? ` ${derived} derived formulations stay with the first one.` : ''}`);
    });
    // The group registry resolves an ID to its last definition: that one keeps the ID.
    reissueIds(asRows(d.customGroups), 'last', (row, old) => changes.push(`Custom groups: ${String(row.name)} kept with a new ID (was "${old}").`));

    const v = validateDatabase(d);
    return v.ok ? { db: v.db, changes, setAside } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Prepare (not apply) a usable copy of data refused because a target, a weighed amount or a tolerance has no readable
 * number. Such an entry says nothing about an amount, so it is left out and named; nothing is put in its place, and every
 * recipe, material and lab record is kept. Ambiguous IDs in the same data are handled as in `planIdentityRecovery`.
 */
export function planValueRecovery(raw: string): IdentityRecovery | undefined {
  try {
    const d = JSON.parse(raw) as Database;
    const withoutValue: string[] = [];
    const unset = new Set<Row>();
    const finalized = new Set<Row>(); // finalized records and their entries: they stay finalized without the number
    for (const f of rowsOf(d.formulations)) for (const r of rowsOf(f.actuals)) if (r.status === 'final') [r, ...rowsOf(r.entries)].forEach((x) => finalized.add(x));
    for (const f of rowsOf(d.formulations))
      visitMissingNumbers(f, `Recipe ${String(f.name)}`, (row, key, what) => {
        withoutValue.push(finalized.has(row) ? `${what} (the record stays finalized: use “Reopen for correction” before entering it again)` : what);
        if (key === 'value') unset.add(row);
        else delete row[key];
      });
    if (!withoutValue.length) return undefined;
    const dropUnset = (recipe: unknown): void => {
      if (recipe === null || typeof recipe !== 'object') return;
      const f = recipe as Row;
      if (Array.isArray(f.constraints)) f.constraints = f.constraints.filter((c) => !unset.has(c as Row));
      for (const r of rowsOf(f.actuals)) dropUnset((r.recipe as Row | null | undefined)?.snapshot);
      for (const h of rowsOf(f.history)) dropUnset(h.snapshot);
    };
    for (const f of rowsOf(d.formulations)) dropUnset(f);
    const v = validateDatabase(d);
    if (v.ok) return { db: v.db, changes: [], setAside: [], withoutValue };
    const ids = planIdentityRecovery(JSON.stringify(d));
    return ids && { ...ids, withoutValue };
  } catch {
    return undefined;
  }
}

/** What the person agrees to before a recovered copy is used. */
export function describeRecovery(p: IdentityRecovery): string {
  const list = (xs: string[]) => xs.slice(0, 8).map((x) => `• ${x}`).join('\n') + (xs.length > 8 ? `\n• … and ${xs.length - 8} more` : '');
  return [
    `The copy has ${p.db.formulations.length} formulations and ${p.db.library.length} materials.`,
    p.withoutValue?.length ? `NOT in the copy, because no number is stored for them (${p.withoutValue.length}); enter them again if you need them:\n${list(p.withoutValue)}${p.setAside.length ? '' : '\nAll recipes and weighed records are kept, with everything else in them.'}` : '',
    p.changes.length ? `Kept with a new ID (${p.changes.length}):\n${list(p.changes)}` : '',
    p.setAside.length ? `NOT in the copy, because the program cannot know which entry is right (${p.setAside.length}); they stay in the original data:\n${list(p.setAside)}` : '',
  ].filter(Boolean).join('\n\n');
}

/** Exact source text kept by earlier recoveries, oldest first. */
export function recoveryOriginals(kv: KV): { key: string; raw: string }[] {
  const out: { key: string; raw: string }[] = [];
  for (let n = 1; ; n++) {
    const key = `${STORAGE_KEY}.recovery-original-${n}`;
    const raw = kv.getItem(key);
    if (raw === null) return out;
    out.push({ key, raw });
  }
}

/** Replace refused local data by its recovered copy, after a byte-identical copy of the source is stored under its own key. */
export function recoverLocalDatabase(kv: KV, raw: string, db: Database): { originalKey: string } {
  if (kv.getItem(STORAGE_KEY) !== raw) throw Error('The stored data changed since this page was opened. Reload and try again; nothing was changed.');
  const originalKey = `${STORAGE_KEY}.recovery-original-${recoveryOriginals(kv).length + 1}`;
  const discard = () => kv.removeItem(originalKey); // only our own new copy; the source is still in place
  try {
    kv.setItem(originalKey, raw);
  } catch (e) {
    throw Error(`There is not enough storage to keep the original next to the copy (${String(e)}). Nothing was changed. Export the original data first.`);
  }
  if (kv.getItem(originalKey) !== raw) {
    discard();
    throw Error('The original could not be preserved exactly. Nothing was changed.');
  }
  const saved = saveDatabase(kv, db);
  if (!saved.ok) {
    discard();
    throw Error(`The copy could not be saved (${saved.error}). Nothing was changed.`);
  }
  return { originalKey };
}
