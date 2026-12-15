/** Requalification probe (new): S-1 self-reference, explicit basis, and built-in templates. */
import { it } from 'vitest';
import { C, calculate, newFormulation, newLine } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
import * as T from '../src/engine/templates';
const lib = builtinLibrary(); const b = (id: string) => structuredClone(lib.find((c) => c.id === 'builtin_' + id)!);
it('S-1 extras', () => {
  const f: any = newFormulation('x', 'epoxy_amine');
  f.lines = [newLine(b('dgeba')), newLine(b('ipda')), newLine(b('fumed_silica'), 'filler')];
  f.constraints = [C.fixedMass(f.lines[0].id, 100), C.phr(f.lines[1].id, 24), C.phr(f.lines[2].id, 10)];
  f.resinLineIds = [f.lines[0].id, f.lines[1].id];
  const r: any = calculate(f);
  console.log('RQS1|self-referential basis (IPDA in basis, IPDA phr)|', r.solve.status, r.solve.masses?.map((m: number) => m.toFixed(3)), r.solve.diagnostics.filter((d: any) => d.severity === 'error').map((d: any) => d.code).join(','));
  const g: any = newFormulation('y', 'none');
  g.lines = [newLine(b('dgeba'), 'polymer'), newLine(b('fumed_silica'), 'filler')];
  g.constraints = [C.fixedMass(g.lines[0].id, 100), C.phr(g.lines[1].id, 10)];
  const q: any = calculate(g);
  console.log('RQS1|non-reactive polymer basis, no explicit selection|', q.solve.status, q.solve.masses?.map((m: number) => m.toFixed(3)), q.solve.diagnostics.filter((d: any) => d.severity === 'error').map((d: any) => d.code).join(','));
  const list: any[] = (T as any).TEMPLATES ?? (T as any).templates ?? [];
  for (const t of list) { try { const fm = t.build ? t.build(lib) : t.create?.(lib); const rr: any = calculate(fm); console.log('RQS1|template', t.id ?? t.name, rr.solve.status, rr.solve.diagnostics.filter((d: any) => d.severity === 'error').map((d: any) => d.code).join(',')); } catch (e: any) { console.log('RQS1|template', t.id ?? t.name, 'ERR', e.message.slice(0, 80)); } }
});
