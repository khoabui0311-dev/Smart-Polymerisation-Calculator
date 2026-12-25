import { describe,it,expect } from 'vitest';
import { calculate,C,newFormulation,newLine,type Chemical } from '../src/engine';

const chem=(id:string,extra:Partial<Chemical>):Chemical=>({id,name:id,kind:'small_molecule',category:'monomer',groups:[],revision:1,createdAt:'2026-01-01',updatedAt:'2026-01-01',...extra});
const deta=()=>chem('DETA',{mw:103.17,groups:[{group:'amine_primary',count:2},{group:'amine_secondary',count:1}]});
function fixture(model:string,group:string,amine=deta()){
  const f=newFormulation('Amine site count',model);
  f.lines=[newLine(chem('Partner',{mw:100,groups:[{group,count:1}]})),newLine(amine)];
  f.constraints=[C.fixedMass(f.lines[1].id,10.317),C.stoich(f.reactions[0].id,'B',1)];
  return f;
}
describe('Reaction-specific amine functionality',()=>{
  it.each([
    ['epoxy_amine','epoxide',5],
    ['amine_acrylate','acrylate',5],
    ['isocyanate_amine','isocyanate',3],
    ['polyamidation','carboxylic_acid',3],
    ['vinylogous_urethane','acetoacetate',2],
    ['imine','aldehyde',2],
    ['nipu','cyclic_carbonate',2],
    ['nipu_mixed_amine','cyclic_carbonate',3],
  ] as const)('%s uses %s and %s sites per DETA molecule',(model,group,sites)=>{
    const f=fixture(model,group);
    const r=calculate(f);
    expect(r.solve.status).toBe('solved');
    expect(r.solve.masses![0]).toBeCloseTo(sites*10,8);
    expect(r.evaluation!.reactions[f.reactions[0].id].eqB).toBeCloseTo(sites*0.1,8);
    expect(r.ledger?.rows.find(x=>x.group==='amine_primary')?.initial).toBeCloseTo(0.2,8);
    expect(r.ledger?.rows.find(x=>x.group==='amine_secondary')?.initial).toBeCloseTo(0.1,8);
  });
  it('uses one group per secondary amine in mixed NIPU and excludes it in legacy NIPU',()=>{
    const sec=chem('Secondary diamine',{mw:144,groups:[{group:'amine_secondary',count:2}]});
    expect(calculate(fixture('nipu','cyclic_carbonate',sec)).solve.status).not.toBe('solved');
    const f=fixture('nipu_mixed_amine','cyclic_carbonate',sec);
    const r=calculate(f);
    expect(r.solve.status).toBe('solved');
    expect(r.solve.masses![0]).toBeCloseTo(10.317/144*2*100,8);
  });
  it('does not use N–H equivalent weight as amine-group equivalent weight in mixed NIPU',()=>{
    const hardener=chem('Unknown amine distribution',{kind:'mixture',ahew:50});
    expect(calculate(fixture('nipu_mixed_amine','cyclic_carbonate',hardener)).solve.status).not.toBe('solved');
    const r=calculate(fixture('epoxy_amine','epoxide',hardener));
    expect(r.solve.status).toBe('solved');
    expect(r.solve.masses![0]).toBeCloseTo(10.317/50*100,8);
  });
});
