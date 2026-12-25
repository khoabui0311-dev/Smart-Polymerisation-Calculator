import { unzipSync, strFromU8 } from 'fflate';
import { C, calculate } from '../src/engine';
import { generateSeries, linspace, actualMasses } from '../src/engine/series';
import { builtinLibrary } from '../src/engine/library';
import {
  STORAGE_KEY,
  duplicateFormulation,
  emptyDatabase,
  loadDatabase,
  restoreRevision,
  saveDatabase,
  staleLines,
  upsertFormulation,
  validateDatabase,
  type KV,
} from '../src/storage/db';
import { formulationJSON, formulationRows, recipeHTML, seriesRows, toCSV, toXLSX } from '../src/io/export';
import { add, chem, close, form } from './helpers';

class MemKV implements KV {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

const vu = () => {
  const f = form('vinylogous_urethane');
  f.name = 'VU screening';
  f.sampleId = 'VU-01';
  const a = add(f, chem('TMP-AcAc', { mw: 386.4, groups: [{ group: 'acetoacetate', count: 3 }] }));
  const t = add(f, chem('MXDA', { mw: 136.19, groups: [{ group: 'amine_primary', count: 2 }] }));
  const stoich = C.stoich(f.reactions[0].id, 'B', 1.0);
  f.constraints.push(C.value(C.line(a.id), 'moles', 0.01, { ownerLineId: a.id, displayUnit: 'mmol' }), stoich);
  return { f, a, t, stoich };
};

describe('Case 13 — formulation series with fixed reaction ratio', () => {
  it('varies NH₂/AcAc 0.9 … 1.3 keeping the acetoacetate amount fixed', () => {
    const { f, stoich } = vu();
    const values = linspace(0.9, 1.3, 5);
    expect(values).toEqual([0.9, 1.0, 1.1, 1.2, 1.3]);
    const s = generateSeries(f, stoich.id, values);
    expect(s).toHaveLength(5);
    s.forEach((m, i) => {
      expect(m.result.solve.status).toBe('solved');
      // MXDA mass = ratio × 30 mmol AcAc / 2 NH2 per MXDA × M
      close(m.result.solve.masses![1], (values[i] * 0.03 * 136.19) / 2, 1e-9);
      close(m.result.solve.masses![0], 0.01 * 386.4, 1e-9);
      close(m.result.evaluation!.reactions[f.reactions[0].id].ratio, values[i], 1e-12);
    });
    // reference untouched
    expect(f.constraints.find((c) => c.id === stoich.id)!.value).toBe(1.0);
    const rows = seriesRows(s, 'NH₂ : AcAc');
    expect(rows).toHaveLength(6);
    expect(rows[0]).toContain('MXDA (g)');
  });
  it('varies a fixed amount expressed in mmol (display unit respected)', () => {
    const { f, a } = vu();
    const c = f.constraints.find((x) => x.ownerLineId === a.id)!;
    const s = generateSeries(f, c.id, [5, 10]);
    close(s[1].result.evaluation!.lines[0].moles, 0.01, 1e-12);
    close(s[0].result.evaluation!.lines[0].moles, 0.005, 1e-12);
  });
});

describe('Case 12 — actual records', () => {
  it('computes deviations and keeps the theoretical recipe', () => {
    const { f } = vu();
    const res = calculate(f);
    const theo = res.solve.masses!;
    const rec = { id: 'r1', sampleId: 'VU-01a', date: '2026-12-13', entries: [{ lineId: f.lines[0].id, mass: 3.9 }, { lineId: f.lines[1].id, mass: 2.0 }], createdAt: '' };
    const act = actualMasses(f, rec, theo);
    expect(act.missing).toHaveLength(0);
    close(act.deviations[0].abs, 3.9 - theo[0], 1e-12);
    close(act.deviations[1].rel, (2.0 - theo[1]) / theo[1], 1e-12);
    expect(calculate(f).solve.masses).toEqual(theo);
  });
  it('reports unrecorded lines instead of assuming targets', () => {
    const { f } = vu();
    const act = actualMasses(f, { id: 'r', sampleId: 's', date: '', entries: [{ lineId: f.lines[0].id, mass: 1 }], createdAt: '' }, [1, 1]);
    expect(act.missing).toHaveLength(1);
  });
});

describe('Case 14 — save, reload, duplicate, version history and export', () => {
  it('round-trips the database through storage', () => {
    const kv = new MemKV();
    let db = emptyDatabase();
    const { f } = vu();
    db = upsertFormulation(db, f);
    expect(saveDatabase(kv, db).ok).toBe(true);
    const loaded = loadDatabase(kv).db;
    expect(loaded.formulations[0]).toEqual(db.formulations[0]);
    // reloaded formulation computes identical masses
    expect(calculate(loaded.formulations[0]).solve.masses).toEqual(calculate(db.formulations[0]).solve.masses);
  });
  it('keeps revision snapshots and restores them', () => {
    let db = emptyDatabase();
    const { f, stoich } = vu();
    db = upsertFormulation(db, f);
    const edited = structuredClone(db.formulations[0]);
    edited.constraints = edited.constraints.map((c) => (c.id === stoich.id ? { ...c, value: 1.2 } : c));
    db = upsertFormulation(db, edited, 'ratio 1.2');
    const cur = db.formulations[0];
    expect(cur.revision).toBe(2);
    expect(cur.history).toHaveLength(1);
    const old = restoreRevision(cur, 1)!;
    expect(old.constraints.find((c) => c.id === stoich.id)!.value).toBe(1.0);
  });
  it('duplicates with a new identity and parent link', () => {
    const { f } = vu();
    const d = duplicateFormulation(f);
    expect(d.id).not.toBe(f.id);
    expect(d.parentId).toBe(f.id);
    expect(calculate(d).solve.masses).toEqual(calculate(f).solve.masses);
  });
  it('formulations are reproducible after the library is edited (snapshots)', () => {
    let db = emptyDatabase();
    const lib = builtinLibrary();
    const hdda = lib.find((c) => c.abbreviation === 'HDDA')!;
    const f = form('thiol_michael');
    const line = add(f, hdda);
    line.libraryId = hdda.id;
    f.constraints.push(C.fixedMass(line.id, 1));
    db = upsertFormulation(db, f);
    const before = calculate(db.formulations[0]).evaluation!.lines[0].moles;
    db.library = db.library.map((c) => (c.id === hdda.id ? { ...c, mw: 999, revision: c.revision + 1 } : c));
    expect(calculate(db.formulations[0]).evaluation!.lines[0].moles).toBe(before);
    expect(staleLines(db, db.formulations[0])).toHaveLength(1);
  });
  it('rejects invalid backups and blocks startup without replacing corrupt data', () => {
    expect(validateDatabase({ foo: 1 }).ok).toBe(false);
    const kv = new MemKV();
    kv.setItem(STORAGE_KEY, '{not json');
    expect(() => loadDatabase(kv)).toThrow(/not valid JSON/);
    expect(kv.getItem(STORAGE_KEY)).toBe('{not json');
    expect(kv.getItem(`${STORAGE_KEY}.corrupt`)).toBeNull();
  });
  it('migrates materials from the earlier prototype', () => {
    const kv = new MemKV();
    kv.setItem('materials', JSON.stringify([{ id: '1', name: 'Polyol X', mw: 2000, density: 1.0, purity_percent: 100, cost_per_kg: 5, groups: [{ type: 'hydroxyl', count: 2 }], industrial_standards: { oh_value: 56.1 } }]));
    const { db, notices } = loadDatabase(kv);
    const p = db.library.find((c) => c.name === 'Polyol X')!;
    close(p.groups[0].ew, 1000, 1e-12);
    expect(notices[0]).toMatch(/Imported 1 materials/);
  });
  it('exports CSV, XLSX, JSON and a printable recipe', () => {
    const { f } = vu();
    const res = calculate(f);
    const rows = formulationRows(f, res);
    const csv = toCSV(rows);
    expect(csv).toContain('MXDA');
    expect(csv.split('\r\n')[1]).toContain(String(+res.solve.masses![0].toFixed(4)));
    const xlsx = toXLSX([{ name: 'Formulation', rows }]);
    const unz = unzipSync(xlsx);
    expect(Object.keys(unz)).toContain('xl/worksheets/sheet1.xml');
    expect(strFromU8(unz['xl/worksheets/sheet1.xml'])).toContain('MXDA');
    const json = JSON.parse(formulationJSON(f));
    expect(json.kind).toBe('polylab-formulation');
    expect(json.computed.massesGram).toEqual(res.solve.masses);
    const html = recipeHTML(f, res, { actual: { id: 'a', sampleId: 'VU-01a', date: '2026-12-13', entries: [{ lineId: f.lines[0].id, mass: 3.86 }, { lineId: f.lines[1].id, mass: 2.05 }], createdAt: '' } });
    expect(html).toContain('VU-01a');
    expect(html).toContain('Actual (g)');
    expect(html).toContain('NH₂ : AcAc');
  });
});

describe('Built-in library integrity', () => {
  it('every built-in chemical has a molar mass or Mn and valid groups', () => {
    for (const c of builtinLibrary()) {
      // A commercial resin has no molar mass of its own: it is left empty and says so, never filled with a typical number.
      if (c.kind !== 'small_molecule' && c.mw === undefined && c.mn === undefined) expect(c.category === 'filler' || /depends on the grade/.test(c.propertySource ?? ''), c.name).toBe(true);
      else expect(c.mw ?? c.mn).toBeGreaterThan(0);
      expect(c.propertySource).toBeTruthy();
    }
  });
});

import { TEMPLATES } from '../src/engine/templates';
describe('Templates', () => {
  it.each(TEMPLATES.map((t) => [t.id, t] as const))('%s solves', (_id, t) => {
    const f = t.build(builtinLibrary());
    const r = calculate(f);
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(r.solve.status).toBe('solved');
    expect(r.evaluation!.massBalance.ok).toBe(true);
  });
});
