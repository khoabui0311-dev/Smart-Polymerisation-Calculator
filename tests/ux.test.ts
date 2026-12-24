import { describe, expect, it } from 'vitest';
import { C, calculate } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
import { groupRegistry } from '../src/engine';
import { assumptions, friendlyStatus, lineTargetText, suggestReactions, targetInfo } from '../src/ui/friendly';
import { linesFromRows, matchChemical, parsePastedRows } from '../src/ui/paste';
import { chemicalsFromRows, chemicalsToRows, parseCSV } from '../src/io/chemicalsCsv';
import { toCSV } from '../src/io/export';
import { add, chem, close, form } from './helpers';

const lib = builtinLibrary();
const byAbbr = (a: string) => lib.find((c) => c.abbreviation === a)!;

function epoxy() {
  const f = form('epoxy_amine');
  const d = add(f, byAbbr('DGEBA'));
  const i = add(f, byAbbr('IPDA'));
  return { f, d, i, rx: f.reactions[0].id };
}

describe('friendly status messages (presentation only, engine unchanged)', () => {
  it('empty → ask for materials', () => {
    const f = form();
    expect(friendlyStatus(f, calculate(f)).title).toMatch(/Add the materials/);
  });

  it('underdetermined → "one more quantity or target", with batch/ratio suggestions', () => {
    const { f } = epoxy();
    const s = friendlyStatus(f, calculate(f));
    expect(s.title).toMatch(/more quantit(y|ies) or targets? (is|are) needed/i);
    expect(s.actions.map((a) => a.kind)).toContain('add-ratio');
  });

  it('solved → amounts calculated (readiness is separate, see inputChecks); contradictory → names the target ratio and conflicting entries', () => {
    const { f, d, rx } = epoxy();
    f.constraints.push(C.batch('total', 10), C.stoich(rx, 'B', 1));
    expect(friendlyStatus(f, calculate(f)).title).toBe('Amounts calculated.');
    f.constraints.push(C.fixedMass(d.id, 5));
    const s = friendlyStatus(f, calculate(f));
    expect(s.tone).toBe('error');
    expect(s.title).toMatch(/cannot (satisfy|all be true)/);
    expect(s.conflictConstraintIds.length).toBeGreaterThan(0);
  });

  it('a ratio target with one side still missing asks for that material (not an error)', () => {
    const f = form('epoxy_amine');
    add(f, byAbbr('DGEBA'));
    f.constraints.push(C.batch('reactive', 10), C.stoich(f.reactions[0].id, 'B', 1));
    const s = friendlyStatus(f, calculate(f));
    expect(s.tone).toBe('info');
    expect(s.title).toMatch(/Add a material for the .* ratio/);
  });

  it('never alters the formulation it describes', () => {
    const { f, rx } = epoxy();
    f.constraints.push(C.stoich(rx, 'B', 1));
    const before = JSON.stringify(f);
    friendlyStatus(f, calculate(f));
    assumptions(f, calculate(f));
    expect(JSON.stringify(f)).toBe(before);
  });

  it('human-readable targets: batch, ratio and per-material shares', () => {
    const { f, i, rx } = epoxy();
    const b = C.batch('reactive', 5);
    const r = C.stoich(rx, 'B', 1.05);
    expect(targetInfo(b, f).text).toBe('Reactive mass: 5 g');
    expect(targetInfo(r, f).kind).toBe('ratio');
    expect(targetInfo(r, f).text).toMatch(/ratio: 1\.05$/);
    f.constraints.push(C.wtPercent(i.id, 'total', 20));
    expect(lineTargetText(f, i.id)?.text).toBe('20 wt% of total formulation');
  });

  it('purity assumption summarised once, only when moles/equivalents are used', () => {
    const f = form();
    add(f, chem('A', { mw: 100 }));
    add(f, chem('B', { mw: 200 }));
    f.constraints.push(C.fixedMass(f.lines[0].id, 1), C.fixedMass(f.lines[1].id, 1));
    const a = assumptions(f, calculate(f));
    const purity = a.filter((x) => /unspecified purity/.test(x.text));
    expect(purity.length).toBeLessThanOrEqual(1);
  });

  it('reactions are suggested from the groups present, not chosen', () => {
    const { f } = epoxy();
    f.reactions[0].config.modelId = 'none';
    expect(suggestReactions(f).map((s) => s.id)).toContain('epoxy_amine');
    expect(f.reactions[0].config.modelId).toBe('none');
  });
});

describe('pasting rows from a spreadsheet', () => {
  it('parses tab, semicolon and space separated rows and skips a header', () => {
    const rows = parsePastedRows('Material\tAmount\tUnit\nDGEBA\t10\tg\nIPDA; 2,3\nWater 500 mg\n');
    expect(rows).toEqual([
      { name: 'DGEBA', amount: 10, unit: 'g' },
      { name: 'IPDA', amount: 2.3, unit: undefined },
      { name: 'Water', amount: 500, unit: 'mg' },
    ].map((r) => expect.objectContaining({ name: r.name, amount: r.amount })));
  });

  it('matches library materials and fixes the pasted masses; unknown names become new materials with no invented properties', () => {
    expect(matchChemical(lib, 'dgeba')?.abbreviation).toBe('DGEBA');
    const out = linesFromRows(lib, parsePastedRows('DGEBA\t10\tg\nMystery resin\t2\tg'));
    expect(out.lines).toHaveLength(2);
    expect(out.created).toHaveLength(1);
    expect(out.created[0].mw).toBeUndefined();
    expect(out.created[0].groups).toEqual([]);
    const f = form();
    f.lines.push(...out.lines);
    f.constraints.push(...out.constraints);
    const res = calculate(f);
    expect(res.solve.status).toBe('solved');
    close(res.evaluation!.totals.total, 12);
  });
});

describe('chemical library CSV', () => {
  it('round-trips names, numbers and groups; empty cells stay unknown', () => {
    const reg = groupRegistry();
    const src = [byAbbr('TREN'), byAbbr('DGEBA')];
    const text = toCSV(chemicalsToRows(src));
    const back = chemicalsFromRows(parseCSV(text), new Set(reg.keys()));
    expect(back.chemicals).toHaveLength(2);
    expect(back.chemicals[0].name).toBe(src[0].name);
    expect(back.chemicals[0].mw).toBe(src[0].mw);
    expect(back.chemicals[0].groups.map((g) => g.group)).toEqual(src[0].groups.map((g) => g.group));
    const sparse = chemicalsFromRows(parseCSV('name,mw,density\n"Resin, X",,1.1\n'), new Set(reg.keys()));
    expect(sparse.chemicals[0].name).toBe('Resin, X');
    expect(sparse.chemicals[0].mw).toBeUndefined();
    expect(sparse.chemicals[0].purity).toBeUndefined();
  });

  it('reports unknown functional groups instead of guessing', () => {
    const r = chemicalsFromRows(parseCSV('name;groups\nFoo;not_a_group:2\n'), new Set(groupRegistry().keys()));
    expect(r.chemicals[0].groups).toEqual([]);
    expect(r.skipped.join(' ')).toMatch(/unknown functional group/);
  });
});

import { planBlockPaste } from '../src/ui/paste';
describe('block paste into the materials table', () => {
  const cols = ['mass', 'wt', 'mmol'];
  it('a column of numbers fills one column downwards', () => {
    const p = planBlockPaste('10\n2.3\n0,5\n', 'mass', cols);
    expect(p.entries).toEqual([
      { row: 0, col: 'mass', value: 10 },
      { row: 1, col: 'mass', value: 2.3 },
      { row: 2, col: 'mass', value: 0.5 },
    ]);
  });
  it('a two-column block uses the first number of each row and reports the rest as ignored', () => {
    const p = planBlockPaste('10\t80\n\t20\n', 'mass', cols);
    expect(p.entries).toEqual([
      { row: 0, col: 'mass', value: 10 },
      { row: 1, col: 'wt', value: 20 },
    ]);
    expect(p.ignored).toBe(1);
  });
  it('starting in a middle column maps to the columns to its right; overflow is ignored', () => {
    const p = planBlockPaste('\t\t5', 'wt', cols);
    expect(p.entries).toEqual([]);
    expect(p.ignored).toBe(1);
  });
  it('rows starting with names are recognised as materials to add', () => {
    expect(planBlockPaste('DGEBA\t10\nIPDA\t2.3', 'mass', cols).materialRows).toBe(true);
  });
  it('negative or non-numeric cells are skipped, never guessed', () => {
    const p = planBlockPaste('-1\nabc\n3', 'mass', cols);
    expect(p.entries).toEqual([{ row: 2, col: 'mass', value: 3 }]);
    expect(p.invalid).toBe(2);
  });
});
