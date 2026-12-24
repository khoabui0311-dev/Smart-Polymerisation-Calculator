import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadUnsaved, parseMassColumn, parseReading, removedEntries, shownUnsaved, storeUnsaved, withUnsaved } from '../src/ui/readings';
import { chemicalChanges } from '../src/ui/chemicalDiff';
import { assumptions, checkedLineIds, friendlyStatus, inputChecks } from '../src/ui/friendly';
import { statusWord } from '../src/ui/pages/Home';
import { builtinLibrary } from '../src/engine/library';
import { TEMPLATES } from '../src/engine/templates';
import { C, calculate } from '../src/engine';
import type { Chemical } from '../src/engine/types';

describe('bench readings', () => {
  it.each([['10', 10], [' 10.25 ', 10.25], ['2,5', 2.5], ['.5', 0.5], ['1e-3', 0.001], ['0', 0], ['-0', 0], ['+3', 3]])('%s is read as %s', (t, v) => {
    const r = parseReading(t);
    expect(r).toEqual({ ok: true, value: v });
    expect(Object.is((r as { value: number }).value, -0)).toBe(false);
  });
  it('no text means no reading, not 0', () => expect(parseReading('  ')).toEqual({ ok: true, value: undefined }));
  it.each(['-5', '-0.0001', 'abc', '1o.5', '10 g', 'NaN', 'Infinity', '-Infinity', '1e999', '0x10', '1,234.5', '1.2.3', '--1', 'e5'])('%s is refused', (t) => expect(parseReading(t).ok).toBe(false));

  describe('unsaved texts', () => {
    const mem = new Map<string, string>();
    beforeEach(() => {
      mem.clear();
      vi.stubGlobal('sessionStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) });
    });
    it('are kept per record and input, and an emptied record leaves nothing behind', () => {
      let u = withUnsaved({}, 'r1', 'table:a', '-5');
      u = withUnsaved(u, 'r2', 'table:a', 'x');
      storeUnsaved(u);
      expect(loadUnsaved()).toEqual({ r1: { 'table:a': '-5' }, r2: { 'table:a': 'x' } });
      expect(withUnsaved(u, 'r1', 'table:a', undefined)).toEqual({ r2: { 'table:a': 'x' } });
    });
    it('count only while their field exists: not for a removed material, nor for a stock that no longer is one', () => {
      const texts = { 'table:a': '-5', 'mass:b': 'x', 'volume:b': '-1', 'stock:b': '-2', 'table:gone': 'y' };
      const stock = { basis: 'wt_percent' as const, value: 50 };
      expect(shownUnsaved(texts, [{ id: 'a' }, { id: 'b', stock }])).toEqual({ 'table:a': '-5', 'mass:b': 'x', 'volume:b': '-1', 'stock:b': '-2' });
      expect(shownUnsaved(texts, [{ id: 'b' }])).toEqual({ 'mass:b': 'x', 'volume:b': '-1' });
      expect(shownUnsaved({ 'table:gone': 'y' }, [{ id: 'a' }])).toEqual({});
      expect(shownUnsaved(undefined, [{ id: 'a' }])).toEqual({});
    });
    it('entries of removed materials are found, and only those', () =>
      expect(removedEntries([{ lineId: 'a', mass: 1 }, { lineId: 'gone', mass: 0.1 }], [{ id: 'a' }])).toEqual([{ lineId: 'gone', mass: 0.1 }]));
    it.each(['{', '[]', 'null', '3'])('damaged session data %s is ignored', (s) => {
      mem.set('polylab.weigh.unsaved', s);
      expect(loadUnsaved()).toEqual({});
    });
  });

  describe('pasted column', () => {
    const names = ['A', 'B', 'C'];
    it('blank line keeps its material, so later values stay with theirs', () => expect(parseMassColumn('1\n\n3\n', names)).toEqual({ ok: true, values: [1, undefined, 3] }));
    it('takes the first cell of each row and decimal commas', () => expect(parseMassColumn('1,5\tg\r\n2\tg', names)).toEqual({ ok: true, values: [1.5, 2] }));
    it.each(['1\n-2\n3', '1\nabc', '1\n2\n3\n4', '', '\n'])('%j: nothing is taken over', (t) => expect(parseMassColumn(t, names).ok).toBe(false));
    it('names the line and material', () => expect(parseMassColumn('1\n-2', names)).toMatchObject({ reason: expect.stringMatching(/Line 2 \(B\).*below zero/) }));
  });
});

describe('arithmetic solution and readiness are separate', () => {
  const lib = builtinLibrary();
  const epoxy = () => TEMPLATES.find((t) => t.id === 'epoxy_amine')!.build(lib);
  it('unstated purity: calculated, with every affected material listed once', () => {
    const f = epoxy();
    const r = calculate(f);
    expect(friendlyStatus(f, r).title).toBe('Amounts calculated.');
    expect(checkedLineIds(inputChecks(f, r))).toEqual(f.lines.map((l) => l.id));
    expect(statusWord(f)).toMatchObject({ text: 'Calculated', toCheck: 3 });
  });
  it('stated purity clears the check; 100 % typed by the user is a stated value', () => {
    const f = epoxy();
    f.lines.forEach((l) => (l.chemical.purity = 100));
    expect(inputChecks(f, calculate(f))).toEqual([]);
  });
  it('a physical mixture by mass does not depend on purity, a target on active mass does', () => {
    const f = epoxy();
    f.reactions[0].config = { modelId: 'none' };
    f.constraints = f.lines.map((l) => C.fixedMass(l.id, 1));
    expect(inputChecks(f, calculate(f))).toEqual([]);
    f.constraints[0] = C.value(C.line(f.lines[0].id), 'activeMass', 1, { ownerLineId: f.lines[0].id });
    expect(inputChecks(f, calculate(f)).map((c) => c.unstated)).toContain('purity');
  });
  it('chemistry warnings and byproduct notes stay assumptions, not input checks', () => {
    for (const t of TEMPLATES) {
      const f = t.build(lib);
      const r = calculate(f);
      const checks = inputChecks(f, r);
      expect(checks.every((c) => !c.warn && c.lineIds.length > 0)).toBe(true);
      expect(assumptions(f, r)).toEqual(expect.arrayContaining(checks));
    }
  });
});

describe('library changes, old → new', () => {
  const base: Chemical = { id: 'c', name: 'Amine', kind: 'small_molecule', category: 'crosslinker', groups: [{ group: 'amine_primary', count: 2 }], mw: 170.3, createdAt: '', updatedAt: '', revision: 1 };
  it('lists calculation inputs first and says unknown for missing values', () => {
    const c = chemicalChanges(base, { ...base, revision: 2, updatedAt: 'x', supplier: 'S', lot: 'B-7', purity: 95, mw: undefined });
    expect(c.map((x) => [x.label, x.before, x.after, x.calc])).toEqual([
      ['Purity', 'unknown', '95 %', true],
      ['Molar mass', '170.3 g/mol', 'unknown', true],
      ['Lot', 'unknown', 'B-7', false],
      ['Supplier', 'unknown', 'S', false],
    ]);
  });
  it('a new revision with equal values has no changes, whatever the key order', () => {
    expect(chemicalChanges(base, { revision: 5, ...Object.fromEntries(Object.entries(base).reverse()), notes: undefined } as unknown as Chemical)).toEqual([]);
  });
  it('shows group changes, and never hides a property it does not know', () => {
    const c = chemicalChanges(base, { ...base, groups: [{ group: 'amine_primary', count: 2, ew: 86, ewBasis: 'as_supplied' }], futureField: 3 } as Chemical);
    expect(c[0].after).toMatch(/EW 86 g\/eq \(as supplied\)/);
    expect(c[1]).toMatchObject({ label: 'futureField', before: 'unknown', after: '3' });
  });
});
