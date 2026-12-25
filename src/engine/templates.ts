import type { Chemical, Formulation } from './types';
import { C, newFormulation, newLine, newReactionSystem } from './index';

export interface Template {
  id: string;
  title: string;
  description: string;
  build: (lib: Chemical[]) => Formulation;
}

const pick = (lib: Chemical[], abbrOrId: string) => {
  const c = lib.find((x) => x.abbreviation === abbrOrId || x.id === `builtin_${abbrOrId}` || x.name === abbrOrId);
  if (!c) throw new Error(`Template chemical "${abbrOrId}" not found in library`);
  return c;
};

export const TEMPLATES: Template[] = [
  {
    id: 'thiol_acrylate_inverse',
    title: 'Thiol–acrylate inverse design',
    description: '5.00 g reactive; SH : acrylate = 1.03; dithiol : trithiol = 6 : 1; BDDA 50 mol% of diacrylates; photoinitiator 1 wt% relative to reactive.',
    build: (lib) => {
      const f = newFormulation('Thiol–acrylate network (inverse design)', 'thiol_michael');
      f.sampleId = 'TA-01';
      const d = newLine(pick(lib, 'EDDET'));
      const t = newLine(pick(lib, 'TMPMP'));
      const b = newLine(pick(lib, 'BDDA'));
      const p = newLine(pick(lib, 'PEGDA-700'));
      const pi = newLine(pick(lib, 'DMPA'));
      f.lines.push(d, t, b, p, pi);
      const rx = f.reactions[0].id;
      f.constraints.push(
        C.batch('reactive', 5),
        C.stoich(rx, 'B', 1.03),
        C.molarRatio(d.id, t.id, 6, 1),
        C.molPercentOf(b.id, [b.id, p.id], 50),
        C.wtPercent(pi.id, 'reactive', 1),
      );
      return f;
    },
  },
  {
    id: 'vu_vitrimer',
    title: 'Vinylogous urethane vitrimer',
    description: 'TMP tris(acetoacetate) + MXDA/TREN, 5 % amine excess, 3 g reactive. Shows reaction-dependent functionality of TREN and water release.',
    build: (lib) => {
      const f = newFormulation('VU vitrimer (TMP-AcAc / MXDA / TREN)', 'vinylogous_urethane');
      f.sampleId = 'VU-01';
      const a = newLine(pick(lib, 'TMP-AcAc'));
      const m = newLine(pick(lib, 'MXDA'));
      const t = newLine(pick(lib, 'TREN'));
      f.lines.push(a, m, t);
      const rx = f.reactions[0];
      f.constraints.push(C.batch('reactive', 3), C.stoich(rx.id, 'B', 1.05), C.ratio(C.line(t.id), 'eq', C.side(rx.id, 'B'), 'eq', 30, 'percent', { ownerLineId: t.id }));
      return f;
    },
  },
  {
    id: 'epoxy_amine',
    title: 'Epoxy–amine, off-stoichiometric',
    description: 'DGEBA 10.00 g with IPDA at N–H : epoxide = 0.90, accelerated with 1 phr DBU.',
    build: (lib) => {
      const f = newFormulation('Epoxy–IPDA, N–H/epoxide 0.90', 'epoxy_amine');
      const e = newLine(pick(lib, 'DGEBA'));
      const i = newLine(pick(lib, 'IPDA'));
      const c = newLine(pick(lib, 'DBU'));
      f.lines.push(e, i, c);
      f.resinLineIds = [e.id]; // 1 phr DBU per 100 parts epoxy resin, not epoxy + hardener.
      f.constraints.push(C.fixedMass(e.id, 10), C.stoich(f.reactions[0].id, 'B', 0.9), C.phr(c.id, 1));
      return f;
    },
  },
  {
    id: 'raft',
    title: 'RAFT polymerization of MMA',
    description: '[MMA] : [CPDB] : [AIBN] = 200 : 1 : 0.2 in toluene at 50 wt% monomer, 5 g MMA.',
    build: (lib) => {
      const f = newFormulation('RAFT PMMA, DP 200', 'raft');
      const m = newLine(pick(lib, 'MMA'));
      const c = newLine(pick(lib, 'CPDB'));
      const i = newLine(pick(lib, 'AIBN'));
      const s = newLine(pick(lib, 'Toluene'));
      f.lines.push(m, c, i, s);
      f.constraints.push(C.fixedMass(m.id, 5), C.molarRatio(m.id, c.id, 200, 1), C.molarRatio(i.id, c.id, 0.2, 1), C.ratio(C.line(m.id), 'mass', C.basis('total'), 'mass', 50, 'percent', { ownerLineId: s.id }));
      f.reactions[0].conversion = 0.6;
      return f;
    },
  },
  {
    id: 'rubber',
    title: 'Rubber compound (phr)',
    description: 'Two base rubbers (70/30) defining 100 phr, 40 phr filler, 5 phr ZnO; 150 g batch.',
    build: (lib) => {
      const f = newFormulation('Rubber compound', 'none');
      const mk = (name: string, category: Chemical['category']): Chemical => ({ id: `tmpl_${name}`, name, kind: 'polymer', category, groups: [], createdAt: '', updatedAt: '', revision: 1, propertySource: 'Template placeholder — enter your grade.' });
      const r1 = newLine(mk('Base rubber 1', 'polymer'), 'polymer');
      const r2 = newLine(mk('Base rubber 2', 'polymer'), 'polymer');
      const fil = newLine(pick(lib, 'Fumed silica (hydrophilic)'), 'filler');
      const zn = newLine(mk('Zinc oxide', 'additive'), 'additive');
      f.lines.push(r1, r2, fil, zn);
      f.constraints.push(C.batch('total', 150), C.ratio(C.line(r1.id), 'mass', C.basis('resin'), 'mass', 70, 'percent', { ownerLineId: r1.id }), C.phr(fil.id, 40), C.phr(zn.id, 5));
      return f;
    },
  },
  {
    id: 'ipn',
    title: 'IPN: thiol–acrylate + VU networks',
    description: 'Two reaction subsystems; 80 : 20 network ratio on a retained dry-mass basis (water removed at complete AcAc conversion, stated).',
    build: (lib) => {
      const f = newFormulation('IPN 80/20 thiol–acrylate / VU', 'thiol_michael');
      f.reactions[0].name = 'Thiol–acrylate network';
      const r2 = newReactionSystem('vinylogous_urethane', 'VU network', 1);
      r2.byproductExtent = 1;
      f.reactions.push(r2);
      const th = newLine(pick(lib, 'PETMP'));
      const ac = newLine(pick(lib, 'HDDA'));
      const aa = newLine(pick(lib, 'TMP-AcAc'));
      const am = newLine(pick(lib, 'MXDA'));
      aa.reactionIds = [r2.id];
      am.reactionIds = [r2.id];
      const pi = newLine(pick(lib, 'DMPA'));
      f.lines.push(th, ac, aa, am, pi);
      f.constraints.push(
        C.value(C.basis('retained'), 'mass', 10),
        C.stoich(f.reactions[0].id, 'B', 1),
        C.stoich(r2.id, 'B', 1.1),
        C.ratio(C.reaction(f.reactions[0].id), 'retainedMass', C.basis('retained'), 'retainedMass', 80, 'percent'),
        C.wtPercent(pi.id, 'reactive', 1),
      );
      return f;
    },
  },
];
