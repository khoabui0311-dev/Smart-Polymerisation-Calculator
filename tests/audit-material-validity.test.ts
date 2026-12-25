import { describe,it,expect } from 'vitest';
import { C,calculate } from '../src/engine';
import { add,chem,form } from './helpers';

describe('S-3/S-4/A-1: physical property and AHEW validation',()=>{
  it.each([{purity:150},{solidsContent:150},{degreeOfFunctionalization:150},{degreeOfFunctionalization:-1},{ahew:0},{groups:[{group:'epoxide',count:2,ew:0}]}])('rejects invalid properties %j even if mass is fixed',props=>{
    const f=form(),l=add(f,chem('Material',props),'additive');
    f.constraints=[C.fixedMass(l.id,10)];
    const s=calculate(f).solve;
    expect(s.status).toBe('invalid');
    expect(s.diagnostics.some(d=>d.code==='invalid-material-property')).toBe(true);
  });
  it('accepts zero degree of functionalization as an explicitly unfunctionalized material',()=>{
    const f=form(),l=add(f,chem('Material',{degreeOfFunctionalization:0}),'additive');
    f.constraints=[C.fixedMass(l.id,10)];
    expect(calculate(f).solve.status).toBe('solved');
  });
  function epoxy(ahew:number,counts=true){
    const f=form('epoxy_amine');
    const resin=add(f,chem('DGEBA',{mw:340.42,groups:[{group:'epoxide',count:2}]}));
    const amine=add(f,chem('DETA',{mw:103.17,ahew,groups:counts?[{group:'amine_primary',count:2},{group:'amine_secondary',count:1}]:[]}));
    f.constraints=[C.fixedMass(amine.id,10),C.stoich(f.reactions[0].id,'B',1)];
    return {f,resin};
  }
  it('warns for inconsistent AHEW while identifying the measured as-supplied basis used',()=>{
    const r=calculate(epoxy(30).f);
    expect(r.solve.status).toBe('solved');
    expect(r.solve.masses![0]).toBeCloseTo(10/30*340.42/2,8);
    expect(r.diagnostics.some(d=>d.message.includes('AHEW 30')&&d.message.includes('takes precedence'))).toBe(true);
  });
  it('does not warn for consistent AHEW or unknown group distribution',()=>{
    for(const f of [epoxy(103.17/5).f,epoxy(30,false).f]){
      const r=calculate(f);expect(r.solve.status).toBe('solved');
      expect(r.diagnostics.some(d=>d.message.includes('differs by more than 5%'))).toBe(false);
    }
  });
});
