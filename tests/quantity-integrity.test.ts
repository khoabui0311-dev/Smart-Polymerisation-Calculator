import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import type { ActualRecord, Formulation } from '../src/engine/types';
import { C, newFormulation, newLine, nowIso, toBase } from '../src/engine';
import { recipeSnapshot } from '../src/engine/series';
import { describeRecovery, emptyDatabase, formulationValueError, importFormulationTransaction, loadDatabase, planIdentityRecovery, planValueRecovery, saveDatabase, STORAGE_KEY, validateDatabase, type KV } from '../src/storage/db';
import { storable, toleranceProblem, shownUnsaved } from '../src/ui/readings';
import { buildSpec, changeUnit } from '../src/ui/specs';
import { chem } from './helpers';

const { checked } = createRequire(import.meta.url)('../electron/workspace.cjs') as { checked: (s: string) => string };
const line = (name: string) => newLine(chem(name, {}), 'reactive');
const build = (mass: number | undefined | null = 5, p: Partial<ActualRecord> = {}): Formulation => {
  const f = newFormulation('t', 'none');
  f.lines = [line('Alpha'), line('Beta')];
  f.constraints = [C.fixedMass(f.lines[0].id, 5), C.fixedMass(f.lines[1].id, 2)];
  const entry = { lineId: f.lines[0].id, mass: mass as number, note: 'kept' };
  f.actuals = [{ id: 'r', sampleId: 'S-01', date: '2026-01-01', createdAt: nowIso(), entries: [entry, { lineId: f.lines[1].id, mass: 2 }], recipe: recipeSnapshot(f), ...p }];
  return f;
};
const dbOf = (...formulations: Formulation[]) => ({ ...emptyDatabase(), formulations });
const memory = () => {
  const m = new Map<string, string>();
  const kv: KV = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  return { m, kv };
};
const version = (f: Formulation, change: (s: Formulation) => void): Formulation => {
  const { history: _h, ...snapshot } = structuredClone(f);
  change(snapshot as Formulation);
  return { ...f, history: [{ revision: 1, savedAt: nowIso(), snapshot }] };
};

describe('nothing that is not a finite number is written', () => {
  it('refuses it in readings, tolerances, frozen recipes and saved versions, and keeps what was stored', () => {
    const { m, kv } = memory();
    expect(saveDatabase(kv, dbOf(build())).ok).toBe(true);
    const before = m.get(STORAGE_KEY);
    const frozen = build();
    frozen.actuals[0].recipe!.snapshot.constraints[0].value = Infinity;
    const density = build();
    density.lines[0].chemical = { ...density.lines[0].chemical, density: NaN };
    const cases = [build(Infinity), build(NaN), build(null), build(5, { tolerancePct: Infinity }), frozen, density, version(build(), (s) => (s.actuals[0].entries[0].mass = Infinity)), version(build(), (s) => (s.constraints[0].value = NaN))];
    for (const f of cases) {
      expect(formulationValueError(f)).toMatch(/not a number|too large/);
      expect(saveDatabase(kv, dbOf(f)).ok).toBe(false);
      expect(m.get(STORAGE_KEY)).toBe(before);
    }
  });
  it('accepts 0, absent and very small or large finite readings', () => {
    for (const v of [0, 1e-12, 1e300, undefined]) expect(formulationValueError(build(v))).toBeUndefined();
  });
  it('an imported formulation with a null mass is refused and nothing is added', () => {
    const db = dbOf(build());
    expect(() => importFormulationTransaction(db, { ...build(null), id: 'new' }, (d) => saveDatabase(memory().kv, d))).toThrow(/mass of Alpha is not a number/);
    expect(db.formulations).toHaveLength(1);
  });
});

describe('damage from earlier versions', () => {
  const damaged = () => {
    const f = version(build(null, { tolerancePct: null as never }), (s) => (s.constraints[1].value = null as never));
    f.actuals[0].recipe!.snapshot.constraints[0].value = null as never;
    return f;
  };
  it('is refused by browser and desktop alike, for each place it can be in', () => {
    const at = [build(null), build(5, { tolerancePct: null as never }), version(build(), (s) => (s.constraints[1].value = null as never)), version(build(), (s) => (s.actuals[0].entries[0].mass = null as never))];
    for (const f of at) {
      const raw = JSON.stringify(dbOf(f));
      expect(validateDatabase(JSON.parse(raw)).ok).toBe(false);
      expect(() => checked(raw)).toThrow();
      const { m, kv } = memory();
      m.set(STORAGE_KEY, raw);
      expect(() => loadDatabase(kv)).toThrow(/is not a number/);
      expect(m.get(STORAGE_KEY)).toBe(raw);
    }
    const good = JSON.stringify(dbOf(build()));
    expect(validateDatabase(JSON.parse(good)).ok).toBe(true);
    expect(checked(good)).toBe(good);
  });
  it('the copy leaves out exactly the entries without a number, names each, and invents nothing', () => {
    const bad = damaged();
    const p = planValueRecovery(JSON.stringify(dbOf(bad, { ...build(), id: 'other', name: 'other' })))!;
    expect(p.withoutValue!.map((x) => x.replace(/^Recipe t,? ?/, '')).sort()).toEqual([
      'lab record S-01: the tolerance',
      'lab record S-01: the mass of Alpha',
      'lab record S-01, weighed recipe: the amount or target of Alpha',
      'version 1, lab record S-01: the tolerance',
      'version 1, lab record S-01: the mass of Alpha',
      'version 1: the amount or target of Beta',
    ].sort());
    const g = p.db.formulations[0];
    expect(g.actuals[0].entries).toEqual([{ lineId: bad.lines[0].id, note: 'kept' }, bad.actuals[0].entries[1]]);
    expect('tolerancePct' in g.actuals[0]).toBe(false);
    expect(g.constraints).toEqual(bad.constraints);
    expect(g.actuals[0].recipe!.snapshot.constraints).toEqual([bad.actuals[0].recipe!.snapshot.constraints[1]]);
    expect(p.db.formulations[1].actuals).toEqual(JSON.parse(JSON.stringify(p.db.formulations[1].actuals)));
    expect(describeRecovery(p)).toMatch(/lab record S-01: the mass of Alpha/);
  });
  it('is repaired together with ambiguous IDs, which alone are repaired as before', () => {
    const f = build(null);
    f.actuals.push({ ...structuredClone(build().actuals[0]), id: 'r', sampleId: 'S-02', entries: [] });
    const raw = JSON.stringify(dbOf(f));
    expect(planIdentityRecovery(raw)).toBeUndefined();
    const p = planValueRecovery(raw)!;
    expect([p.withoutValue!.length, p.changes.length, p.db.formulations[0].actuals.length]).toEqual([1, 1, 2]);
  });
});

describe('fields', () => {
  it('a reading is checked after conversion', () => {
    expect(storable(1e308, (v) => toBase(v, 'g'))).toBe('is too large');
    expect(storable(1e9, (v) => toBase(v, 'kg'))).toBeUndefined();
    expect(storable(1e308, (v) => toBase(v, 'kg'))).toBe('is too large');
    expect(storable(undefined, () => NaN)).toBeUndefined();
  });
  it('an empty tolerance is not 0 %, and an unsaved one always counts', () => {
    expect(toleranceProblem(undefined)).toBe('is empty');
    expect(toleranceProblem(0)).toBeUndefined();
    expect(shownUnsaved({ tolerance: 'x', 'table:gone': 'x' }, [])).toEqual({ tolerance: 'x' });
  });
  it('a new unit converts an amount that is set, and leaves a typed number', () => {
    expect([changeUnit(5, 'kg', { value: 5 }), changeUnit(5, 'mg', { value: 5 }), changeUnit(5, 'kg')]).toEqual([0.005, 5000, 5]);
    expect(buildSpec('amount', 'x', { value: 1e308, unit: 'kg' }).error).toMatch(/too large/);
  });
});
