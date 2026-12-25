import { describe,it,expect } from 'vitest';
import { macoskoMillerPostGelAB,macoskoMillerPostGelAA } from '../src/engine/network';
import { C,calculate,newFormulation,newLine,type Chemical } from '../src/engine';

const A=[{n:2,f:2,M:100}],B=[{n:1,f:4,M:200}],pc=1/Math.sqrt(3);
describe('N-1: bracketed post-gel root near criticality',()=>{
  it.each([1e-2,1e-4,1e-6])('matches the A2+B4 analytical root at delta %s',d=>{
    const p=pc*(1+d);
    // Rationalized root qB = (3 - sqrt(4/p²-3))/2 avoids cancellation.
    const qB=2*(3-1/p**2)/(3+Math.sqrt(4/p**2-3));
    const qA=p*(-Math.expm1(3*Math.log1p(-qB)));
    const gel=-.5*(Math.expm1(2*Math.log1p(-qA))+Math.expm1(4*Math.log1p(-qB)));
    const nu=(3*4*qB**3*(1-qB)+4*qB**4)/2;
    const g=macoskoMillerPostGelAB(A,B,p,p);
    expect(g.converged).toBe(true);
    expect(Math.abs(g.gelFraction/gel-1)).toBeLessThan(1e-6);
    expect(Math.abs(g.strands/nu-1)).toBeLessThan(1e-6);
  });
  it.each([1e-9,1e-10])('withholds uncertain post-gel root at delta %s',d=>{
    const g=macoskoMillerPostGelAB(A,B,pc*(1+d),pc*(1+d));
    expect(g.converged).toBe(false);expect(g.reason).toMatch(/threshold/);
    expect(g.strands).toBeNaN();
  });
  it('keeps A3 self-condensation closed form',()=>{
    const g=macoskoMillerPostGelAA([{n:1,f:3,M:100}],.75);
    expect(g.converged).toBe(true);expect(g.PA).toBeCloseTo(1/3,10);
    expect(g.solFraction).toBeCloseTo(1/27,10);
  });
  it('propagates unavailable values to reaction analysis',()=>{
    const chem=(id:string,group:string,count:number,mw:number):Chemical=>({id,name:id,kind:'small_molecule',category:'monomer',mw,groups:[{group,count}],revision:1,createdAt:'',updatedAt:''});
    const f=newFormulation('Near gel','thiol_michael');
    f.lines=[newLine(chem('A','acrylate',2,100)),newLine(chem('B','thiol',4,200))];
    f.constraints=[C.fixedMass(f.lines[0].id,2),C.stoich(f.reactions[0].id,'B',1)];
    f.reactions[0].conversion=pc*(1+1e-9);
    const ra=calculate(f).reactions![0],items=ra.sections.flatMap(s=>s.items);
    expect(items.find(x=>x.key==='p_nu')?.kind).toBe('unknown');
    expect(items.find(x=>x.key==='p_nu')?.value).toBeUndefined();
    expect(items.find(x=>x.key==='p_wsol')?.value).toBeUndefined();
    expect(ra.warnings.join(' ')).toMatch(/threshold/);
  });
});
