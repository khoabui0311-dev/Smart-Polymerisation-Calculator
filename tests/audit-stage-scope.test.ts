import { describe,it,expect } from 'vitest';
import { C,calculate,newFormulation,newLine,newReactionSystem } from '../src/engine';
import { builtinLibrary } from '../src/engine/library';
import { residualSummary } from '../src/engine/residual';
import { networkSummary } from '../src/ui/networkSummary';
const b=(id:string)=>structuredClone(builtinLibrary().find(c=>c.id==='builtin_'+id)!);
const items=(r:NonNullable<ReturnType<typeof calculate>['reactions']>[number])=>r.sections.flatMap(s=>s.items);
describe('N-2/N-3: staged reaction model scope',()=>{
  it('does not claim no OH reaction when OH is generated in an earlier epoxy-thiol stage',()=>{
    const f=newFormulation('Dual cure','epoxy_thiol'),a=f.reactions[0],c=newReactionSystem('isocyanate_polyol','NCO+OH',2);
    f.reactions.push(c);f.lines=[newLine(b('dgeba')),newLine(b('petmp')),newLine(b('hdi'))];
    f.lines.forEach((l,j)=>l.reactionIds=[j===2?c.id:a.id]);
    a.conversion=1;c.conversion=.5;
    f.constraints=[C.fixedMass(f.lines[0].id,10),C.stoich(a.id,'B',1),C.fixedMass(f.lines[2].id,2)];
    const r=calculate(f);expect(r.solve.status).toBe('solved');
    const ra=r.reactions![1];expect(ra.warnings.join(' ')).toMatch(/generated in stage/);
    expect(ra.warnings.join(' ')).not.toMatch(/No OH groups/);
    expect(items(ra).every(i=>i.kind==='unknown'&&i.value===undefined)).toBe(true);
    expect(residualSummary(ra,c,r.evaluation!).state).toBe('unavailable');
    expect(r.ledger?.notes.join(' ')).toMatch(/generated groups/);
  });
  function dual(stage:number){
    const f=newFormulation('Shared acrylate','thiol_michael'),a=f.reactions[0],c=newReactionSystem('radical','Radical',stage);
    f.reactions.push(c);f.lines=[newLine(b('tmpta')),newLine(b('petmp'))];
    f.lines[0].reactionIds=[a.id,c.id];f.lines[1].reactionIds=[a.id];
    a.conversion=1;c.conversion=.5;
    f.constraints=[C.fixedMass(f.lines[0].id,10),C.stoich(a.id,'B',.5)];
    return {f,a,c};
  }
  it('withholds both simultaneous shared-population predictions',()=>{
    const {f,a,c}=dual(1);const r=calculate(f);expect(r.solve.status).toBe('solved');
    for(const ra of r.reactions!){
      expect(ra.warnings.join(' ')).toMatch(/Overlapping simultaneous stages/);
      expect(items(ra).every(i=>i.kind==='unknown')).toBe(true);
      expect(networkSummary(ra,ra.reactionId===a.id?a:c).available).toBe(false);
    }
    expect(residualSummary(r.reactions![0],a,r.evaluation!).state).toBe('unavailable');
    expect(r.ledger?.rows).toHaveLength(0);
  });
  it('keeps valid sequential ledger, but does not calculate stage 2 from original feed',()=>{
    const {f}=dual(2);const r=calculate(f);expect(r.solve.status).toBe('solved');
    expect(r.reactions![0].warnings.join(' ')).not.toMatch(/reuses a population/);
    expect(r.reactions![1].warnings.join(' ')).toMatch(/reuses a population/);
    expect(r.ledger?.rows.find(x=>x.group==='acrylate')?.remainingFraction).toBeCloseTo(.25,10);
  });
});
