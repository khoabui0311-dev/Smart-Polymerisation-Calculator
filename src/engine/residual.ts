import type { ReactionAnalysis } from './analysis';
import type { ReactionSystem } from './types';
import type { Evaluation } from './evaluate';

export interface ResidualPopulation {
  side: 'A' | 'B';
  label: string;
  initialMolSites: number;
  consumedMolSites: number;
  remainingMolSites: number;
  conversion: number;
  remainingMolPerGram?: number;
}
export interface ResidualSummary {
  state: 'stated' | 'limit' | 'unavailable';
  populations: ResidualPopulation[];
  products: {group:string; mol:number}[];
  reason?: string;
}

/** Pure projection of the SAME evaluated conversion state used by network analysis.
 * Only independent ideal A–B subsystems are supported here. No staged inventory is inferred. */
export function residualSummary(ra: ReactionAnalysis, r: ReactionSystem, ev: Evaluation): ResidualSummary {
  const fail=(reason:string):ResidualSummary=>({state:'unavailable',populations:[],products:[],reason});
  const m=ra.model;
  if(m.mechanism!=='step')return fail('Residual side populations are available for ideal A–B reactions only.');
  const scope=ra.sections.flatMap(s=>s.items).find(x=>x.key==='network' && x.kind==='unknown');
  if(scope)return fail(scope.note??'Reaction mechanism is outside this model.');
  const totals=ev.reactions[r.id];
  const a=totals?.eqA,b=totals?.eqB;
  if(a===undefined || b===undefined || !Number.isFinite(a) || !Number.isFinite(b) || a<=0 || b<=0)
    return fail('Positive known initial reactive-site amounts are required on both sides.');
  const prefix=r.conversion===undefined?'full_':'p_';
  const section=ra.sections.find(s=>s.items.some(x=>x.key===prefix+'pA'));
  const pa=section?.items.find(x=>x.key===prefix+'pA')?.value;
  const pb=section?.items.find(x=>x.key===prefix+'pB')?.value;
  if(pa===undefined||pb===undefined||![pa,pb].every(p=>Number.isFinite(p)&&p>=0&&p<=1+1e-12))
    return fail('No valid conversion state. Check the selected conversion basis and its physical maximum.');
  const reactedA=a*pa,reactedB=b*pb;
  if(Math.abs(reactedA-reactedB)>1e-10*Math.max(a,b))return fail('Reactive-site consumption is not balanced.');
  const bonds=Math.min(a,b,reactedA,reactedB);
  const mass=ev.lines.filter(l=>((l.eq[r.id]?.A??0)>0 || (l.eq[r.id]?.B??0)>0)).reduce((sum,l)=>sum+l.activeMass,0);
  const row=(side:'A'|'B',label:string,initial:number):ResidualPopulation=>{
    const remaining=initial-bonds>1e-12*initial?initial-bonds:0; // the rest is floating-point noise
    return {side,label,initialMolSites:initial,consumedMolSites:bonds,remainingMolSites:remaining,conversion:bonds/initial,
      remainingMolPerGram:mass>0?remaining/mass:undefined};
  };
  return {state:r.conversion===undefined?'limit':'stated',populations:[row('A',m.sideA?.label??'A',a),row('B',m.sideB?.label??'B',b)],
    products:(m.produces??[]).filter(p=>p.perBond>0).map(p=>({group:p.group,mol:bonds*p.perBond}))};
}

/** Changing display basis must preserve the physical conversion, not the numerical percentage. */
export function conversionForBasis(summary:ResidualSummary,basis:'A'|'B'|'limiting'):number|undefined {
  if(summary.state!=='stated')return undefined;
  const [a,b]=summary.populations;
  return (basis==='A'?a:basis==='B'?b:a.initialMolSites<=b.initialMolSites?a:b).conversion;
}
