/** Lot used, removed materials, records without a kept recipe, and dates in a lab record (synthetic data only). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { calculate, localDate } from '../src/engine';
import { recipeSnapshot, recordBasis, removedMaterials, targetsNotFrozen, updateActualRecord } from '../src/engine/series';
import { TEMPLATES } from '../src/engine/templates';
import { builtinLibrary } from '../src/engine/library';
import { recipeHTML } from '../src/io/export';
import { MAX_GRAMS, parseMassColumn, storable } from '../src/ui/readings';
import type { ActualRecord, Formulation } from '../src/engine/types';

const recipe = (): Formulation => TEMPLATES[0].build(builtinLibrary());
const record = (f: Formulation, p: Partial<ActualRecord> = {}): ActualRecord => ({ id: 'act1', sampleId: 'S-01', date: '2026-01-02', createdAt: '2026-01-02T00:00:00.000Z', entries: f.lines.map((l) => ({ lineId: l.id, mass: 1 })), ...p });
const print = (f: Formulation, rec: ActualRecord) => {
  const b = recordBasis(f, rec);
  return recipeHTML(b, calculate(b), { actual: rec, removed: removedMaterials(f, rec) });
};

describe('lot used', () => {
  it('is printed beside the planned lot, and a planned lot is never printed as used', () => {
    const f = recipe();
    f.lines[0].chemical.lot = 'PLAN-1';
    const rec = record(f, { recipe: recipeSnapshot(f) });
    expect(print(f, rec)).toMatch(/Planned lot PLAN-1<\/small><br><small>Lot used: not recorded/);
    rec.entries[0].lot = '<b>USED-2</b>';
    expect(print(f, rec)).toContain('Lot used: &lt;b&gt;USED-2&lt;/b&gt;');
  });
  it('does not change any amount, and a finalized record keeps it', () => {
    const f = recipe();
    const rec = record(f, { recipe: recipeSnapshot(f), status: 'final' });
    expect(calculate(recordBasis(f, { ...rec, entries: rec.entries.map((e) => ({ ...e, lot: 'X' })) })).solve.masses).toEqual(calculate(f).solve.masses);
    expect(updateActualRecord([rec], rec.id, { entries: [] })[0]).toBe(rec);
  });
  it('a recipe printed without a record says nothing about lots used', () => {
    const f = recipe();
    expect(recipeHTML(f, calculate(f))).not.toContain('Lot used');
  });
});

describe('materials no longer in the recipe', () => {
  const withRemoved = (names: string[]) => {
    const f = recipe();
    const [line] = f.lines;
    const rec = record(f, { entries: [...f.lines.map((l) => ({ lineId: l.id, mass: 1 })), { lineId: 'gone', mass: 0.333 }] });
    f.history = names.map((name, i) => ({ revision: i + 1, savedAt: '', snapshot: { ...structuredClone(f), lines: [{ ...line, id: 'gone', chemical: { ...line.chemical, name } }] } }));
    return { f, rec };
  };
  it('are printed with their mass and the name from the saved versions', () => {
    const { f, rec } = withRemoved(['Old amine', 'Old amine']);
    expect(print(f, rec)).toMatch(/no longer in the recipe<\/h2><ul><li>Old amine: 0\.3330 g/);
  });
  it.each([[[]], [['A', 'B']]])('are printed without a guessed name when saved versions say %j', (names) => {
    const { f, rec } = withRemoved(names);
    expect(print(f, rec)).toContain('Material not named in this record: 0.3330 g');
  });
  it('an empty entry is not listed', () => {
    const { f, rec } = withRemoved([]);
    rec.entries[rec.entries.length - 1] = { lineId: 'gone' };
    expect(removedMaterials(f, rec)).toEqual([]);
  });
});

it('only a finalized record without a kept recipe is marked, also in print', () => {
  const f = recipe();
  expect(targetsNotFrozen(record(f))).toBe(false);
  expect(targetsNotFrozen(record(f, { status: 'final', recipe: recipeSnapshot(f) }))).toBe(false);
  expect(print(f, record(f, { status: 'final' }))).toContain('finalized before recipes were kept');
});

it('a reading cannot make a total or deviation infinite, also when pasted', () => {
  expect(storable(MAX_GRAMS)).toBeUndefined();
  expect(storable(MAX_GRAMS * 1.01)).toBe('is too large');
  expect(parseMassColumn('1\n1e308', ['A', 'B'])).toMatchObject({ ok: false, reason: expect.stringMatching(/Line 2 \(B\).*too large/) });
  const f = recipe();
  expect(print(f, record(f, { entries: f.lines.map((l) => ({ lineId: l.id, mass: 1e308 })) }))).not.toContain('Infinity');
});

describe('date of a new record', () => {
  afterEach(() => vi.unstubAllEnvs());
  it.each([['Asia/Ho_Chi_Minh', '2026-12-26'], ['America/Los_Angeles', '2026-12-25'], ['UTC', '2026-12-25']])('in %s is the local calendar date', (tz, date) => {
    vi.stubEnv('TZ', tz);
    expect(localDate(new Date('2026-12-25T18:30:00Z'))).toBe(date);
  });
});
