import { describe,it,expect } from 'vitest';
import { calculate,C,newFormulation,newLine,type Chemical } from '../src/engine';
import { METHODS,methodContext,carothersExample,floryExample } from '../src/ui/methodsLibrary';
const chem=(id:string,group:string,count:number,mw:number):Chemical=>({id,name:id,kind:'small_molecule',category:'monomer',mw,groups:[{group,count}],revision:1,createdAt:'2026-01-01',updatedAt:'2026-01-01'});
function fixture(model='vinylogous_urethane',a='acetoacetate',b='amine_primary'){
  const f=newFormulation('WP7 reference',model);
  f.lines=[newLine(chem('A',a,2,200)),newLine(chem('B',b,3,300))];
  f.constraints=[C.fixedMass(f.lines[0].id,1),C.stoich(f.reactions[0].id,'B',1.05)];
  return f;
}
describe('Theory & Methods uses production equations and the current recipe',()=>{
  it('has a unique stable topic identity, worked example and reference for every method',()=>{
    expect(new Set(METHODS.map(m=>m.id)).size).toBe(METHODS.length);
    expect(METHODS.every(m=>m.equation&&m.variables&&m.assumptions&&m.example&&m.reference)).toBe(true);
  });
  it('reproduces ideal Carothers and Flory analytical references',()=>{
    expect(carothersExample(1,.99)).toBeCloseTo(100,9);
    expect(carothersExample(.95,1)).toBeCloseTo(39,9);
    const g=floryExample(1.05,2,3);
    expect(g.pA).toBeCloseTo(Math.sqrt(1.05/2),10);
    expect(g.pB).toBeCloseTo(Math.sqrt(1/2.1),10);
    expect(floryExample(.25,2,3).reachable).toBe(false);
  });
  it('explains the actual side-specific gel point of a VU recipe',()=>{
    const f=fixture(),t=methodContext('flory-stockmayer',calculate(f),f.reactions[0]);
    expect(t.rows.find(x=>x.key==='pAc')?.value).toBeCloseTo(Math.sqrt(1.05/2),10);
    expect(t.explanation).toMatch(/p_A,c = 0\.724569/);
  });
  it('shows residual arithmetic at the stated conversion rather than the full-cure limit',()=>{
    const f=fixture();f.reactions[0].conversion=.527;f.reactions[0].conversionOf='A';
    const t=methodContext('residual',calculate(f),f.reactions[0]);
    expect(t.explanation).toMatch(/10 − 5\.27 = 4\.73 mmol/);
    expect(t.explanation).toMatch(/10\.5 − 5\.27 = 5\.23 mmol/);
  });
  it('never explains unsupported or invalid network results as if they were valid',()=>{
    const f=fixture('thiol_ene','acrylate','thiol');
    expect(methodContext('flory-stockmayer',calculate(f),f.reactions[0]).explanation).toMatch(/mixed-mode/);
    const g=fixture();g.reactions[0].conversion=1;g.reactions[0].conversionOf='B';
    const t=methodContext('macosko-miller',calculate(g),g.reactions[0]);
    expect(t.rows).toHaveLength(0);
    expect(t.explanation).toMatch(/unavailable/i);
  });
});
