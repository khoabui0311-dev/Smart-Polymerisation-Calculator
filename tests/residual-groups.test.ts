import { describe,it,expect } from 'vitest';
import { calculate,C,newFormulation,newLine,newReactionSystem,type Chemical } from '../src/engine';
import { residualSummary,conversionForBasis } from '../src/engine/residual';

const chem=(id:string,group:string,count:number,mw:number):Chemical=>({id,name:id,kind:'small_molecule',category:'monomer',mw,groups:[{group,count}],revision:1,createdAt:'2026-01-01',updatedAt:'2026-01-01'});
function fixture(model='vinylogous_urethane',a='acetoacetate',b='amine_primary',ratio=1.05){
  const f=newFormulation('Asymmetric site balance',model);
  f.lines=[newLine(chem('A',a,2,200)),newLine(chem('B',b,3,300))];
  f.constraints=[C.fixedMass(f.lines[0].id,1),C.stoich(f.reactions[0].id,'B',ratio)];
  return f;
}
const summary=(f:ReturnType<typeof fixture>)=>{const r=calculate(f);return residualSummary(r.reactions![0],f.reactions[0],r.evaluation!)};
describe('Residual functional groups at the selected conversion',()=>{
  it('reports absolute mol, consumed/remaining and formed VU linkages from a nonbalanced recipe',()=>{
    const f=fixture();
    f.reactions[0].conversionOf='A';
    f.reactions[0].conversion=.527;
    const s=summary(f),[a,b]=s.populations;
    expect(s.state).toBe('stated');
    expect(a.initialMolSites).toBeCloseTo(.01,10);
    expect(b.initialMolSites).toBeCloseTo(.0105,10);
    expect(a.remainingMolSites).toBeCloseTo(.00473,10);
    expect(b.remainingMolSites).toBeCloseTo(.00523,10);
    expect(a.consumedMolSites).toBeCloseTo(b.consumedMolSites,10);
    expect(b.conversion).toBeCloseTo(.527/1.05,10);
    expect(s.products.find(p=>p.group==='vinylogous_urethane')?.mol).toBeCloseTo(.00527,10);
    expect(b.remainingMolPerGram).toBeCloseTo(.00523/2.05,10);
  });
  it('changes basis without changing reaction extent',()=>{
    const f=fixture();
    f.reactions[0].conversionOf='A'; f.reactions[0].conversion=.527;
    const before=summary(f);
    f.reactions[0].conversionOf='B';
    f.reactions[0].conversion=conversionForBasis(before,'B');
    const after=summary(f);
    expect(after.populations[0].remainingMolSites).toBeCloseTo(before.populations[0].remainingMolSites,12);
    expect(after.populations[1].remainingMolSites).toBeCloseTo(before.populations[1].remainingMolSites,12);
    expect(conversionForBasis(after,'limiting')).toBeCloseTo(.527,12);
  });
  it('labels full conversion as a theoretical limit, preserving excess group amount',()=>{
    const s=summary(fixture());
    expect(s.state).toBe('limit');
    expect(s.populations[0].remainingMolSites).toBeCloseTo(0,12);
    expect(s.populations[1].remainingMolSites).toBeCloseTo(.0005,12);
    expect(conversionForBasis(s,'B')).toBeUndefined();
  });
  it('honors B as limiting when the initial stoichiometry is reversed',()=>{
    const f=fixture('vinylogous_urethane','acetoacetate','amine_primary',.8);
    f.reactions[0].conversion=.9;
    const s=summary(f);
    expect(s.populations[1].conversion).toBeCloseTo(.9,10);
    expect(s.populations[0].conversion).toBeCloseTo(.72,10);
  });
  it.each([1,1.1,-.1])('withholds invalid excess-side conversion %s in summary and detailed ledger',p=>{
    const f=fixture();
    f.reactions[0].conversionOf='B'; f.reactions[0].conversion=p;
    expect(summary(f).state).toBe('unavailable');
    const ledger=calculate(f).ledger!;
    expect(ledger.rows).toHaveLength(0);
    expect(ledger.notes.join(' ')).toMatch(/withheld/);
  });
  it('reports epoxy active N-H sites, not primary amine molecules',()=>{
    const f=fixture('epoxy_amine','epoxide','amine_primary',1.05);
    f.reactions[0].conversion=.5;
    const s=summary(f);
    expect(s.populations[1].label).toBe('N–H');
    expect(s.populations[1].initialMolSites).toBeCloseTo(.0105,10);
    expect(s.populations[1].remainingMolSites).toBeCloseTo(.0055,10);
  });
  it('withholds radical mixed-mode and stoichiometry-only reaction models',()=>{
    expect(summary(fixture('thiol_ene','acrylate','thiol')).state).toBe('unavailable');
    expect(summary(fixture('epoxy_anhydride','epoxide','anhydride')).state).toBe('unavailable');
  });
  it('rejects invalid later-stage conversion instead of assuming full consumption',()=>{
    const f=fixture('thiol_michael','acrylate','thiol',.8);
    const later=newReactionSystem('thiol_michael','Stage 2',2);
    f.reactions.push(later);
    f.lines.forEach(l=>l.reactionIds=[f.reactions[0].id,later.id]);
    f.reactions[0].conversion=1;
    later.conversion=1;
    const r=calculate(f);
    expect(r.ledger?.rows).toHaveLength(0);
    expect(r.ledger?.notes.join(' ')).toMatch(/positive conversion requires available sites/);
  });
});
