import { describe,it,expect } from 'vitest';
import { calculate,C,newFormulation,newLine,type Chemical } from '../src/engine';
import { residualSummary } from '../src/engine/residual';

const chem=(id:string,group:string,count:number,mw:number):Chemical=>({id,name:id,kind:'small_molecule',category:'monomer',mw,groups:[{group,count}],revision:1,createdAt:'2026-01-01',updatedAt:'2026-01-01'});
const cases=[
  ['acylhydrazone','aldehyde','hydrazide','acylhydrazone',18.015,1],
  ['acylhydrazone','ketone','hydrazide','acylhydrazone',18.015,1],
  ['oxime','ketone','aminooxy','oxime',18.015,1],
  ['boronic_ester_formation','boronic_acid','chelatable_diol','boronic_ester',18.015,2],
  ['transesterification_methyl','methyl_ester','hydroxyl','ester',32.042,1],
  ['transesterification_ethyl','ethyl_ester','hydroxyl','ester',46.069,1],
  ['acyl_chloride_amine','acyl_chloride','amine_primary','amide',36.461,1],
  ['acyl_chloride_amine','acyl_chloride','amine_secondary','amide',36.461,1],
  ['acyl_chloride_alcohol','acyl_chloride','hydroxyl','ester',36.461,1],
  ['disulfide_pyridyl','pyridyl_disulfide','thiol','disulfide',111.164,1],
] as const;
describe('WP4 reaction-specific analytical references',()=>{
  it.each(cases)('%s (%s + %s) balances functional sites, products and leaving-group mass',(model,a,b,product,M,per)=>{
    const f=newFormulation('Reference '+model,model);
    // 0.1 mol A sites, 0.1 mol B sites; masses 20 + 20 g.
    f.lines=[newLine(chem('A',a,2,400)),newLine(chem('B',b,3,600))];
    f.constraints=[C.batch('total',40),C.stoich(f.reactions[0].id,'B',1)];
    f.reactions[0].conversion=.5;
    f.reactions[0].byproductExtent=.5;
    const r=calculate(f);
    expect(r.solve.status).toBe('solved');
    expect(r.solve.masses![0]).toBeCloseTo(20,8);
    expect(r.solve.masses![1]).toBeCloseTo(20,8);
    const ra=r.reactions![0],items=ra.sections.flatMap(s=>s.items);
    expect(items.find(x=>x.key==='pAc')?.value).toBeCloseTo(1/Math.sqrt(2),9);
    expect(items.find(x=>x.key==='p_bp')?.value).toBeCloseTo(.05*per*M,9);
    expect(r.evaluation!.totals.retained).toBeCloseTo(40-.05*per*M,9);
    const s=residualSummary(ra,f.reactions[0],r.evaluation!);
    expect(s.products.find(p=>p.group===product)?.mol).toBeCloseTo(.05,9);
    expect(s.populations[0].remainingMolSites).toBeCloseTo(.05,9);
    expect(s.populations[1].remainingMolSites).toBeCloseTo(.05,9);
    expect(r.ledger?.byproducts[0]?.mol).toBeCloseTo(.05*per,9);
  });
  it.each([
    ['boronic_ester_formation','boronic_acid','hydroxyl'],
    ['transesterification_methyl','ester','hydroxyl'],
    ['disulfide_pyridyl','disulfide','thiol'],
    ['oxime','aldehyde','alkoxyamine'],
  ])('%s does not infer a specific reactive motif from generic group %s/%s',(model,a,b)=>{
    const f=newFormulation('Unspecified motif',model);
    f.lines=[newLine(chem('A',a,2,400)),newLine(chem('B',b,3,600))];
    f.constraints=[C.batch('total',40),C.stoich(f.reactions[0].id,'B',1)];
    expect(calculate(f).solve.status).not.toBe('solved');
  });
});
