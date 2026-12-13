/**
 * Regression tests for defects found in the 1.2.0-rc.2 product audit (VALIDATION_REPORT §8).
 */
import { C, calculate } from '../src/engine';
import { rescaleToTotal } from '../src/ui/rescale';
import { add, chem, close, form } from './helpers';

const epoxy = () => {
  const f = form('epoxy_amine');
  const d = add(f, chem('DGEBA', { mw: 340.42, groups: [{ group: 'epoxide', count: 2 }] }));
  const i = add(f, chem('IPDA', { mw: 170.3, groups: [{ group: 'amine_primary', count: 2 }] }));
  const k = add(f, chem('DBU', { mw: 152.24, category: 'catalyst' }), 'catalyst');
  const ratio = C.stoich(f.reactions[0].id, 'B', 0.9);
  f.constraints.push(C.fixedMass(d.id, 10), ratio, C.fixedMass(k.id, 0.1));
  return { f, d, i, k, ratio };
};
const masses = (f: ReturnType<typeof form>) => calculate(f).solve.masses!;
const total = (f: ReturnType<typeof form>) => calculate(f).evaluation!.totals.total;

describe('Changing the batch size (P0: fixed amounts must never be rescaled)', () => {
  it('without fixed amounts: proportional scaling of every entered amount', () => {
    const { f } = epoxy();
    const before = masses(f);
    const r = rescaleToTotal(f, 2 * total(f));
    expect(r.ok && r.mode).toBe('scaled');
    if (!r.ok) return;
    masses(r.f).forEach((m, j) => close(m, 2 * before[j]));
  });

  it('a fixed (locked) catalyst mass stays exactly; the rest scales so the total matches', () => {
    const { f, k } = epoxy();
    f.constraints = f.constraints.map((c) => (c.ownerLineId === k.id ? { ...c, fixed: true } : c));
    const r = rescaleToTotal(f, 25);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const m = masses(r.f);
    expect(m[2]).toBe(0.1);
    close(total(r.f), 25, 1e-12);
    // the stoichiometric ratio is untouched
    close(calculate(r.f).evaluation!.reactions[f.reactions[0].id].ratio!, 0.9, 1e-12);
    expect(r.kept[0]).toMatch(/DBU/);
  });

  it('refuses (and changes nothing) when the fixed amounts alone exceed the new batch', () => {
    const { f, d } = epoxy();
    f.constraints = f.constraints.map((c) => (c.ownerLineId === d.id ? { ...c, fixed: true } : c));
    const r = rescaleToTotal(f, 5);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/fixed amounts alone need/);
  });

  it('refuses when every entered amount is fixed', () => {
    const { f } = epoxy();
    f.constraints = f.constraints.map((c) => (c.type === 'value' ? { ...c, fixed: true } : c));
    const r = rescaleToTotal(f, 30);
    expect(r.ok).toBe(false);
  });

  it('with a total-batch target: only the target changes, entered amounts are kept and the rest re-solved', () => {
    const f = form('epoxy_amine');
    add(f, chem('DGEBA', { mw: 340.42, groups: [{ group: 'epoxide', count: 2 }] }));
    add(f, chem('IPDA', { mw: 170.3, groups: [{ group: 'amine_primary', count: 2 }] }));
    const k = add(f, chem('DBU', { mw: 152.24 }), 'catalyst');
    f.constraints.push(C.batch('total', 10), C.stoich(f.reactions[0].id, 'B', 1), { ...C.fixedMass(k.id, 0.1), fixed: true });
    const r = rescaleToTotal(f, 20);
    expect(r.ok && r.mode).toBe('batch-target');
    if (!r.ok) return;
    expect(masses(r.f)[2]).toBe(0.1);
    close(total(r.f), 20, 1e-12);
  });

  it('a reactive-mass target (not fixed) scales with the batch; percentages of total are kept', () => {
    const f = form('vinylogous_urethane');
    add(f, chem('TMP-AcAc', { mw: 386.4, groups: [{ group: 'acetoacetate', count: 3 }] }));
    add(f, chem('MXDA', { mw: 136.19, groups: [{ group: 'amine_primary', count: 2 }] }));
    f.constraints.push(C.batch('reactive', 3), C.stoich(f.reactions[0].id, 'B', 1.05));
    const r = rescaleToTotal(f, 300, 'mg');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    close(total(r.f), 300, 1e-12);
  });

  it('an unsolved formulation gets the batch size as a new target instead of guessing a factor', () => {
    const f = form('none');
    add(f, chem('A', { mw: 100 }));
    add(f, chem('B', { mw: 100 }));
    const r = rescaleToTotal(f, 10);
    expect(r.ok && r.mode).toBe('new-batch');
  });
});

import { planBlockPaste } from '../src/ui/paste';
describe('Block paste of several columns (dependent quantities are not independent constraints)', () => {
  const cols = ['mass', 'wt', 'mmol'];
  it('mass and wt% on the same row are reported as dependent; one value per material is used', () => {
    const p = planBlockPaste('2\t60\n0.8\t30\n', 'mass', cols);
    expect(p.dependentRows).toBe(2);
    expect(p.columns).toEqual(['mass', 'wt']);
    expect(p.entries).toEqual([
      { row: 0, col: 'mass', value: 2 },
      { row: 1, col: 'mass', value: 0.8 },
    ]);
  });
  it('the user can choose the column to use instead', () => {
    const p = planBlockPaste('2\t60\n0.8\t30\n', 'mass', cols, 'wt');
    expect(p.entries.map((e) => [e.col, e.value])).toEqual([
      ['wt', 60],
      ['wt', 30],
    ]);
  });
  it('a row with a value in only one column is not dependent; decimal commas are read', () => {
    const p = planBlockPaste('1,5\t\n\t40\n', 'mass', cols);
    expect(p.dependentRows).toBe(0);
    expect(p.entries).toEqual([
      { row: 0, col: 'mass', value: 1.5 },
      { row: 1, col: 'wt', value: 40 },
    ]);
  });
  it('pasting starting in the wt% column maps the first pasted column to wt%', () => {
    const p = planBlockPaste('10\t0.5\n', 'wt', cols);
    expect(p.columns).toEqual(['wt', 'mmol']);
    expect(p.entries[0]).toEqual({ row: 0, col: 'wt', value: 10 });
  });
});

describe('planBlockPaste: header rows', () => {
  const cols = ['mass', 'wt', 'mmol'];
  it('a header row does not take the first material row', () => {
    const p = planBlockPaste('Mass\twt%\n12\t70\n3\t25\n', 'mass', cols, 'mass');
    expect(p.header).toBe(true);
    expect(p.entries.map((e) => [e.row, e.col, e.value])).toEqual([
      [0, 'mass', 12],
      [1, 'mass', 3],
    ]);
    expect(p.invalid).toBe(0);
  });
  it('recognised header names choose the columns, whatever cell the paste starts in', () => {
    const p = planBlockPaste('mmol\n5\n2,5\n', 'mass', cols);
    expect(p.entries.map((e) => [e.row, e.col, e.value])).toEqual([
      [0, 'mmol', 5],
      [1, 'mmol', 2.5],
    ]);
  });
  it('unrecognised header text is dropped, values stay positional', () => {
    const p = planBlockPaste('Sample A\n1\n2\n', 'wt', cols);
    expect(p.entries.map((e) => [e.row, e.col])).toEqual([
      [0, 'wt'],
      [1, 'wt'],
    ]);
  });
  it('a lone text row is not mistaken for a header', () => {
    expect(planBlockPaste('abc', 'mass', cols).header).toBe(false);
  });
});
