/** Requalification probe (new): identical random generator to wp1-solver; records status per case for cross-commit diff. */
import { it } from 'vitest';
import fs from 'node:fs';
import { C, newFormulation, newLine, solveFormulation } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
import { compileConstraints } from '../src/engine/solver';
const lib = builtinLibrary();
const chem = (id: string, patch: object = {}) => ({ ...structuredClone(lib.find((c) => c.id === 'builtin_' + id)!), ...patch });
it('random status map', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const out: any[] = [];
  for (let t = 0; t < 3000; t++) {
    const f = newFormulation('r', 'epoxy_amine');
    const rid = f.reactions[0].id;
    const ids = ['dgeba', 'ipda', 'dgeba', 'ipda'].slice(0, 2 + Math.floor(rnd() * 3));
    f.lines = ids.map((id) => newLine(chem(id, rnd() < 0.3 ? { purity: 80 + 20 * rnd() } : {})));
    const L = f.lines;
    const pick = () => L[Math.floor(rnd() * L.length)].id;
    const k = L.length + Math.floor(rnd() * 3) - 1;
    for (let i = 0; i < k; i++) {
      const v = 10 ** (rnd() * 8 - 4);
      const kind = Math.floor(rnd() * 6);
      f.constraints.push(kind === 0 ? C.batch('total', v) : kind === 1 ? C.fixedMass(pick(), v) : kind === 2 ? C.wtPercent(pick(), 'total', 100 * rnd()) : kind === 3 ? C.stoich(rid, 'B', 0.5 + rnd()) : kind === 4 ? C.molarRatio(pick(), pick(), 1, 0.1 + 3 * rnd()) : C.ratio(C.line(pick()), 'mass', C.line(pick()), 'mass', 0.01 + 5 * rnd()));
    }
    const s: any = solveFormulation(f); if (t === 290) { console.log('CASE', JSON.stringify(f.constraints.map((c: any) => ({ ...c, id: undefined }))).replace(new RegExp(L[0].id,'g'),'L0').replace(new RegExp(L[1].id,'g'),'L1').replace(new RegExp(L[2]?.id ?? 'zz','g'),'L2'), 'chems', L.map((l: any) => l.chemical.id + '/' + l.chemical.purity)); console.log('NEW', s.status, JSON.stringify(s.masses), JSON.stringify(s.diagnostics.map((d: any) => d.code + ':' + d.message))); }
    let res: number | undefined;
    if (s.masses) { const { rows } = compileConstraints(f, s.coefficients); res = Math.max(...rows.map((r: any) => { const lhs = r.coeffs.reduce((a: number, c: number, j: number) => a + c * s.masses[j], 0); const sc = Math.max(Math.abs(r.rhs), ...r.coeffs.map((c: number, j: number) => Math.abs(c * s.masses[j])), 1e-300); return Math.abs(lhs - r.rhs) / sc; })); }
    out.push({ t, status: s.status, masses: s.masses?.map((m: number) => +m.toPrecision(8)), res, cons: f.constraints.map((c: any) => [c.type, c.num?.kind ?? c.target?.kind, +Number(c.value).toPrecision(6)]), diag: s.diagnostics.filter((d: any) => d.severity === 'error').map((d: any) => d.code + ': ' + d.message.slice(0, 160)) });
  }
  fs.writeFileSync(process.env.OUT!, JSON.stringify(out));
});
