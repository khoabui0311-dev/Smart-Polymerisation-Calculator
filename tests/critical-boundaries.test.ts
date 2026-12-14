import { describe,it,expect } from 'vitest';
import { calculate,C,newFormulation,newLine,type Chemical } from '../src/engine';
import { networkSummary } from '../src/ui/networkSummary';
const chem=(id:string,group:string,count:number,mw:number):Chemical=>({id,name:id,kind:'small_molecule',category:'monomer',mw,groups:[{group,count}],revision:1,createdAt:'2026-01-01',updatedAt:'2026-01-01'});
const item=(r:ReturnType<typeof calculate>,key:string)=>r.reactions![0].sections.flatMap(s=>s.items).find(x=>x.key===key);
function fixture(model='thiol_michael',a='acrylate',b='thiol',fa=2,fb=3){
  const f=newFormulation('Critical threshold reference',model);
  f.lines=[newLine(chem('A',a,fa,fa*100)),newLine(chem('B',b,fb,fb*100))];
  f.constraints=[C.batch('total',20),C.stoich(f.reactions[0].id,'B',1)];
  return f;
}
describe('Numerical and model-scope hardening',()=>{
  it('distinguishes the ideal critical threshold from finite post-gel properties',()=>{
    const f=fixture();f.reactions[0].conversion=1/Math.sqrt(2);
    const r=calculate(f);
    expect(item(r,'p_gel')?.text).toMatch(/At the ideal gel threshold/);
    expect(item(r,'p_nu')).toBeUndefined();
    expect(item(r,'p_Mc')).toBeUndefined();
    const n=networkSummary(r.reactions![0],f.reactions[0]);
    expect(n.strand).toBeUndefined();expect(n.mc).toBeUndefined();
  });
  it('does not report a post-gel network or a finite Mn for ideal A2+B2 at exactly full conversion',()=>{
    const f=fixture('thiol_michael','acrylate','thiol',2,2);
    f.reactions[0].conversion=1;
    const r=calculate(f);
    expect(item(r,'fsGel')?.text).toMatch(/No gelation/);
    expect(item(r,'p_gel')).toBeUndefined();
    expect(item(r,'p_nu')).toBeUndefined();
    expect(item(r,'p_Mn')).toBeUndefined();
    expect(item(r,'p_Xn')?.kind).toBe('unknown');
  });
  it('removes all tagged gel-state/network items from stoichiometry-only epoxy–anhydride analysis',()=>{
    const f=fixture('epoxy_anhydride','epoxide','anhydride',2,3);
    f.reactions[0].conversion=.9;const r=calculate(f);
    expect(r.solve.status).toBe('solved');
    for(const key of ['p_gel','full_gel','p_nu','full_nu','p_real','full_real','pAc','pBc','p_Xn','full_Xn'])expect(item(r,key)).toBeUndefined();
    expect(item(r,'p_pA')?.value).toBeCloseTo(.9);
    expect(item(r,'network')?.kind).toBe('unknown');
  });
  it('counts multifunctional AB molecules once, and withholds unsupported branched AB pre-gel statistics',()=>{
    const f=fixture();const ab=chem('AB','acrylate',2,300);ab.groups.push({group:'thiol',count:1});
    f.lines.push(newLine(ab));
    f.constraints=f.lines.map(l=>C.fixedMass(l.id,1));
    f.reactions[0].conversion=.7;const r=calculate(f);
    // Trithiol + A2B1: 1/300 mol each; 3 g reacting mass.
    expect(item(r,'xlConc')?.value).toBeCloseTo((2/300)/3*1000,9);
    expect(item(r,'p_Xn')?.kind).toBe('unknown');
    expect(item(r,'pAc')).toBeUndefined();
  });
  it('withholds finite self-condensation network properties at the critical threshold',()=>{
    const f=newFormulation('Silanol threshold','silanol_condensation');
    f.lines=[newLine(chem('A','silanol',3,150))];f.constraints=[C.fixedMass(f.lines[0].id,15)];
    f.reactions[0].conversion=.5;const r=calculate(f);
    expect(item(r,'state')?.text).toMatch(/At the ideal gel threshold/);
    expect(item(r,'nu')).toBeUndefined();
    expect(item(r,'Mc')).toBeUndefined();
  });
});
