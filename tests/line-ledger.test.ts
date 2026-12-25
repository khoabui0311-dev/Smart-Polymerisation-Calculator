import { describe,it,expect } from 'vitest';
import { calculate,C,newFormulation,newLine,newReactionSystem,type Chemical } from '../src/engine';
const chem=(id:string,group:string,count:number,mw:number):Chemical=>({id,name:id,kind:'small_molecule',category:'monomer',mw,groups:[{group,count}],revision:1,createdAt:'2026-01-01',updatedAt:'2026-01-01'});
describe('Line-resolved group ledger',()=>{
  it('does not consume same-named groups on lines outside the assigned reaction',()=>{
    const f=newFormulation('Independent reactions','thiol_michael'),a=f.reactions[0],b=newReactionSystem('thiol_michael','B',2);
    f.reactions.push(b);
    f.lines=[newLine(chem('A1','acrylate',2,200)),newLine(chem('B1','thiol',2,200)),newLine(chem('A2','acrylate',2,200)),newLine(chem('B2','thiol',2,200))];
    f.lines.forEach((l,i)=>l.reactionIds=[i<2?a.id:b.id]);
    f.constraints=f.lines.map(l=>C.fixedMass(l.id,1));
    a.conversion=.5;b.conversion=.2;
    const r=calculate(f);
    expect(r.solve.status).toBe('solved');
    const acr=r.ledger?.rows.find(x=>x.group==='acrylate');
    expect(acr?.initial).toBeCloseTo(.02,12);
    expect(acr?.remainingFraction).toBeCloseTo(.65,12);
    expect(r.ledger?.rows.find(x=>x.group==='thioether')?.produced).toBeCloseTo(.007,12);
  });
  it('leaves a chemically functional nonparticipating additive intact',()=>{
    const f=newFormulation('Unassigned population','thiol_michael');
    f.lines=[newLine(chem('A','acrylate',2,200)),newLine(chem('B','thiol',2,200)),newLine(chem('Additive','acrylate',2,200))];
    f.lines[2].role='additive';
    f.constraints=f.lines.map(l=>C.fixedMass(l.id,1));f.reactions[0].conversion=1;
    const r=calculate(f);
    expect(r.ledger?.rows.find(x=>x.group==='acrylate')?.remainingFraction).toBeCloseTo(.5,12);
  });
  it('reports intact NH2 count as unavailable at partial N–H conversion',()=>{
    const f=newFormulation('Amine selectivity','epoxy_amine');
    f.lines=[newLine(chem('A','epoxide',2,200)),newLine(chem('B','amine_primary',2,200))];
    f.constraints=[C.fixedMass(f.lines[0].id,1),C.stoich(f.reactions[0].id,'B',1)];
    f.reactions[0].conversion=.5;
    const r=calculate(f),nh=r.ledger?.rows.find(x=>x.group==='amine_primary');
    expect(nh?.initial).toBeCloseTo(.005,12);
    expect(nh?.remainingFraction).toBeNaN();
    expect(r.ledger?.notes.join(' ')).toMatch(/intact chemical groups/);
  });
  it('withholds ambiguous overlapping simultaneous reaction stages',()=>{
    const f=newFormulation('Shared groups','thiol_michael'),a=f.reactions[0],b=newReactionSystem('thiol_michael','B',a.stage);
    f.reactions.push(b);
    f.lines=[newLine(chem('A','acrylate',2,200)),newLine(chem('B','thiol',2,200))];
    f.lines.forEach(l=>l.reactionIds=[a.id,b.id]);f.constraints=f.lines.map(l=>C.fixedMass(l.id,1));a.conversion=.2;b.conversion=.2;
    const r=calculate(f);expect(r.ledger?.rows).toHaveLength(0);expect(r.ledger?.notes.join(' ')).toMatch(/simultaneous stages/);
  });
});
