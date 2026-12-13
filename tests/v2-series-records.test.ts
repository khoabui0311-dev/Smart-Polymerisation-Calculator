import { describe, expect, it } from 'vitest';
import { calculate } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
import { TEMPLATES } from '../src/engine/templates';
import {
  defaultSeriesName,
  generateSeries,
  migrateSeriesFields,
  recipeChangedSince,
  recipeSnapshot,
  recordBasis,
  seriesMemberName,
  weighingSummary,
} from '../src/engine/series';
import { emptyDatabase, migrate, validateDatabase } from '../src/storage/db';
import type { Formulation } from '../src/engine/types';

const lib = builtinLibrary();
const epoxy = () => TEMPLATES.find((t) => t.id === 'epoxy_amine')!.build(lib);
const ratioId = (f: Formulation) => f.constraints.find((c) => c.type === 'ratio' && c.num.type === 'side')!.id;

describe('series identity and naming (v2 regression)', () => {
  it('all members share one seriesId and carry variable/value separately', () => {
    const base = epoxy();
    const ms = generateSeries(base, ratioId(base), [0.8, 0.9, 1.0, 1.1, 1.2]).map((m) => m.formulation);
    expect(new Set(ms.map((f) => f.seriesId)).size).toBe(1);
    expect(ms.map((f) => f.seriesValue)).toEqual([0.8, 0.9, 1.0, 1.1, 1.2]);
    expect(new Set(ms.map((f) => f.seriesVariable))).toEqual(new Set(['N–H : Epoxide']));
    expect(ms.map((f) => f.seriesIndex)).toEqual([1, 2, 3, 4, 5]);
  });
  it('member names state the member value, not the reference value', () => {
    const base = epoxy(); // "Epoxy–IPDA, N–H/epoxide 0.90"
    const ms = generateSeries(base, ratioId(base), [0.8, 1.2]).map((m) => m.formulation);
    expect(ms[0].name).toBe('Epoxy–IPDA, N–H/epoxide 0.80 — S01');
    expect(ms[1].name).toBe('Epoxy–IPDA, N–H/epoxide 1.20 — S02');
    expect(ms[0].seriesName).toBe('Epoxy–IPDA, N–H/epoxide 0.80–1.20');
    // and each member really has that ratio
    const r = calculate(ms[1]);
    expect(r.evaluation!.reactions[base.reactions[0].id].ratio).toBeCloseTo(1.2, 9);
  });
  it('names without the value get a neutral suffix; numbers inside other numbers are not touched', () => {
    expect(seriesMemberName('VU network A', 1.05, 1.1, 3)).toBe('VU network A — S03');
    expect(seriesMemberName('Sample 10.5 g', 0.5, 0.7, 1)).toBe('Sample 10.5 g — S01');
    expect(seriesMemberName('Ratio 1,05 (comma)', 1.05, 1.1, 2)).toBe('Ratio 1,10 (comma) — S02');
    expect(defaultSeriesName('Blend', 1, [1, 2], 'TREN share')).toBe('Blend — TREN share series');
  });
  it('regenerating creates a new series and never reuses the ids of an earlier one', () => {
    const base = epoxy();
    const a = generateSeries(base, ratioId(base), [0.9, 1.0]).map((m) => m.formulation);
    const b = generateSeries(base, ratioId(base), [0.9, 1.0]).map((m) => m.formulation);
    expect(a[0].seriesId).not.toBe(b[0].seriesId);
    expect(new Set([...a, ...b].map((f) => f.id)).size).toBe(4);
    expect(base.seriesId).toBeUndefined();
  });
  it('migration groups legacy members (label "X = v") by a shared id and keeps their ids', () => {
    const base = epoxy();
    const legacy = generateSeries(base, ratioId(base), [0.8, 1.2]).map((m) => {
      const f = { ...m.formulation };
      delete f.seriesName;
      delete f.seriesVariable;
      delete f.seriesValue;
      delete f.seriesIndex;
      return f;
    });
    const noId = legacy.map((f) => ({ ...f, seriesId: undefined }));
    const mig = migrateSeriesFields(noId);
    expect(mig.map((f) => f.id)).toEqual(noId.map((f) => f.id));
    expect(new Set(mig.map((f) => f.seriesId)).size).toBe(1);
    expect(mig.map((f) => f.seriesValue)).toEqual([0.8, 1.2]);
    expect(mig[0].seriesVariable).toBe('N–H : Epoxide');
    // through the database loader as well
    const db = { ...emptyDatabase(), formulations: [base, ...noId] };
    const v = validateDatabase(JSON.parse(JSON.stringify(db)));
    expect(v.ok).toBe(true);
    if (v.ok) expect(new Set(v.db.formulations.filter((f) => f.seriesValue !== undefined).map((f) => f.seriesId)).size).toBe(1);
    expect(migrate(db).formulations.find((f) => f.id === base.id)).toEqual(base);
  });
});

describe('laboratory records (v2)', () => {
  it('completion and acceptance are separate', () => {
    const s = weighingSummary([10, 2.25, 0.12], [10.02, 3, 0.2], 1);
    expect(s).toMatchObject({ total: 3, weighed: 3, within: 1, complete: true, accepted: false, outOfTolerance: [1, 2] });
    const t = weighingSummary([10, 2], [10.05, undefined], 1);
    expect(t).toMatchObject({ weighed: 1, within: 1, complete: false, accepted: false });
    expect(weighingSummary([1], [1.01], 1).accepted).toBe(true);
  });
  it('a record is evaluated against the recipe it was weighed with, not a later edit', () => {
    const f = epoxy();
    const rec = { id: 'r1', sampleId: 'S', date: '2026-01-01', entries: [], createdAt: '', recipe: recipeSnapshot(f) };
    const edited: Formulation = {
      ...f,
      lines: f.lines.map((l, i) => (i === 1 ? { ...l, chemical: { ...l.chemical, groups: l.chemical.groups.map((g) => ({ ...g, count: (g.count ?? 1) * 2 })) } } : l)),
    };
    expect(recipeChangedSince(edited, rec)).toBe(true);
    expect(recipeChangedSince(f, rec)).toBe(false);
    const basis = recordBasis(edited, rec);
    expect(basis.lines[1].chemical.groups).toEqual(f.lines[1].chemical.groups);
    // same masses as the original recipe
    expect(calculate(basis).solve.masses).toEqual(calculate(f).solve.masses);
    // legacy record without snapshot: current recipe
    expect(recordBasis(edited, { ...rec, recipe: undefined })).toBe(edited);
  });
});
