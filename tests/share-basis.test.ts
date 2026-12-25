/** "20 % of what?": the same number on three bases, with the amounts each one gives (checked by hand). */
import { describe, expect, it } from 'vitest';
import { C, calculate, newFormulation, newLine } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
import { materialPart } from '../src/ui/materialTags';
import { buildSpec } from '../src/ui/specs';
import { shareChoices } from '../src/ui/components/ConstraintEditors';

const lib = builtinLibrary();
const line = (abbr: string) => newLine(structuredClone(lib.find((c) => c.abbreviation === abbr)!));
const recipe = () => {
  const f = newFormulation('two amines');
  const [resin, ipda, tren] = [line('DGEBA'), line('IPDA'), line('TREN')];
  f.lines = [resin, ipda, tren];
  f.reactions[0].config.modelId = 'epoxy_amine';
  f.constraints = [C.fixedMass(ipda.id, 2), C.stoich(f.reactions[0].id, 'B', 0.9)];
  return { f, tren, ipda };
};

describe('a share in percent', () => {
  it('states what it is a share of, and gives the amounts of that basis', () => {
    const { f, tren, ipda } = recipe();
    const choices = shareChoices(f, tren.id, { value: 20 } as never);
    const masses = choices.map((c) => {
      const res = calculate({ ...f, constraints: [...f.constraints, buildSpec(c.kind, tren.id, { value: 20, ...c.params } as never).c!] });
      expect(res.solve.status).toBe('solved');
      return [res.solve.masses![2], res.solve.masses![0]];
    });
    const near = (a: number[], b: number[]) => a.every((x, i) => Math.abs(x - b[i]) < 6e-4);
    for (const want of [[0.4294, 12.2157], [0.2862, 11.1052], [8.3008, 73.294]]) expect(masses.some((m) => near(m, want)), String(want)).toBe(true);
  });

  it('names the side each material reacts on', () => {
    const { f, tren } = recipe();
    f.constraints.push(C.fixedMass(tren.id, 0.4));
    const co = calculate(f).solve.coefficients;
    expect(f.lines.map((l, i) => materialPart(f, l, co[i])).map((p) => [p.text, p.tone])).toEqual([['A: epoxide', 'a'], ['B: N–H', 'b'], ['B: N–H', 'b']]);
  });
});
