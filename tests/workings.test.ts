import { describe, expect, it } from 'vitest';
import { builtinLibrary } from '../src/engine/library';
import { TEMPLATES } from '../src/engine/templates';
import { C, calculate, newFormulation, newLine } from '../src/engine';
import type { Formulation } from '../src/engine/types';
import { batchWorkings, reactionWorkings, type Workings } from '../src/ui/workings';
import type { ResultItem } from '../src/engine/analysis';

const compare = (items: ResultItem[], w: Workings) => {
  let n = 0;
  for (const it of items) {
    const x = w.get(it.key);
    if (x?.check === undefined || it.value === undefined) continue;
    expect(Math.abs(x.check - it.value), `${it.key}: ${x.text} = ${x.check}, engine ${it.value}`).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(it.value)));
    n++;
  }
  return n;
};
const all = (f: Formulation) => {
  const res = calculate(f);
  expect(res.solve.status).toBe('solved');
  let n = compare(res.composition!.flatMap((s) => s.items), batchWorkings(f, res));
  for (const ra of res.reactions!) n += compare(ra.sections.flatMap((s) => s.items), reactionWorkings(f, res, ra.reactionId));
  return n;
};

describe('the calculation shown beside each result', () => {
  for (const t of TEMPLATES)
    it(`gives the engine's value in the example "${t.id}"`, () => {
      const f = t.build(builtinLibrary());
      expect(all(f)).toBeGreaterThanOrEqual(2);
      for (const conversion of [0.4, 0.95]) for (const conversionOf of ['limiting', 'A', 'B'] as const) all({ ...f, analysis: { ...f.analysis, networkDensity: 1.1, temperatureK: 400, wetFilmThickness: 100 }, reactions: f.reactions.map((r) => ({ ...r, conversion, conversionOf })) });
    });

  it('covers mixtures of several functionalities, purities and a stock solution', () => {
    const lib = builtinLibrary();
    const line = (abbr: string) => newLine(structuredClone(lib.find((c) => c.abbreviation === abbr)!));
    const f = newFormulation('mix');
    const [a, b, c] = [line('DGEBA'), line('IPDA'), line('TREN')];
    b.chemical.purity = 97;
    c.stock = { basis: 'wt_percent', value: 50 };
    f.lines = [a, b, c];
    f.reactions[0].config.modelId = 'epoxy_amine';
    f.reactions[0].conversion = 0.9;
    f.constraints = [C.fixedMass(a.id, 10), C.fixedMass(b.id, 1.5), C.fixedMass(c.id, 0.9)];
    expect(all(f)).toBeGreaterThan(20);
  });
});
