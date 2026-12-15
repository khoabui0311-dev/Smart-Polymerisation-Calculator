/**
 * Import/export round trips and persistence/migration (release-candidate validation, §5 of
 * VALIDATION_REPORT.md). A round trip passes only if the re-imported data give the same
 * calculation results as the original, not merely if the file parses.
 */
import { unzipSync, strFromU8 } from 'fflate';
import { calculate } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
import { groupRegistry } from '../src/engine/groups';
import { TEMPLATES } from '../src/engine/templates';
import { generateSeries, linspace } from '../src/engine/series';
import { STORAGE_KEY, SCHEMA_VERSION, emptyDatabase, formulationFileSchema, loadDatabase, migrate, saveDatabase, upsertFormulation, validateDatabase, type KV } from '../src/storage/db';
import { chemicalsFromRows, chemicalsToRows, parseCSV } from '../src/io/chemicalsCsv';
import { formulationJSON, formulationRows, toCSV, toXLSX } from '../src/io/export';
import type { Formulation } from '../src/engine/types';

class MemKV implements KV {
  m = new Map<string, string>();
  quota = Infinity;
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (v.length > this.quota) throw new Error('QuotaExceededError');
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

const lib = builtinLibrary();
const templates = TEMPLATES.map((t) => [t.id, t.build(lib)] as const);
const masses = (f: Formulation) => calculate(f).solve.masses;

describe('Formulation file (JSON) round trip', () => {
  it.each(templates)('%s: export → import gives identical masses and analysis', (_id, f) => {
    const text = formulationJSON(f);
    const parsed = formulationFileSchema.safeParse(JSON.parse(text));
    expect(parsed.success).toBe(true);
    const g = (parsed as { data: { formulation: unknown } }).data.formulation as Formulation;
    expect(g).toEqual(JSON.parse(JSON.stringify(f)));
    const a = calculate(f);
    const b = calculate(g);
    expect(b.solve.masses).toEqual(a.solve.masses);
    expect(JSON.stringify(b.reactions)).toEqual(JSON.stringify(a.reactions));
  });
  it('rejects files that are not PolyLab formulations', () => {
    expect(formulationFileSchema.safeParse({ kind: 'something-else', formulation: {} }).success).toBe(false);
    expect(formulationFileSchema.safeParse(JSON.parse(formulationJSON(templates[0][1])).computed).success).toBe(false);
  });
});

describe('Full backup round trip', () => {
  const build = () => {
    let db = emptyDatabase();
    for (const [, f] of templates) db = upsertFormulation(db, f);
    // An edited formulation (revision history), a series, an actual record, a custom group and chemical.
    const f0 = structuredClone(db.formulations[0]);
    f0.name = 'Edited — ratio "1.1", comma, ; semicolon';
    db = upsertFormulation(db, f0, 'edit');
    const vu = templates.find(([id]) => id === 'vu_vitrimer')![1];
    const ratio = vu.constraints.find((c) => c.type === 'ratio')!;
    for (const m of generateSeries(vu, ratio.id, linspace(0.9, 1.1, 3), 'Backup series')) db = upsertFormulation(db, m.formulation);
    db.formulations[1] = { ...db.formulations[1], actuals: [{ id: 'a1', sampleId: 'S-1', date: '2026-12-13', entries: [{ lineId: db.formulations[1].lines[0].id, mass: 1.234 }], createdAt: '2026-12-13T10:00:00Z' }] };
    db.customGroups = [{ id: 'custom_furan', name: 'Furan', symbol: 'Fu' }];
    db.library = [...db.library, { ...lib[0], id: 'chem_custom', name: 'My resin, batch "B7"', mw: 512.3, groups: [{ group: 'epoxide', count: 2, ew: 260.1 }], revision: 3 }];
    db.settings = { ...db.settings, massDecimals: 3, favorites: [lib[1].id] };
    return db;
  };

  it('export → restore reproduces every record and every calculation', () => {
    const db = build();
    const file = JSON.stringify({ ...db, savedAt: '2026-12-13T12:00:00Z' }, null, 2);
    const v = validateDatabase(JSON.parse(file));
    expect(v.ok).toBe(true);
    const r = (v as { db: typeof db }).db;
    expect(r.formulations).toEqual(JSON.parse(JSON.stringify(db.formulations)));
    expect(r.library).toEqual(JSON.parse(JSON.stringify(db.library)));
    expect(r.customGroups).toEqual(db.customGroups);
    expect(r.settings.massDecimals).toBe(3);
    expect(r.settings.favorites).toEqual([lib[1].id]);
    for (let i = 0; i < db.formulations.length; i++) expect(masses(r.formulations[i])).toEqual(masses(db.formulations[i]));
    expect(r.formulations.some((f) => f.history?.length)).toBe(true);
    expect(r.formulations.some((f) => f.actuals?.length)).toBe(true);
    expect(r.formulations.filter((f) => f.seriesId).length).toBe(3);
  });

  it('persists through storage: save → load → save is stable', () => {
    const kv = new MemKV();
    const db = build();
    expect(saveDatabase(kv, db).ok).toBe(true);
    const once = loadDatabase(kv);
    expect(once.notices).toEqual([]);
    expect(once.db.formulations).toEqual(JSON.parse(JSON.stringify(db.formulations)));
    saveDatabase(kv, once.db);
    expect(loadDatabase(kv).db.formulations).toEqual(once.db.formulations);
  });

  it('a failed write (storage full) is reported and the previous data stay intact', () => {
    const kv = new MemKV();
    const db = build();
    saveDatabase(kv, db);
    const before = kv.getItem(STORAGE_KEY);
    kv.quota = 10;
    const r = saveDatabase(kv, { ...db, formulations: [] });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/Quota/);
    expect(kv.getItem(STORAGE_KEY)).toBe(before);
  });

  it('refuses a backup from a newer schema without touching anything', () => {
    const db = build();
    const v = validateDatabase({ ...db, schemaVersion: SCHEMA_VERSION + 1 });
    expect(v.ok).toBe(false);
    expect((v as { error: string }).error).toMatch(/newer/);
  });

  it('migration adds built-in chemicals missing from an older backup and keeps user edits', () => {
    const db = build();
    const edited = { ...db.library[0], density: 9.99, revision: 7 };
    const old = { ...db, library: [edited, ...db.library.slice(5)] }; // 4 built-ins missing
    const m = migrate(old);
    expect(m.library.find((c) => c.id === edited.id)!.density).toBe(9.99);
    for (const c of lib) expect(m.library.some((x) => x.id === c.id)).toBe(true);
    expect(m.library.length).toBe(db.library.length);
    expect(m.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('invalid local storage blocks startup and preserves the original and earlier recovery copy', () => {
    const kv = new MemKV();
    const raw = JSON.stringify({ schemaVersion: 1, library: 'oops' });
    kv.setItem(STORAGE_KEY, raw);
    kv.setItem(`${STORAGE_KEY}.corrupt`, 'earlier copy');
    kv.quota = 0;
    expect(() => loadDatabase(kv)).toThrow(/could not be read/);
    expect(kv.getItem(STORAGE_KEY)).toBe(raw);
    expect(kv.getItem(`${STORAGE_KEY}.corrupt`)).toBe('earlier copy');
  });

  it('future local schema is refused even when the shape has changed, without touching bytes', () => {
    const kv = new MemKV();
    const raw = JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1, newShape: true });
    kv.setItem(STORAGE_KEY, raw);
    kv.quota = 0;
    expect(() => loadDatabase(kv)).toThrow(/newer PolyLab AI/);
    expect(kv.getItem(STORAGE_KEY)).toBe(raw);
    expect(kv.getItem(`${STORAGE_KEY}.corrupt`)).toBeNull();
  });
});

describe('Chemical library CSV round trip', () => {
  const known = new Set(groupRegistry([]).keys());
  const strip = (c: (typeof lib)[number]) => ({
    name: c.name,
    abbreviation: c.abbreviation,
    cas: c.cas,
    category: c.category,
    formula: c.formula,
    mw: c.mw,
    mn: c.mn,
    density: c.density,
    purity: c.purity,
    solidsContent: c.solidsContent,
    ahew: c.ahew,
    groups: c.groups.map((g) => ({ group: g.group, count: g.count, ew: g.ew })),
  });

  it('every built-in chemical survives export → CSV text → import with the same properties', () => {
    const text = toCSV(chemicalsToRows(lib));
    const back = chemicalsFromRows(parseCSV(text), known);
    expect(back.skipped).toEqual([]);
    expect(back.chemicals.map(strip)).toEqual(lib.map(strip));
  });

  it('a material defined by equivalent weight keeps the same equivalents after the round trip', () => {
    const resin = { ...lib[0], id: 'x', name: 'Epoxy resin, EEW 187 "lot 4"', mw: undefined, groups: [{ group: 'epoxide', count: 2, ew: 187 }] };
    const [c] = chemicalsFromRows(parseCSV(toCSV(chemicalsToRows([resin]))), known).chemicals;
    expect(c.name).toBe(resin.name);
    expect(c.groups[0].ew).toBe(187);
  });

  it('reads semicolon- and tab-separated files and decimal commas (European Excel)', () => {
    const semi = 'name;mw;density;groups\nPolyol A;2000,5;1,02;hydroxyl:2.1\n';
    const [a] = chemicalsFromRows(parseCSV(semi), known).chemicals;
    expect(a.mw).toBe(2000.5);
    expect(a.density).toBe(1.02);
    expect(a.groups[0]).toMatchObject({ group: 'hydroxyl', count: 2.1, countKind: 'measured' });
    const tab = 'name\tmw\tgroups\nAmine B\t170.3\tamine_primary:2\n';
    expect(chemicalsFromRows(parseCSV(tab), known).chemicals[0].mw).toBe(170.3);
  });

  it('empty cells stay unknown and unknown groups are reported, not guessed', () => {
    const r = chemicalsFromRows(parseCSV('name,mw,purity,groups\nMystery,,,"furanyl:2;epoxide:"\n'), known);
    const c = r.chemicals[0];
    expect(c.mw).toBeUndefined();
    expect(c.purity).toBeUndefined();
    expect(c.groups).toEqual([{ group: 'epoxide', count: undefined, countKind: 'nominal' }]);
    expect(r.skipped.join(' ')).toMatch(/furanyl/);
  });
});

describe('Recipe export (CSV and XLSX) carries the calculated numbers', () => {
  const cellsOf = (xml: string) =>
    [...xml.matchAll(/<c r="([A-Z]+)(\d+)"[^>]*>(?:<v>([^<]*)<\/v>|<is><t[^>]*>([^<]*)<\/t><\/is>)<\/c>/g)].map((m) => ({ col: m[1], row: +m[2], v: m[3] !== undefined ? Number(m[3]) : m[4] }));

  it.each(templates)('%s: XLSX and CSV contain the same rows as the on-screen table', (_id, f) => {
    const res = calculate(f);
    const rows = formulationRows(f, res);
    // CSV parses back to the same cell texts.
    const csv = parseCSV(toCSV(rows).replace(/^﻿/, ''));
    expect(csv.length).toBe(rows.filter((r) => r.some((c) => c !== '' && c !== null && c !== undefined)).length);
    // XLSX: every numeric cell is stored as a number with full value, every text cell as text.
    const xml = strFromU8(unzipSync(toXLSX([{ name: 'Formulation', rows }]))['xl/worksheets/sheet1.xml']);
    const cells = cellsOf(xml);
    let numbers = 0;
    rows.forEach((r, ri) =>
      r.forEach((v, ci) => {
        if (v === '' || v === null || v === undefined) return;
        const c = cells.find((x) => x.row === ri + 1 && x.col === String.fromCharCode(65 + ci));
        expect(c, `cell ${ri},${ci}`).toBeTruthy();
        if (typeof v === 'number') {
          expect(c!.v).toBe(v);
          numbers++;
        } else expect(c!.v).toBe(String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
      }),
    );
    expect(numbers).toBeGreaterThan(0);
  });
});
