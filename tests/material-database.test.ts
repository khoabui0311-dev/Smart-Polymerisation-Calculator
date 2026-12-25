import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { builtinLibrary } from '../src/engine/library';
import { tryMolarMass } from '../src/engine/formula';
import { groupRegistry, newLine } from '../src/engine';
import { dataState, pastUseBy, reconcileSources, usableBottles, valueSource } from '../src/engine/valueSources';
import { newMaterialLot } from '../src/engine/materialLots';
import { emptyDatabase, migrate, validateDatabase } from '../src/storage/db';
import { toXLSX } from '../src/io/export';
import { readFirstSheet } from '../src/io/xlsxRead';
import type { Chemical } from '../src/engine/types';

const lib = builtinLibrary();
const by = (abbr: string) => lib.find((c) => c.abbreviation === abbr)!;
const casOk = (cas: string) => {
  const d = cas.replace(/-/g, '');
  return [...d.slice(0, -1)].reverse().reduce((s, x, i) => s + Number(x) * (i + 1), 0) % 10 === Number(d.at(-1));
};

describe('built-in materials', () => {
  it('193 records with their own id and abbreviation, valid CAS numbers, formulas and groups', () => {
    expect(lib).toHaveLength(193);
    expect(new Set(lib.map((c) => c.id)).size).toBe(lib.length);
    const abbr = lib.map((c) => c.abbreviation?.toLowerCase()).filter(Boolean);
    expect(abbr.filter((a, i) => abbr.indexOf(a) !== i)).toEqual([]);
    const reg = groupRegistry();
    for (const c of lib) {
      if (c.cas) expect(casOk(c.cas), `${c.name} ${c.cas}`).toBe(true);
      if (c.formula) expect(tryMolarMass(c.formula), c.name).toBeCloseTo(c.mw!, 6);
      for (const g of c.groups) expect(reg.has(g.group), `${c.name}: ${g.group}`).toBe(true);
    }
  });
  it('every value says where it comes from, and a published density names a source and a temperature', () => {
    for (const c of lib) {
      for (const v of ['molarMass', 'density', 'ahew'] as const) expect(valueSource(c, v).kind, `${c.name} ${v}`).not.toBe('unstated');
      const d = valueSource(c, 'density');
      if (d.kind === 'published') expect(d.ref, c.name).toMatch(/\d °C|density of the solid/);
    }
  });
});

describe('sources follow their value', () => {
  const styrene = lib.find((c) => c.cas === '100-42-5')!;
  it('a changed number loses the citation of the old one; an untouched one keeps it', () => {
    const next = reconcileSources(styrene, { ...styrene, density: 0.91 });
    expect(next.sources?.density).toEqual({ kind: 'entered' });
    expect(next.sources?.molarMass).toEqual(styrene.sources?.molarMass);
  });
  it('a source given together with the new number is kept, and a cleared value has none', () => {
    const src = { kind: 'measured' as const, ref: 'Density meter' };
    expect(reconcileSources(styrene, { ...styrene, density: 0.91, sources: { ...styrene.sources, density: src } }).sources?.density).toEqual(src);
    expect(reconcileSources(styrene, { ...styrene, density: undefined }).sources?.density).toBeUndefined();
  });
  it('a new material: the molar mass of the formula is calculated, other numbers were entered', () => {
    const c = reconcileSources(undefined, { ...styrene, id: 'x', sources: undefined, purity: 99 });
    expect([c.sources?.molarMass?.kind, c.sources?.density?.kind, c.sources?.purity?.kind]).toEqual(['calculated', 'entered', 'entered']);
  });
  it('a record without sources is shown as not stated, never as published', () => {
    const old: Chemical = { ...styrene, sources: undefined, mw: 104 };
    expect(valueSource(old, 'density').kind).toBe('unstated');
    expect(dataState(old)).toEqual({ label: 'Not stated', tone: 'warn' });
  });
});

describe('bottles are inventory, not recipe data', () => {
  const bottle = { id: 'b1', label: 'Bottle 1', useBy: '2026-06-30' };
  const c: Chemical = { ...by('IPDA'), bottles: [bottle, { id: 'b2', label: 'Bottle 2', emptiedOn: '2026-01-02' }] };
  it('a recipe line and a new lot do not carry them', () => {
    expect(newLine(c, 'reactive').chemical.bottles).toBeUndefined();
    expect(c.bottles).toHaveLength(2);
    expect(newMaterialLot(c, 'lot', '2026-01-01').bottles).toBeUndefined();
    expect(newMaterialLot(c, 'lot', '2026-01-01').sources?.molarMass?.kind).toBe('calculated');
  });
  it('an empty bottle is not offered; the use-by day itself is still in date', () => {
    expect(usableBottles(c).map((b) => b.id)).toEqual(['b1']);
    expect([pastUseBy(bottle, '2026-06-30'), pastUseBy(bottle, '2026-07-01')]).toEqual([false, true]);
  });
});

describe('storage', () => {
  it('an older database gets the new materials and the sources of untouched records; edited records stay as they are', () => {
    const db = emptyDatabase();
    const strip = ({ sources: _s, ...x }: Chemical) => (void _s, x as Chemical);
    const ipda = strip(by('IPDA'));
    const edited = { ...strip(by('DGEBA')), density: 1.2, revision: 2 };
    const out = migrate({ ...db, library: [ipda, edited] });
    expect(out.library).toHaveLength(193);
    expect(out.library[0].sources?.density?.kind).toBe('typical');
    expect(out.library[1]).toEqual(edited);
  });
  it('bottles and sources survive a backup, and a damaged list is refused', () => {
    const db = emptyDatabase();
    const c = { ...by('IPDA'), bottles: [{ id: 'b1', label: '1', place: 'Fridge 2' }] };
    const read = validateDatabase(JSON.parse(JSON.stringify({ ...db, library: [c] })));
    expect(read.ok && read.db.library[0]).toEqual(JSON.parse(JSON.stringify(c)));
    expect(validateDatabase({ ...db, library: [{ ...c, bottles: 'two' }] }).ok).toBe(false);
  });
});

describe('Excel import', () => {
  it('reads text, numbers, escapes and empty cells of the first sheet', () => {
    const rows = [['name', 'mw', 'density', 'supplier'], ['A & B <x>', 12.5, '', 'Sigma'], ['Đậu nành "ESO"', 1000, 0.99, '']];
    expect(readFirstSheet(toXLSX([{ name: 'M', rows }, { name: 'Other', rows: [['no']] }]))).toEqual([rows[0], ['A & B <x>', '12.5', '', 'Sigma'], ['Đậu nành "ESO"', '1000', '0.99']]);
  });
  it('reads shared strings with formatted runs, gaps and self-closing cells as Excel writes them', () => {
    const f = zipSync({
      'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="S" sheetId="4" r:id="rId7"/></sheets></workbook>'),
      'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId7" Target="worksheets/sheet3.xml"/></Relationships>'),
      'xl/sharedStrings.xml': strToU8('<sst><si><t>name</t></si><si><r><t>Iso</t></r><r><rPr/><t xml:space="preserve"> x</t></r></si></sst>'),
      'xl/worksheets/sheet1.xml': strToU8('<worksheet/>'),
      'xl/worksheets/sheet3.xml': strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" s="1"/><c r="D1"><f>1+1</f><v>2</v></c></row><row r="3" spans="1:2"><c r="A3" t="s"><v>1</v></c></row></sheetData></worksheet>'),
    });
    expect(readFirstSheet(f)).toEqual([['name', '', '', '2'], ['Iso x']]);
  });
  it('another file is refused in words', () => {
    expect(() => readFirstSheet(strToU8('name,mw'))).toThrow(/not an Excel workbook/);
  });
});
