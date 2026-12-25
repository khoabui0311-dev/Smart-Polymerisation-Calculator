import { describe,it,expect } from 'vitest';
import { calculate,C,newFormulation,newLine,type Chemical } from '../src/engine';
import { networkSummary } from '../src/ui/networkSummary';

const chem=(id:string,group:string,count:number,mw:number):Chemical=>({id,name:id,kind:'small_molecule',category:'monomer',mw,groups:[{group,count}],revision:1,createdAt:'2026-01-01',updatedAt:'2026-01-01'});
function fixture(model='thiol_michael',ene='acrylate'){
  const f=newFormulation('Network highlights',model);
  f.lines=[newLine(chem('A',ene,2,200)),newLine(chem('B','thiol',3,300))];
  f.constraints=[C.batch('total',20),C.stoich(f.reactions[0].id,'B',1)];
  return f;
}
const summary=(f:ReturnType<typeof fixture>)=>networkSummary(calculate(f).reactions![0],f.reactions[0]);
describe('Network highlights select the same conversion state',()=>{
  it('uses the labelled theoretical full-conversion limit when no step conversion is entered',()=>{
    const f=fixture(), n=summary(f);
    expect(n.conversionText).toMatch(/Theoretical limit/);
    expect(n.strand?.key).toBe('full_nu');
    expect(n.mc?.value).toBeCloseTo(1000/n.strand!.value!,8);
    expect(n.junction?.value).toBeGreaterThan(0);
  });
  it('uses the stated post-gel state instead of the full-cure limit',()=>{
    const f=fixture(), full=summary(f);
    f.reactions[0].conversion=0.9;
    const n=summary(f);
    expect(n.strand?.key).toBe('p_nu');
    expect(n.conversionText).toMatch(/0\.9000/);
    expect(n.strand!.value!).toBeLessThan(full.strand!.value!);
    expect(n.mc!.value!).toBeGreaterThan(full.mc!.value!);
    expect(n.mc!.value!).toBeCloseTo(1000/n.strand!.value!,8);
  });
  it.each([0,0.5,1.1])('does not silently fall back to full conversion for pre-gel or invalid p=%s',p=>{
    const f=fixture();
    f.reactions[0].conversion=p;
    const n=summary(f);
    expect(n.strand).toBeUndefined();
    expect(n.mc).toBeUndefined();
    expect(n.junction).toBeUndefined();
    expect(n.conversionText).toMatch(/stated conversion/i);
  });
  it('does not surface network metrics for mixed-mode radical acrylate',()=>{
    const f=fixture('thiol_ene');
    const n=summary(f);
    expect(n.strand).toBeUndefined();
    expect(n.reason).toMatch(/mixed-mode/);
  });
  it('exposes self-condensation strand mass and junction density only at a stated post-gel conversion',()=>{
    const f=newFormulation('Silanol network','silanol_condensation');
    f.lines=[newLine(chem('Tri-silanol','silanol',3,150))];
    f.constraints=[C.fixedMass(f.lines[0].id,15)];
    expect(summary(f).mc).toBeUndefined();
    f.reactions[0].conversion=0.9;
    const n=summary(f);
    expect(n.strand!.value!).toBeGreaterThan(0);
    expect(n.junction!.value!).toBeGreaterThan(0);
    expect(n.mc!.value!).toBeCloseTo(1000/n.strand!.value!,8);
  });
});
