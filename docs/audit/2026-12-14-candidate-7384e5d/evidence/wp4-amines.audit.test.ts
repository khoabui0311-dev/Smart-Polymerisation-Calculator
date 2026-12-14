/** INDEPENDENT AUDIT — WP4 mandatory primary/secondary amine investigation (DETA, TREN). */
import { it } from 'vitest';
import { C, calculate, newFormulation, newLine } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
const AW: Record<string, number> = { C: 12.011, H: 1.008, N: 14.007, O: 15.999, Cl: 35.45 };
const M = (f: string) => [...f.matchAll(/([A-Z][a-z]?)(\d*)/g)].reduce((s, [, el, n]) => s + AW[el] * (n ? +n : 1), 0);
const lib = builtinLibrary();
const b = (id: string) => structuredClone(lib.find((c) => c.id === 'builtin_' + id)!);
const custom = (id: string, formula: string, groups: any[], extra: object = {}) => ({ ...b('bdo'), id: 'audit_' + id, name: id, abbreviation: id, cas: undefined, formula, mw: M(formula), groups, ...extra });
const DETA = custom('DETA', 'C4H13N3', [{ group: 'amine_primary', count: 2 }, { group: 'amine_secondary', count: 1 }]);
const TREN = b('tren');
const partners: Record<string, [any, number, string]> = {
  // reaction: [partner, partner sites per molecule, formula]
  epoxy_amine: [b('dgeba'), 2, 'C21H24O4'],
  isocyanate_amine: [b('hdi'), 2, 'C8H12N2O2'],
  amine_acrylate: [b('hdda'), 2, 'C12H18O4'],
  nipu: [custom('BCC', 'C10H14O7', [{ group: 'cyclic_carbonate', count: 2 }]), 2, 'C10H14O7'],
  nipu_mixed_amine: [custom('BCC', 'C10H14O7', [{ group: 'cyclic_carbonate', count: 2 }]), 2, 'C10H14O7'],
  imine: [custom('TPA', 'C8H6O2', [{ group: 'aldehyde', count: 2 }]), 2, 'C8H6O2'],
  polyamidation: [b('adipic'), 2, 'C6H10O4'],
  vinylogous_urethane: [b('tmp_acac'), 3, ''],
  acyl_chloride_amine: [custom('TPC', 'C8H4Cl2O2', [{ group: 'acyl_chloride', count: 2 }]), 2, 'C8H4Cl2O2'],
};
const expectF: Record<string, Record<string, number>> = {
  DETA: { epoxy_amine: 5, isocyanate_amine: 3, amine_acrylate: 5, nipu: 2, nipu_mixed_amine: 3, imine: 2, polyamidation: 3, vinylogous_urethane: 2, acyl_chloride_amine: 3 },
  TREN: { epoxy_amine: 6, isocyanate_amine: 3, amine_acrylate: 6, nipu: 3, nipu_mixed_amine: 3, imine: 3, polyamidation: 3, vinylogous_urethane: 3, acyl_chloride_amine: 3 },
};
function item(r: any, key: string) { for (const s of r.reactions?.[0]?.sections ?? []) for (const i of s.items) if (i.key === key) return i.value !== undefined ? +i.value.toFixed(4) : i.text; }
it('DETA/TREN across amine chemistries', () => {
  for (const [name, amine, af] of [['DETA', DETA, 'C4H13N3'], ['TREN', TREN, 'C6H18N4']] as const) {
    for (const [rx, [partner, fP]] of Object.entries(partners)) {
      const f = newFormulation('x', rx);
      const rid = f.reactions[0].id;
      f.lines = [newLine(structuredClone(partner)), newLine(structuredClone(amine))];
      f.constraints = [C.fixedMass(f.lines[1].id, 10), C.stoich(rid, 'B', 1)];
      const r: any = calculate(f);
      const fE = expectF[name][rx];
      const Mp = partner.mw;
      const expPartner = (10 / M(af)) * fE / fP * Mp;
      const got = r.solve.masses?.[0];
      const fsExp = fE > 2 || fP > 2 ? 1 / Math.sqrt((fE - 1) * (fP - 1)) : NaN;
      console.log(`AMINE|${name}|${rx}|${r.solve.status}|f_exp=${fE}|partner_g got=${got?.toFixed(4)} exp=${expPartner.toFixed(4)} rel=${got ? ((got - expPartner) / expPartner).toExponential(1) : '-'}|FS got=${item(r, 'pAc') ?? item(r, 'fsGel')} car=${item(r,'carGel')} exp=${fsExp.toFixed(4)}|errs=${r.solve.diagnostics.filter((d: any) => d.severity !== 'info').map((d: any) => d.code).join(',')}`);
    }
  }
});
it('AHEW-only amine (no NH2/NH distribution) in reactions that count groups', () => {
  for (const rx of ['epoxy_amine', 'isocyanate_amine', 'imine', 'nipu', 'amine_acrylate']) {
    const f = newFormulation('x', rx);
    const rid = f.reactions[0].id;
    f.lines = [newLine(structuredClone(partners[rx][0])), newLine({ ...structuredClone(DETA), groups: [], ahew: 20.6 })];
    f.constraints = [C.fixedMass(f.lines[1].id, 10), C.stoich(rid, 'B', 1)];
    const r: any = calculate(f);
    console.log(`AHEWONLY|${rx}|${r.solve.status}|${r.solve.masses?.map((x: number) => x.toFixed(3))}|${r.solve.diagnostics.filter((d: any) => d.severity !== 'info').map((d: any) => d.code + ':' + d.message.slice(0, 90)).join(' || ')}`);
  }
  // AHEW conflicting with group distribution (DETA true AHEW = 20.6; user enters 30)
  const f = newFormulation('x', 'epoxy_amine');
  f.lines = [newLine(b('dgeba')), newLine({ ...structuredClone(DETA), ahew: 30 })];
  f.constraints = [C.fixedMass(f.lines[1].id, 10), C.stoich(f.reactions[0].id, 'B', 1)];
  const r: any = calculate(f);
  console.log(`AHEWCONFLICT|${r.solve.status}|${r.solve.masses?.map((x: number) => x.toFixed(3))}|FS=${item(r, 'fsGel')}|${r.solve.diagnostics.filter((d: any) => d.severity !== 'info').map((d: any) => d.code).join(',')}`);
});
