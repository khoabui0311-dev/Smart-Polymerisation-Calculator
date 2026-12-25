/** Batch size bases, phr reference: the settings part of the recipe (synthetic data). */
import { describe, expect, it } from 'vitest';
import { C, calculate, newFormulation, newLine } from '../src/engine';
import { TEMPLATES } from '../src/engine/templates';
import type { Chemical, Formulation, Role } from '../src/engine/types';
import { builtinLibrary } from '../src/engine/library';
import { rescaleNotice, rescaleTo, rescaleToTotal } from '../src/ui/rescale';
import { friendlyStatus } from '../src/ui/friendly';
import { phrChange, phrReference } from '../src/ui/components/PhrReference';

const chem = (name: string): Chemical => ({ id: name, name, kind: 'small_molecule', category: 'other', groups: [], createdAt: '', updatedAt: '', revision: 1 });
const mix = (...rows: [string, Role][]) => {
  const f = newFormulation('t', 'none');
  f.lines = rows.map(([n, r]) => newLine(chem(n), r));
  return f;
};
const totals = (f: Formulation) => calculate(f).evaluation!.totals;

describe('batch size: total and reactive mass are separate quantities', () => {
  // 4 g reactive, 1 g catalyst entered; nothing is a batch target
  const entered = () => {
    const f = mix(['A', 'reactive'], ['K', 'catalyst']);
    f.constraints = [C.fixedMass(f.lines[0].id, 4), C.fixedMass(f.lines[1].id, 1)];
    return f;
  };
  it('scales entered amounts to a mass on the basis that was asked for', () => {
    const t = rescaleTo(entered(), 'total', 10);
    const r = rescaleTo(entered(), 'reactive', 10);
    expect(t.ok && [totals(t.f).total, totals(t.f).reactive]).toEqual([10, 8]);
    expect(r.ok && [totals(r.f).total, totals(r.f).reactive]).toEqual([12.5, 10]);
  });
  it('a new total says that a reactive-mass target was scaled with it, and to what', () => {
    const f = mix(['A', 'reactive'], ['K', 'catalyst']);
    f.constraints = [C.batch('reactive', 4), C.fixedMass(f.lines[1].id, 1)];
    const r = rescaleToTotal(f, 10);
    expect(r.ok).toBe(true);
    if (r.ok) expect(rescaleNotice(r, '10 g')).toMatch(/Scaled with it: mass of reactive components = 4\.0+ g → .* 8\.0+ g/);
  });
  it('a target on one basis is never replaced by one on another', () => {
    const f = mix(['A', 'reactive'], ['S', 'solvent']);
    f.constraints = [C.batch('reactive', 3)];
    const r = rescaleToTotal(f, 10); // the solvent is not determined yet: both sizes together determine it
    expect(r.ok && r.f.constraints.map((c) => c.type === 'value' && c.target.type === 'basis' && [c.target.basis, c.value])).toEqual([['reactive', 3], ['total', 10]]);
    expect(r.ok && calculate(r.f).solve.masses).toEqual([3, 7]);
  });
  it('refuses a mass on a basis the recipe does not have, and a size on top of entries that exclude each other', () => {
    const f = mix(['K', 'catalyst']);
    f.constraints = [C.fixedMass(f.lines[0].id, 1)];
    expect(rescaleTo(f, 'reactive', 5)).toMatchObject({ ok: false });
    f.constraints.push(C.fixedMass(f.lines[0].id, 2));
    expect(rescaleTo(f, 'total', 5)).toMatchObject({ ok: false });
  });
});

describe('phr: the reference is asked for, by the rules of the engine', () => {
  const phr = (f: Formulation, i: number) => ({ ...f, constraints: [...f.constraints, C.phr(f.lines[i].id, 5)] });
  it('reactive materials: nothing is assumed; polymers only: the polymers; an explicit choice always wins', () => {
    const f = mix(['Resin', 'reactive'], ['Hardener', 'reactive'], ['K', 'catalyst']);
    expect(phrReference(f)).toBeUndefined();
    expect(phrReference({ ...f, resinLineIds: [f.lines[0].id] })).toEqual([f.lines[0].id]);
    const r = mix(['NR', 'polymer'], ['ZnO', 'additive']);
    expect(phrReference(r)).toEqual([r.lines[0].id]);
  });
  it('agrees with the engine for every kind of recipe: a reference shown as known is one it accepts', () => {
    for (const f of [mix(['R', 'reactive'], ['K', 'catalyst']), mix(['P', 'polymer'], ['K', 'catalyst']), mix(['P', 'polymer'], ['R', 'reactive'], ['K', 'catalyst']), mix(['F', 'filler'], ['K', 'catalyst'])]) {
      const last = f.lines.length - 1;
      const g = phr(f, last);
      g.constraints.push(C.batch('total', 10));
      const refused = calculate(g).diagnostics.some((d) => ['phr-basis-unconfirmed', 'empty-reference'].includes(d.code));
      expect(phrReference(f) === undefined).toBe(refused);
    }
  });
  it('stores a reference only if it was chosen or changed', () => {
    const f = mix(['NR', 'polymer'], ['SBR', 'polymer'], ['ZnO', 'additive']);
    const [a, b, z] = f.lines.map((l) => l.id);
    expect(phrChange(f, z, [a, b])).toEqual({});
    expect(phrChange(f, z, [a])).toEqual({ resinLineIds: [a] });
    expect(phrChange(f, z, []).error).toMatch(/Choose/);
    expect(phrChange(f, b, [a, b]).error).toMatch(/own reference/);
  });
  it('a recipe without a reference gets a way to choose it, not a pointer to other settings', () => {
    const f = phr(mix(['Resin', 'reactive'], ['K', 'catalyst']), 1);
    f.constraints.push(C.batch('total', 10));
    const s = friendlyStatus(f, calculate(f));
    expect(s.actions[0]).toMatchObject({ kind: 'phr-reference', id: f.lines[1].id });
    expect(`${s.title} ${s.detail}`).not.toMatch(/Advanced settings/);
  });
});

it('the six examples open with a known batch basis and phr reference', () => {
  for (const t of TEMPLATES) {
    const f = t.build(builtinLibrary());
    if (f.constraints.some((c) => c.type === 'ratio' && c.scale === 'phr')) expect(phrReference(f), t.id).toBeDefined();
    expect(calculate(f).solve.status, t.id).toBe('solved');
  }
});
