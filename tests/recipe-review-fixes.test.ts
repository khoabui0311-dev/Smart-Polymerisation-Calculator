/** Review findings on the recipe setup: unreadable values, a new batch basis, the first phr reference (synthetic data). */
import { describe, expect, it } from 'vitest';
import { C, calculate, newFormulation, newLine } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
import { TEMPLATES } from '../src/engine/templates';
import type { Basis, Chemical, Formulation, Role, ValueConstraint } from '../src/engine/types';
import { databaseValueErrors, describeRecovery, emptyDatabase, formulationValueError, loadDatabase, planIdentityRecovery, planValueRecovery, saveDatabase, STORAGE_KEY, type KV } from '../src/storage/db';
import { basisChange } from '../src/ui/components/BatchTargets';
import { phrAffected } from '../src/ui/components/PhrReference';
import { friendlyStatus } from '../src/ui/friendly';
import { groupTag } from '../src/ui/materialTags';

const chem = (name: string, p: Partial<Chemical> = {}): Chemical => ({ id: name, name, kind: 'small_molecule', category: 'other', groups: [], createdAt: '', updatedAt: '', revision: 1, ...p });
const mix = (...rows: [string, Role][]) => {
  const f = newFormulation('t', 'none');
  f.lines = rows.map(([n, r]) => newLine(chem(n), r));
  return f;
};
const memory = () => {
  const m = new Map<string, string>();
  return { m, kv: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) } as KV };
};
const withValue = (value: unknown): Formulation => {
  const f = mix(['A', 'reactive']);
  f.constraints = [{ ...C.batch('total', 5), value } as ValueConstraint];
  return f;
};

describe('what cannot be opened again is not written', () => {
  it.each([undefined, null, NaN, Infinity, -Infinity, '5'])('a target with the value %s is refused and the stored workspace stays', (bad) => {
    const { m, kv } = memory();
    const good = { ...emptyDatabase(), formulations: [withValue(5)] };
    expect(saveDatabase(kv, good).ok).toBe(true);
    const before = m.get(STORAGE_KEY);
    const damaged = { ...good, formulations: [withValue(bad), ...good.formulations] };
    expect(saveDatabase(kv, damaged)).toMatchObject({ ok: false, error: expect.stringMatching(/constraints\.0\.value/) });
    expect(m.get(STORAGE_KEY)).toBe(before);
    expect(loadDatabase(kv).db.formulations).toHaveLength(1);
  });
  it('0, small and large finite numbers and the six examples are accepted', () => {
    for (const v of [0, 1e-12, 1e300]) expect(formulationValueError(withValue(v))).toBeUndefined();
    const formulations = TEMPLATES.map((t) => t.build(builtinLibrary()));
    expect(databaseValueErrors({ ...emptyDatabase(), formulations })).toEqual([]);
  });
  it('agrees with loading: whatever is written can be read', () => {
    for (const f of [withValue(5), withValue(NaN), { ...withValue(1), revision: NaN }]) {
      const { m, kv } = memory();
      if (saveDatabase(kv, { ...emptyDatabase(), formulations: [f] }).ok) expect(() => loadDatabase(kv)).not.toThrow();
      else expect(m.size).toBe(0);
    }
  });
});

describe('a workspace damaged before', () => {
  const raw = (change?: (d: { formulations: Formulation[]; library: unknown[] }) => void) => {
    const d = JSON.parse(JSON.stringify({ ...emptyDatabase(), formulations: [withValue(undefined), { ...withValue(3), id: 'other', name: 'Other', actuals: [{ id: 'r', entries: [{ lineId: 'gone', mass: 1 }] }] }] }));
    change?.(d);
    return JSON.stringify(d);
  };
  it('the copy leaves out only the target without a number, and says so', () => {
    const p = planValueRecovery(raw())!;
    expect(p.db.formulations.map((f) => f.constraints.length)).toEqual([0, 1]);
    expect(p.db.formulations[1].actuals).toEqual([{ id: 'r', entries: [{ lineId: 'gone', mass: 1 }] }]);
    expect(describeRecovery(p)).toMatch(/no number is stored[^]*Recipe t: the batch size \(total\)/);
    expect(planIdentityRecovery(raw())).toBeUndefined();
  });
  it('is not offered for valid data, other damage, or text that is not JSON', () => {
    expect(planValueRecovery(raw((d) => d.formulations.shift()))).toBeUndefined();
    expect(planValueRecovery(raw((d) => (d.library = [{ id: 1 }])))).toBeUndefined();
    expect(planValueRecovery('{')).toBeUndefined();
  });
});

describe('a new basis for the batch size', () => {
  const question = (f: Formulation, basis: Basis) => basisChange(f, calculate(f), f.constraints[0] as never, basis);
  const withSolvent = () => {
    const f = mix(['A', 'reactive'], ['S', 'solvent']);
    f.constraints = [C.batch('reactive', 3), C.wtPercent(f.lines[1].id, 'total', 40)];
    return f;
  };
  it('solvent: keeping the recipe keeps every mass, keeping the number does not', () => {
    const f = withSolvent();
    const q = question(f, 'total');
    expect(q.recipe!.mass).toBeCloseTo(5, 12);
    calculate(q.recipe!.f).solve.masses!.forEach((m, i) => expect(m).toBeCloseTo([3, 2][i], 12));
    calculate(q.number).solve.masses!.forEach((m, i) => expect(m).toBeCloseTo([1.8, 1.2][i], 12));
    expect(q.after.total).toBeCloseTo(3, 12);
  });
  it('never offers a recipe it cannot keep, nor a number that is not finite', () => {
    const f = withSolvent();
    f.constraints.push(C.fixedMass(f.lines[0].id, 1)); // contradictory
    for (const basis of ['total', 'solids', 'resin', 'retained'] as Basis[]) {
      const q = question(f, basis);
      expect(q.recipe, basis).toBeUndefined();
      expect(q.why).toMatch(/not calculated/);
      expect(formulationValueError(q.number)).toBeUndefined();
    }
    const g = mix(['K', 'catalyst']);
    g.constraints = [C.batch('total', 1)];
    expect(question(g, 'reactive')).toMatchObject({ recipe: undefined, why: expect.stringMatching(/no material/) });
  });
  it('says when both masses are the same', () => {
    const f = mix(['A', 'reactive']);
    f.constraints = [C.batch('reactive', 3)];
    expect(question(f, 'total').equal).toBe(true);
  });
});

describe('phr reference: what else counts on it', () => {
  const recipe = () => {
    const f = mix(['Resin', 'reactive'], ['Hardener', 'reactive'], ['K', 'catalyst'], ['Filler', 'filler']);
    f.constraints = [C.batch('resin', 3), C.phr(f.lines[3].id, 10)];
    return f;
  };
  it('names a mass counted on all reactive materials, and a phr that had no reference, before the first choice', () => {
    const f = recipe();
    expect(phrAffected(f, f.lines[2].id, [f.lines[0].id]).map(({ name, from, to }) => [name, from, to])).toEqual([
      ['Resin / rubber mass: 3 g', 'Resin + Hardener', 'Resin'],
      ['Filler = 10 phr', 'not chosen', 'Resin'],
    ]);
  });
  it('is silent when nothing changes, and does not list the material that is edited', () => {
    const f = recipe();
    f.resinLineIds = [f.lines[0].id];
    expect(phrAffected(f, f.lines[2].id, [f.lines[0].id])).toEqual([]);
    expect(phrAffected(f, f.lines[3].id, [f.lines[0].id, f.lines[1].id]).map((a) => a.name)).toEqual(['Resin / rubber mass: 3 g']);
  });
  it('is offered in the status also when another problem comes first', () => {
    const f = recipe();
    f.constraints.unshift(C.stoich('none', 'B', 1), C.value(C.line(f.lines[1].id), 'moles', 1, { ownerLineId: f.lines[1].id }));
    const res = calculate(f);
    const errors = res.diagnostics.filter((d) => d.severity === 'error');
    expect(errors[0].code).not.toBe('phr-basis-unconfirmed');
    const s = friendlyStatus(f, res);
    expect(s.actions).toContainEqual({ label: 'Choose the phr reference…', kind: 'phr-reference', id: f.lines[3].id });
    expect(JSON.stringify(s)).not.toMatch(/Advanced settings/);
  });
});

it('group label: groups that react come first, others are counted, nothing is inferred', () => {
  const f = newFormulation('t', 'thiol_ene');
  const add = (p: Partial<Chemical>) => (f.lines = [newLine(chem('X', p), 'reactive')])[0];
  expect(groupTag(f, add({}))).toBeUndefined();
  expect(groupTag(f, add({ groups: [{ group: 'hydroxyl', count: 1 }, { group: 'thiol', count: 2 }] }))!.text).toBe('SH ×2 +1');
  expect(groupTag(f, add({ groups: [{ group: 'thiol' }] }))).toMatchObject({ text: 'SH', title: expect.stringMatching(/count not stated/) });
  expect(groupTag(f, add({ groups: [{ group: 'hydroxyl', count: 2.15 }] }))!.text).toBe('OH ×2.15');
});
