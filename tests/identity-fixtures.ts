import { C, newFormulation, newLine, type ActualRecord, type Formulation } from '../src/engine';
import { recipeSnapshot } from '../src/engine/series';
import { emptyDatabase, type Database } from '../src/storage/db';

/** Synthetic workspace: one recipe with a draft and a finalized lab record and one saved version. */
export function validDatabase(): Database {
  const db = emptyDatabase();
  const f = newFormulation('Synthetic', 'none');
  f.id = 'recipe';
  f.revision = 2;
  f.lines = [{ ...newLine(structuredClone(db.library[0])), id: 'line-1', libraryId: db.library[0].id }];
  f.constraints = [{ ...C.fixedMass('line-1', 10), id: 'constraint' }];
  f.reactions[0].id = 'reaction';
  const record = (id: string, p: Partial<ActualRecord>): ActualRecord => ({ id, sampleId: id, date: '2026-01-01', createdAt: '2026-01-01', entries: [{ lineId: 'line-1', mass: 10 }], recipe: recipeSnapshot(f), ...p });
  f.actuals = [record('draft', { status: 'draft' }), record('final', { status: 'final', finalizedAt: '2026-01-02', entries: [{ lineId: 'line-1', mass: 9 }] })];
  const { history: _h, ...snapshot } = structuredClone(f);
  void _h;
  f.history = [{ revision: 1, savedAt: '2026-01-01', snapshot }];
  return { ...db, customGroups: [{ id: 'cg', name: 'Group', symbol: 'G' }], formulations: [f] };
}

const twice = <T,>(rows: T[], change: Partial<T> = {}) => rows.push({ ...structuredClone(rows[0]), ...change });

/** repair: every record can be kept with a new ID. set-aside: keeping it would mean choosing between conflicting data. */
export const SCOPES: { name: string; outcome: 'repair' | 'set-aside'; damage: (db: Database, f: Formulation) => void }[] = [
  { name: 'material library', outcome: 'repair', damage: (db) => twice(db.library, { name: 'Other material' }) },
  { name: 'formulations', outcome: 'repair', damage: (db) => twice(db.formulations, { name: 'Other recipe' }) },
  { name: 'custom groups', outcome: 'repair', damage: (db) => twice(db.customGroups, { name: 'Other group' }) },
  { name: 'constraints', outcome: 'repair', damage: (_, f) => twice(f.constraints) },
  { name: 'lab records', outcome: 'repair', damage: (_, f) => twice(f.actuals, { status: 'final', sampleId: 'Other sample' }) },
  { name: 'lab records inside a saved version', outcome: 'repair', damage: (_, f) => twice(f.history[0].snapshot.actuals) },
  { name: 'empty lab record ID', outcome: 'repair', damage: (_, f) => void (f.actuals[1].id = ' ') },
  { name: 'recipe lines', outcome: 'set-aside', damage: (_, f) => twice(f.lines) },
  { name: 'reactions', outcome: 'set-aside', damage: (_, f) => twice(f.reactions) },
  { name: 'weighed entries', outcome: 'set-aside', damage: (_, f) => twice(f.actuals[1].entries, { mass: 3 }) },
  { name: 'saved version numbers', outcome: 'set-aside', damage: (_, f) => twice(f.history, { note: 'other' }) },
  { name: 'lines in a record snapshot', outcome: 'set-aside', damage: (_, f) => twice(f.actuals[1].recipe!.snapshot.lines) },
  { name: 'lines in a saved version', outcome: 'set-aside', damage: (_, f) => twice(f.history[0].snapshot.lines) },
  { name: 'entries of a record in a saved version', outcome: 'set-aside', damage: (_, f) => twice(f.history[0].snapshot.actuals[1].entries, { mass: 3 }) },
];

export function damaged(name: string): Database {
  const db = validDatabase();
  SCOPES.find((s) => s.name === name)!.damage(db, db.formulations[0]);
  return db;
}

/** Pretty-printed with a trailing newline, so any rewrite of the source shows up as a byte difference. */
export const rawOf = (db: Database) => JSON.stringify(db, null, 2) + '\n';
