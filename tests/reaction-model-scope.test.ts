import { describe,it,expect } from 'vitest';
import { calculate,C,newFormulation,newLine,type Chemical } from '../src/engine';

const chem=(id:string,group:string,count:number,mw:number):Chemical=>({
  id,name:id,kind:'small_molecule',category:'monomer',mw,groups:[{group,count}],
  revision:1,createdAt:'2026-01-01',updatedAt:'2026-01-01'
});
function fixture(group:string,model='thiol_ene'){
  const f=newFormulation('Scope check',model);
  f.lines=[newLine(chem('Ene',group,2,200)),newLine(chem('Trithiol','thiol',3,300))];
  f.constraints=[C.fixedMass(f.lines[0].id,10),C.fixedMass(f.lines[1].id,10)];
  f.reactions[0].conversion=0.9;
  return f;
}
describe('Reaction prediction applicability',()=>{
  it.each(['acrylate','methacrylate','vinyl'])('keeps feed stoichiometry but withholds mixed-mode radical predictions: %s',group=>{
    const r=calculate(fixture(group));
    expect(r.solve.status).toBe('solved');
    const a=r.reactions![0];
    const items=a.sections.flatMap(s=>s.items);
    expect(items.find(x=>x.key==='ratio')?.value).toBeCloseTo(1);
    expect(items.find(x=>x.key==='network')?.kind).toBe('unknown');
    expect(items.some(x=>x.kind==='theoretical')).toBe(false);
    expect(a.gelCurve).toBeUndefined();
    expect(r.ledger?.rows).toHaveLength(0);
    expect(r.ledger?.notes.join(' ')).toMatch(/withheld/);
  });
  it('retains the ideal step-growth result for declared non-homopolymerizable allyl ene',()=>{
    const r=calculate(fixture('allyl'));
    expect(r.reactions![0].sections.flatMap(s=>s.items).find(x=>x.key==='pAc')?.value).toBeCloseTo(1/Math.sqrt(2));
    expect(r.reactions![0].gelCurve?.length).toBeGreaterThan(0);
  });
  it('does not impose a radical mixed-mode guard on catalytic thiol-Michael',()=>{
    const r=calculate(fixture('acrylate','thiol_michael'));
    expect(r.reactions![0].sections.flatMap(s=>s.items).find(x=>x.key==='pAc')?.value).toBeCloseTo(1/Math.sqrt(2));
  });
});
