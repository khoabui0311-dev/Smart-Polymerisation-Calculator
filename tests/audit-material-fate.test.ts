import { describe,it,expect } from 'vitest';
import { C,calculate } from '../src/engine';
import { add,chem,form } from './helpers';

describe('M-1: processing fate is not volatility',()=>{
  function fixture(){
    const f=form();
    add(f,chem('Matrix',{category:'polymer',density:1}), 'polymer');
    const medium=add(f,chem('Ionic liquid',{category:'solvent',volatile:false,density:1.2}), 'solvent');
    f.constraints=[C.fixedMass(f.lines[0].id,3),C.fixedMass(medium.id,7)];
    return {f,medium};
  }
  it('refuses to infer evaporation or a solid phase from nonvolatile solvent',()=>{
    for(const role of ['solvent','additive'] as const){
      const {f,medium}=fixture();medium.role=role;
      const r=calculate(f);
      expect(r.solve.status).not.toBe('solved');
      expect(r.diagnostics.some(d=>d.code==='nonvolatile-medium-fate')).toBe(true);
    }
  });
  it('retains the ionic liquid separately from the solid matrix',()=>{
    const {f,medium}=fixture();medium.processingFate='retained_liquid';
    const r=calculate(f);expect(r.solve.status).toBe('solved');
    expect(r.evaluation!.totals).toMatchObject({solids:3,solvent:0,retainedLiquid:7,removedNonvolatile:0,retained:10});
    expect(r.evaluation!.massBalance.ok).toBe(true);
  });
  it('does not count removed NaCl porogen as solvent or VOC',()=>{
    const {f,medium}=fixture();medium.role='additive';
    medium.chemical={...medium.chemical,name:'NaCl',category:'additive',volatile:false,density:2.16};
    medium.processingFate='removed';
    const r=calculate(f);expect(r.solve.status).toBe('solved');
    expect(r.evaluation!.totals).toMatchObject({solids:3,solvent:0,retainedLiquid:0,removedNonvolatile:7,retained:3});
    expect(r.evaluation!.massBalance.ok).toBe(true);
    expect(r.composition!.flatMap(s=>s.items).find(i=>i.key==='volatile')).toBeUndefined();
  });
  it('separates removed nonvolatile mass and volatile carrier in mixed processing',()=>{
    const {f,medium}=fixture();medium.processingFate='removed';
    const solvent=add(f,chem('Volatile solvent',{category:'solvent',volatile:true,density:1}),'solvent');
    f.constraints.push(C.fixedMass(solvent.id,2));
    const r=calculate(f);expect(r.solve.status).toBe('solved');
    expect(r.evaluation!.totals).toMatchObject({solids:3,solvent:2,removedNonvolatile:7,retained:3});
    expect(r.evaluation!.massBalance.ok).toBe(true);
    expect(r.composition!.flatMap(s=>s.items).find(i=>i.key==='volatile')?.value).toBeCloseTo(2000/(3+7/1.2+2),9);
  });
});
