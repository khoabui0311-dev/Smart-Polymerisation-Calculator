/** Method descriptions follow SCIENTIFIC_METHODS.md and the engine implementation.
 * Educational examples use the same pure functions as the production engine. */
import { carothersLinearXn, floryStockmayerAB } from '../engine/network';
import type { CalculationResult, ReactionSystem } from '../engine';
import { networkSummary } from './networkSummary';
import { residualSummary } from '../engine/residual';

export interface Method {
  id:string; category:string; title:string; equation:string; variables:string;
  assumptions:string; example:string; reference:string; keys:string[];
}
const odian='Odian, Principles of Polymerization, 4th ed., Wiley, 2004.';
const flory='Flory, Principles of Polymer Chemistry, Cornell University Press, 1953.';
const mm='Macosko & Miller, Macromolecules 1976, 9, 199–206; Miller & Macosko, 9, 206–211.';
export const METHODS:Method[]=[
  {id:'equivalents',category:'Formulation fundamentals',title:'Functional-group equivalents & EW',equation:'n = m_active / M; eq = n × f; eq = m_basis / EW_group × sites_per_group',variables:'m_active = dispensed mass × stock material fraction × solids × purity. M in g/mol; group EW in g/mol of groups. AHEW already counts N–H sites.',assumptions:'As-supplied EW uses material mass without a second purity correction. Active EW uses active mass. AHEW alone does not determine NH₂/NH distribution.',example:'DETA: 2 NH₂ + 1 NH → 5 epoxy-reactive N–H sites; theoretical AHEW = 103.17/5 = 20.634 g/eq.',reference:odian,keys:['eqA','eqB','concA','concB','ratio']},
  {id:'functionality',category:'Formulation fundamentals',title:'Functionality & stoichiometric imbalance',equation:'f_n = Σnf / Σn; f_w = Σnf² / Σnf; B = f_w − 1; r = min(eqA,eqB)/max(eqA,eqB)',variables:'n = moles of molecules, f = reaction-specific sites per molecule, B = branching factor; r ≤ 1 is not necessarily the displayed recipe ratio.',assumptions:'Known molecular amounts and functionality; averaged functionality is not a measured distribution. Distinct from chemical group count.',example:'TREN has f = 6 in ideal epoxy–amine, f = 3 in primary-selective VU.',reference:flory,keys:['fnA','fnB','fnAll','fwA','fwB','BA','BB','r']},
  {id:'mass',category:'Formulation fundamentals',title:'Mass balance & retained material',equation:'m_initial = m_matrix,precursor + m_removed,solvent + m_designated,liquid; m_final = m_matrix,precursor + m_designated,liquid − m_removed,byproduct',variables:'All masses in g. Matrix precursor basis excludes the designated retained liquid. Byproduct removal depends on stated extent and fate.',assumptions:'Declared complete retention/removal of designated fractions; no prediction of actual evaporation or swelling. Matrix precursor mass is not pure polymer mass.',example:'10 g matrix + 6.667 g retained ionic liquid + 50 g removed solvent → 16.667 g final material, if no reaction mass loss.',reference:'PolyLab mass-balance implementation; SCIENTIFIC_METHODS.md, sections 2 and 5.',keys:[]},
  {id:'residual',category:'Formulation fundamentals',title:'Conversion & residual reactive sites',equation:'b = p_A n_A,0 = p_B n_B,0; n_A = n_A,0 − b; n_B = n_B,0 − b',variables:'b = mol of ideal A–B bond events; p_A and p_B are conversions of reactive sites; n = mol of sites.',assumptions:'One site on each side per event. No competing mechanisms. Independent subsystem feed; no staged inventory inference. N–H sites are not NH₂/NH populations.',example:'10 mmol AcAc + 10.5 mmol NH₂ at p_A = 0.527: b = 5.27 mmol; remaining AcAc = 4.73 mmol, NH₂ = 5.23 mmol; p_B = 50.19%.',reference:flory,keys:['eqA','eqB']},
  {id:'carothers',category:'Step-growth polymerization',title:'Carothers — linear step growth',equation:'X̄n = (1 + r)/(1 + r − 2rp)',variables:'r = limiting/excess initial sites; p = limiting-site conversion; X̄n = number-average degree of polymerization.',assumptions:'Linear difunctional A₂+B₂, equal reactivity, no cycles or side reactions. Not a post-gel network prediction.',example:'At r = 1, p = 0.99: X̄n = 100. At r = 0.95, even p = 1 only gives 39.',reference:odian,keys:['r']},
  {id:'molecule-counting',category:'Step-growth polymerization',title:'Pre-gel molecule counting',equation:'X̄n = N₀/(N₀ − b); M̄n = (m₀ − m_byproduct)/(N₀ − b)',variables:'N₀ = mol initial reacting molecules, b = mol intermolecular bonds, M̄n in g/mol.',assumptions:'Ideal tree-like pre-gel system; no intramolecular bonds; condensation mass deducted theoretically.',example:'1 mol initial molecules, 0.9 mol intermolecular bonds → X̄n = 10.',reference:odian,keys:[]},
  {id:'carothers-pinner',category:'Gelation & network theory',title:'Carothers–Pinner gel criterion',equation:'f_av = 2 n_lim/N₀; p_lim,c = 2/f_av = N₀/n_lim',variables:'n_lim = mol limiting reactive sites; N₀ = mol initial reacting molecules; p_lim,c refers to limiting population.',assumptions:'Number-average mean-field criterion, not a statistical branching probability or measured gel point.',example:'Balanced A₂+B₃: 3 mol A₂ + 2 mol B₃ gives 6 mol limiting sites, 5 mol molecules → p_c = 5/6 = 83.33%.',reference:odian,keys:['eqA','eqB','fnAll','carGel']},
  {id:'flory-stockmayer',category:'Gelation & network theory',title:'Flory–Stockmayer gelation',equation:'p_A,c p_B,c B_A B_B = 1; p_lim,c = 1/√(r B_A B_B)',variables:'B_A and B_B = site-weighted branching factors; r = limiting/excess sites. Both p_A,c and p_B,c describe the same gel point.',assumptions:'Separate A/B populations, equal independent reactivity, no cycles or side reactions. A/B-bearing molecules on the same line are excluded from this model. p_c > 1 is unreachable. Not a prediction of vitrification.',example:'Balanced A₂+B₃: B_A=1, B_B=2, r=1 → 70.71% limiting conversion.',reference:flory+' Stockmayer, J. Chem. Phys. 1943, 11, 45; 1944, 12, 125.',keys:['eqA','eqB','r','BA','BB','pAc','pBc','fsGel']},
  {id:'macosko-miller',category:'Gelation & network theory',title:'Macosko–Miller & apparent Mc',equation:'P_A = 1 − p_A + p_A Σ b_j P_B^(f_j−1); μ = Σ X_m; ν = ½ Σ m X_m (m≥3); ξ = ν − μ; Mc,app = 1000/ν_e [mmol/g]',variables:'P_A/P_B = finite-path probabilities; X_m = mol junctions with m infinite arms. ν_e and μ_e are normalized by reacting mass after theoretical byproduct loss, including sol.',assumptions:'Ideal statistical network, known integer functionality for strand/junction metrics. No mixed radical growth, loops or entanglements; not an experimental crosslink density. Mc,app is not gel-only strand molar mass.',example:'ν_e = 2.5 mmol/g → Mc,app = 400 g/mol.',reference:mm,keys:[]},
  {id:'rubber',category:'Polymer physics',title:'Affine & phantom rubber elasticity',equation:'G_aff = ν_e ρ RT; G_ph = ξ_e ρ RT; E ≈ 3G',variables:'ν_e, ξ_e in mol/kg (numerically mmol/g), ρ in kg/m³, R in J/(mol K), T in K; G in Pa.',assumptions:'Explicit entered network density and temperature, incompressible ideal rubber. Not generally valid for glassy, filled, swollen, liquid-crystalline or stress-relaxing networks.',example:'ν_e = 1 mol/kg, ρ = 1000 kg/m³, T = 300 K → G_aff ≈ 2.494 MPa.',reference:'Rubinstein & Colby, Polymer Physics, Oxford University Press, 2003.',keys:[]},
  {id:'mayo-lewis',category:'Chain-growth polymerization',title:'Mayo–Lewis copolymer composition',equation:'F₁ = (r₁ f₁² + f₁ f₂)/(r₁ f₁² + 2f₁f₂ + r₂f₂²)',variables:'f_i = feed mole fraction; F₁ = instantaneous polymer composition; r_i = supplied reactivity ratios. Skeist integration gives drift.',assumptions:'Binary terminal model; supplied empirical ratios. Not a prediction of sequence distribution or radical gelation.',example:'r₁=r₂=1 → F₁=f₁.',reference:'Mayo & Lewis, JACS 1944, 66, 1594; Skeist, JACS 1946, 68, 1781.',keys:['f1','F1','F1cum','f1res']},
  {id:'living',category:'Chain-growth polymerization',title:'Controlled / living polymerization',equation:'M̄n,th = M_control + Σ p_i(n_i/n_control)M_i',variables:'n_i = initial monomer mol, p_i = conversion, n_control = ideal chain count (or per-arm site count as implemented).',assumptions:'Ideal living control; initiation efficiency, transfer and termination may differ. ROMP end-group mass is approximate. No dispersity prediction.',example:'Ideal DP=100 of monomer 100 g/mol → 10,000 g/mol plus control end-group contribution.',reference:odian,keys:['MtoC','MnFull','DP','Mn']},
];
export const methodById=(id?:string)=>METHODS.find(m=>m.id===id);
export function carothersExample(r:number,p:number){return carothersLinearXn(r,p)}
export function floryExample(q:number,fA:number,fB:number){
  const g=floryStockmayerAB(Math.min(1,q),Math.max(1,q),fA-1,fB-1);
  return {...g,pA:q>=1?g.pLim:g.pEx,pB:q>=1?g.pEx:g.pLim};
}
const fmt=(v:number)=>Number(v.toPrecision(6)).toString();
/** Trace current engine results without guessing missing values or substituting full cure. */
export function methodContext(id:string,res:CalculationResult,r:ReactionSystem){
  const ra=res.reactions?.find(x=>x.reactionId===r.id),ev=res.evaluation;
  const method=methodById(id);
  if(!ra||!ev||!method)return {rows:[],explanation:'No solved reaction context.'};
  const items=ra.sections.flatMap(s=>s.items),get=(key:string)=>items.find(x=>x.key===key);
  const number=(key:string)=>{const v=get(key)?.value;return typeof v==='number'&&Number.isFinite(v)?v:undefined};
  const prefix=ra.model.mechanism==='step'?(r.conversion===undefined?'full_':'p_'):'';
  const keys=[...method.keys];
  let explanation='';
  if(id==='flory-stockmayer'){
    const a=number('BA'),b=number('BB'),ratio=number('r'),pa=number('pAc'),pb=number('pBc');
    if(a!==undefined&&b!==undefined&&ratio!==undefined&&pa!==undefined&&pb!==undefined)
      explanation='p_lim,c = 1/√('+fmt(ratio)+' × '+fmt(a)+' × '+fmt(b)+') = '+fmt(Math.max(pa,pb))+'; p_A,c = '+fmt(pa)+'; p_B,c = '+fmt(pb)+'.';
    else explanation=get('fsGel')?.text??get('network')?.note??'This recipe has no available two-population gel prediction.';
  }else if(id==='carothers-pinner'){
    const pc=number('carGel');
    explanation=pc!==undefined&&pc>0?'p_lim,c = 2/'+fmt(2/pc)+' = '+fmt(pc)+'. Effective f_av inferred from the engine criterion.':get('carGel')?.text??'No available mean-field gel prediction.';
  }else if(id==='residual'){
    const s=residualSummary(ra,r,ev);
    if(s.state==='unavailable') explanation=s.reason??'Unavailable.';
    else explanation=(s.state==='limit'?'Theoretical limiting conversion. ':'Stated conversion. ')+s.populations.map(p=>p.label+': '+fmt(p.initialMolSites*1000)+' − '+fmt(p.consumedMolSites*1000)+' = '+fmt(p.remainingMolSites*1000)+' mmol sites; p = '+fmt(p.conversion)).join('; ')+'.';
  }else if(id==='macosko-miller'){
    const n=networkSummary(ra,r);keys.push(...[n.strand,n.junction,n.mc,n.sol].flatMap(x=>x?[x.key]:[]));
    explanation=n.conversionText+'. '+(n.strand?.value&&n.mc?.value!==undefined?'Mc,app = 1000/'+fmt(n.strand.value)+' = '+fmt(n.mc.value)+' g/mol.':n.reason);
  }else if(id==='rubber')keys.push(prefix+'nuV',prefix+'Gaff',prefix+'Gph',prefix+'E');
  else if(id==='carothers')keys.push(prefix+'pA',prefix+'pB',prefix+'XnCar');
  else if(id==='molecule-counting')keys.push(prefix+'pA',prefix+'pB',prefix+'Xn',prefix+'Mn');
  const rows=[...new Set(keys)].flatMap(k=>{const x=get(k);return x?[x]:[]});
  return {rows,explanation:explanation||'Only values actually reported by this reaction model are shown. Missing values are not estimated.'};
}
