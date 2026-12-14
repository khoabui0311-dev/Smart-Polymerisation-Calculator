/** WP5 security: user-controlled strings in the printable recipe (opened in a same-origin about:blank child window). */
import { it, expect } from 'vitest';
import { C, calculate, newFormulation, newLine } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
import { recipeHTML } from '../src/io/export';
const P = '<img src=x onerror=alert(1)>';
it('recipe HTML escapes every user-controlled field', () => {
  const lib = builtinLibrary(); const b = (id: string) => structuredClone(lib.find((c) => c.id === 'builtin_' + id)!);
  const f: any = newFormulation(P, 'epoxy_amine');
  f.description = P; f.sampleId = P; f.reactions[0].name = P;
  f.lines = [newLine({ ...b('dgeba'), name: P, abbreviation: P, lot: P, supplier: P, notes: P }), newLine({ ...b('ipda'), name: P })];
  f.lines[0].note = P;
  f.constraints = [C.fixedMass(f.lines[0].id, 10), C.stoich(f.reactions[0].id, 'B', 1)];
  const res = calculate(f);
  const html = recipeHTML(f, res, { actual: { id: 'a', date: P, operator: P, sampleId: P, notes: P, conditions: P, deviationNote: P, entries: [], createdAt: 'x' } as any });
  const raw = html.split('<img').length - 1;
  console.log('[WP5-XSS] unescaped "<img" occurrences:', raw, '| escaped occurrences:', html.split('&lt;img').length - 1);
  expect(raw).toBe(0);
});
