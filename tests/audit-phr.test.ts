import { describe,it,expect } from 'vitest';
import { C,calculate } from '../src/engine';
import { add,chem,form } from './helpers';

describe('S-1: explicit reactive phr basis',()=>{
  function epoxy(){
    const f=form('epoxy_amine');
    const resin=add(f,chem('DGEBA',{mw:340,groups:[{group:'epoxide',count:2}]}),'reactive');
    const hardener=add(f,chem('IPDA',{mw:170,groups:[{group:'amine_primary',count:2}]}),'reactive');
    const additive=add(f,chem('Additive'),'additive');
    f.constraints=[C.fixedMass(resin.id,100),C.phr(hardener.id,24),C.phr(additive.id,10)];
    return {f,resin,hardener};
  }
  it('blocks unconfirmed basis rather than silently counting hardener',()=>{
    const {f}=epoxy();const s=calculate(f).solve;
    expect(s.status).not.toBe('solved');
    expect(s.diagnostics.some(d=>d.code==='phr-basis-unconfirmed')).toBe(true);
  });
  it('uses explicit DGEBA reference: 100/24/10 g',()=>{
    const {f,resin}=epoxy();f.resinLineIds=[resin.id];
    const s=calculate(f).solve;expect(s.status).toBe('solved');
    expect(s.masses).toEqual([100,24,10]);
  });
  it('refuses self-referential phr even when explicitly selected',()=>{
    const {f,resin,hardener}=epoxy();f.resinLineIds=[resin.id,hardener.id];
    const s=calculate(f).solve;expect(s.status).not.toBe('solved');
    expect(s.diagnostics.some(d=>d.code==='phr-overlap')).toBe(true);
  });
});
