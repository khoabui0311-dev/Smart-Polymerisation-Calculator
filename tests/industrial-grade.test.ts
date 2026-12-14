import { describe, expect, it } from 'vitest';
import { calculate, newFormulation, newLine, C, industrial, defaultRoleFor, type Chemical } from '../src/engine';

const chem = (name: string, extra: Partial<Chemical>): Chemical => ({
  id: name, name, kind: 'mixture', category: 'oligomer', groups: [],
  createdAt: '2026-01-01', updatedAt: '2026-01-01', revision: 1, ...extra
});
describe('Industrial materials without molecular structure', () => {
  it('solves epoxy/AHEW-only hardener without fabricating moles or gel points', () => {
    const f = newFormulation('Industrial epoxy', 'epoxy_amine');
    f.lines = [
      newLine(chem('Epoxy 190', {groups:[{group:'epoxide',ew:190}]})),
      newLine(chem('Hardener 50', {category:'polymer',ahew:50}))
    ];
    f.constraints = [C.batch('total',100), C.stoich(f.reactions[0].id,'B',1)];
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    expect(r.solve.masses![0]).toBeCloseTo(100*190/240,6);
    expect(r.solve.masses![1]).toBeCloseTo(100*50/240,6);
    expect(r.evaluation!.lines[1].moles).toBeUndefined();
    const items = r.reactions![0].sections.flatMap(s=>s.items);
    expect(items.filter(x=>['pAc','pBc','carGel'].includes(x.key)&&x.value!==undefined)).toHaveLength(0);
    expect(defaultRoleFor(f.lines[1].chemical)).toBe('reactive');
  });
  it('does not interpret AHEW alone as NH2 content in vinylogous urethane', () => {
    const f = newFormulation('Unknown NH2', 'vinylogous_urethane');
    f.lines = [newLine(chem('AcAc', {groups:[{group:'acetoacetate',ew:115}]})),newLine(chem('Hardener', {ahew:50}))];
    f.constraints = [C.batch('total',100),C.stoich(f.reactions[0].id,'B',1)];
    expect(calculate(f).solve.status).not.toBe('solved');
  });
  it('converts supplier titration values to equivalent weights', () => {
    expect(industrial.ewFromKohValue(112)).toBeCloseTo(500.892857,6);
    expect(industrial.ewFromKohValue(56.1)).toBeCloseTo(1000,6);
    expect(industrial.ewFromNcoPercent(21)).toBeCloseTo(200.095238,6);
  });
  it('does not apply purity or solids content twice to an as-supplied EEW', () => {
    const f = newFormulation('As supplied','epoxy_amine');
    f.lines = [newLine(chem('Resin dispersion',{groups:[{group:'epoxide',ew:190,ewBasis:'as_supplied'}],solidsContent:80,purity:90})),newLine(chem('Hardener',{ahew:50}))];
    f.constraints = [C.batch('total',100),C.stoich(f.reactions[0].id,'B',1)];
    const r = calculate(f);
    expect(r.solve.status).toBe('solved');
    expect(r.solve.masses![0]).toBeCloseTo(100*190/240,6);
  });
});
