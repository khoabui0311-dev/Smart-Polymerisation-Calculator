import { describe, it, expect } from 'vitest';
import { C, calculate, newFormulation, newLine, type Chemical } from '../src/engine';
import { buildCompositionRatio, readCompositionRatio, type CompositionRatio } from '../src/ui/compositionRatio';

const chem = (name:string, extra:Partial<Chemical>):Chemical => ({
  id:name,name,kind:'small_molecule',category:'monomer',groups:[],
  createdAt:'2026-01-01',updatedAt:'2026-01-01',revision:1,...extra
});
function fixture() {
  const f=newFormulation('Same-side targets','thiol_michael');
  f.lines=[newLine(chem('DT',{mw:238.32,groups:[{group:'thiol',count:2}]})),
    newLine(chem('TT',{mw:398.56,groups:[{group:'thiol',count:3}]})),
    newLine(chem('Acrylate',{mw:198.22,groups:[{group:'acrylate',count:2}]}))];
  const [x,y]=f.lines;
  const p:CompositionRatio={basis:'molecular',left:[x.id],right:[y.id],leftGroup:'thiol',rightGroup:'thiol',a:6,b:1};
  f.constraints=[C.batch('total',100),C.stoich(f.reactions[0].id,'B',1.05)];
  return {f,p};
}
describe('Explicit composition ratio targets',()=>{
  it('distinguishes molecular from functional-group ratio while preserving reaction stoichiometry',()=>{
    for(const basis of ['molecular','group','mass'] as const){
      const {f,p}=fixture();
      const c=buildCompositionRatio(f,{...p,basis}).constraint!;
      expect(c).toBeDefined();
      f.constraints.push(c);
      const r=calculate(f);
      expect(r.solve.status).toBe('solved');
      const [x,y,z]=r.solve.masses!;
      const mol=(x/238.32)/(y/398.56);
      expect(mol).toBeCloseTo(basis==='molecular'?6:basis==='group'?9:6*398.56/238.32,6);
      expect((2*x/238.32+3*y/398.56)/(2*z/198.22)).toBeCloseTo(1.05,6);
      expect(x+y+z).toBeCloseTo(100,6);
    }
  });
  it('preserves material scope and constraint identity on editing',()=>{
    const {f,p}=fixture();
    const c=buildCompositionRatio(f,{...p,basis:'group'}).constraint!;
    expect(readCompositionRatio(c)).toEqual({...p,basis:'group'});
    const edited=buildCompositionRatio(f,{...readCompositionRatio(c)!,a:4},c).constraint!;
    expect(edited.id).toBe(c.id);
    expect(edited.num).toEqual(c.num);
    expect(edited.value).toBe(4);
  });
  it('supports a sum of materials without changing solver algebra',()=>{
    const {f,p}=fixture();
    f.lines.push(newLine(chem('DT2',{mw:200,groups:[{group:'thiol',count:2}]})));
    const c=buildCompositionRatio(f,{...p,left:[...p.left,f.lines[3].id]}).constraint!;
    f.constraints.push(c,C.fixedMass(f.lines[3].id,5));
    const r=calculate(f);
    expect(r.solve.status).toBe('solved');
    const [x,y,,w]=r.solve.masses!;
    expect((x/238.32+w/200)/(y/398.56)).toBeCloseTo(6,6);
  });
  it('allows industrial EEW-based group ratios without inventing molecular mass',()=>{
    const f=newFormulation('Industrial','none');
    f.lines=[newLine(chem('Resin1',{kind:'mixture',groups:[{group:'epoxide',ew:190}]})),newLine(chem('Resin2',{kind:'mixture',groups:[{group:'epoxide',ew:250}]}))];
    const p:CompositionRatio={basis:'group',left:[f.lines[0].id],right:[f.lines[1].id],leftGroup:'epoxide',rightGroup:'epoxide',a:1,b:1};
    expect(buildCompositionRatio(f,{...p,basis:'molecular'}).error).toMatch(/Missing data/);
    const c=buildCompositionRatio(f,p).constraint!;
    f.constraints=[C.batch('total',100),c];
    const r=calculate(f);
    expect(r.solve.status).toBe('solved');
    expect(r.solve.masses![0]).toBeCloseTo(100*190/440,6);
  });
  it('rejects invalid numbers, overlap, missing groups and dangling group selectors',()=>{
    const {f,p}=fixture();
    expect(buildCompositionRatio(f,{...p,b:0}).error).toBeDefined();
    expect(buildCompositionRatio(f,{...p,right:p.left}).error).toBeDefined();
    expect(buildCompositionRatio(f,{...p,basis:'group',leftGroup:'epoxide'}).error).toBeDefined();
    const c=buildCompositionRatio(f,{...p,basis:'group'}).constraint!;
    f.constraints.push(c);
    f.lines=f.lines.filter(l=>l.id!==p.left[0]);
    expect(calculate(f).diagnostics.some(d=>d.code==='dangling')).toBe(true);
  });
});
