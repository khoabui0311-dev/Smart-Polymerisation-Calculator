import type { Basis, Chemical, Formulation, FormulationLine, ReactionSystem } from './types';
import { getReactionModel, type ReactionModel, type SideDef } from './reactions';

/**
 * Every quantity of a formulation line is linear in its dispensed mass x (g):
 *   quantity = coefficient × x.
 * This module computes those coefficients ("per gram dispensed"). For a stock solution the
 * dispensed mass is the mass of solution.
 *
 * Mass decomposition of 1 g dispensed:
 *   materialFraction  g of the chemical as supplied (1 for neat lines; solute fraction for stocks)
 *   carrier           materialFraction × (1 − solidsContent)   — volatile carrier of a dispersion
 *   activeFraction    materialFraction × solidsContent × purity — the pure active substance
 *   stock solvent     1 − materialFraction
 *
 * `undefined` coefficient = a required property is unknown; the solver reports it when used.
 */

export interface ReactionCoefficients {
  /** eq of side-A / side-B sites per g dispensed (0 if none; undefined = content unknown). */
  eqA?: number;
  eqB?: number;
  /** Chain growth / living: polymerizable group eq per g; living: control (initiating) sites per g. */
  eqPoly?: number;
  eqCta?: number;
  /** Sites per molecule in this reaction (reaction-dependent functionality). */
  fA?: number;
  fB?: number;
  fPoly?: number;
  fCta?: number;
  onA: boolean;
  onB: boolean;
  /** mol byproduct per g dispensed if all of this line's byproduct-releasing sites react. */
  byproductMolPerGram: number;
}

export interface LineCoefficients {
  lineId: string;
  name: string;
  materialFraction: number;
  solidsContent: number;
  purity: number;
  purityAssumed: boolean;
  activeFraction: number;
  molarMass?: number;
  molarMassInferred?: boolean;
  molPerGram?: number;
  mLPerGram?: number;
  /** Per reaction subsystem the line belongs to. */
  rx: Record<string, ReactionCoefficients>;
  /** g of byproduct removed per g dispensed at the stated extents (retained-mass basis). */
  removedByproductPerGram?: number;
  /** Explicitly retained liquid portion, separate from matrix solids and removed solvent. */
  retainedLiquidFraction: number;
  /** Processing removal without assumed evaporation (not VOC). */
  removedNonvolatileFraction: number;
  basis: Record<Basis, number>;
  soluteIn: Record<Basis, boolean>;
  isReactive: boolean;
  issues: string[];
  notes: string[];
}

export interface CoefficientContext {
  models: Record<string, ReactionModel>;
  reactionsOf: (line: FormulationLine) => ReactionSystem[];
}

export function reactionContext(f: Formulation): CoefficientContext {
  const models: Record<string, ReactionModel> = {};
  for (const r of f.reactions) models[r.id] = getReactionModel(r.config);
  const first = f.reactions[0];
  return {
    models,
    reactionsOf: (line) => {
      if (line.role !== 'reactive' && line.role !== 'control_agent') return [];
      const ids = line.reactionIds ?? (first ? [first.id] : []);
      return f.reactions.filter((r) => ids.includes(r.id));
    },
  };
}

/** Validate physical input domains independently of which constraint happens to use them. */
export function materialPropertyErrors(c:Chemical):string[] {
  const issues:string[]=[];
  const range=(name:string,value:number|undefined,min:number,inclusive:boolean,max=Infinity)=>{
    if(value!==undefined&&(!Number.isFinite(value)||(inclusive?value<min:value<=min)||value>max))
      issues.push(`${name} must be ${inclusive?'at least':'greater than'} ${min}${Number.isFinite(max)?' and at most '+max:''}.`);
  };
  range('Purity (%)',c.purity,0,false,100);
  range('Solids content (%)',c.solidsContent,0,false,100);
  range('Degree of functionalization (%)',c.degreeOfFunctionalization,0,true,100);
  range('AHEW (g/eq)',c.ahew,0,false);
  for(const g of c.groups){
    range(g.group+' count',g.count,0,true);
    range(g.group+' equivalent weight (g/eq)',g.ew,0,false);
  }
  return issues;
}

interface MassParts {
  materialFraction: number;
  activeFraction: number;
  M?: number;
  dof: number;
}

/** eq per g dispensed of a single functional group entry (sites per group = s). */
function groupEq(
  line: FormulationLine,
  group: string,
  s: number,
  parts: MassParts,
): { eq?: number; present: boolean; reason?: string } {
  const entry = line.chemical.groups.find((g) => g.group === group);
  if (!entry) return { eq: 0, present: false };
  if (entry.count === 0 && entry.ew === undefined) return { eq: 0, present: false };
  if (entry.ew !== undefined && entry.ew > 0) {
    const base = entry.ewBasis === 'active' ? parts.activeFraction : parts.materialFraction;
    return { eq: (base * s) / entry.ew, present: true };
  }
  if (entry.count !== undefined && parts.M) {
    const dof = entry.countKind === 'measured' ? 1 : parts.dof;
    return { eq: (parts.activeFraction * entry.count * dof * s) / parts.M, present: true };
  }
  return {
    present: true,
    reason: `Content of ${group.replace(/_/g, ' ')} in "${line.chemical.name}" is unknown: enter the number of groups per molecule and the molar mass, or a measured equivalent weight.`,
  };
}

function sideEq(
  line: FormulationLine,
  side: SideDef | undefined,
  parts: MassParts,
  issues: string[],
): { eq?: number; byproduct: number; present: boolean } {
  if (!side) return { eq: 0, byproduct: 0, present: false };
  const chem = line.chemical;
  let eq = 0;
  let byproduct = 0;
  let unknown = false;
  let present = false;
  const amine = new Set(['amine_primary', 'amine_secondary']);
  const usesAhew =
    side.useAhew &&
    chem.ahew !== undefined &&
    chem.ahew > 0 &&
    side.sites.some(x => amine.has(x.group));
  // AHEW specifies reactive N–H, not the distribution of primary/secondary amine groups.
  // Never invent an NH2 population to satisfy a reaction that counts groups rather than N–H.
  if (!usesAhew && chem.ahew !== undefined && chem.ahew > 0 &&
      side.sites.some(x => amine.has(x.group)) &&
      !chem.groups.some(g => amine.has(g.group))) {
    issues.push(`"${chem.name}" has AHEW but no amine group distribution. This chemistry requires measured or known primary/secondary amine group content.`);
    return { eq: undefined, byproduct: 0, present: true };
  }
  if (usesAhew) {
    present = true;
    eq += parts.materialFraction / chem.ahew!; // AHEW is quoted on the as-supplied material
    const groupEntries=chem.groups.filter(g=>amine.has(g.group));
    const groupSiteAmounts=groupEntries.map(g=>groupEq(line,g.group,g.group==='amine_primary'?2:1,parts).eq);
    if(groupEntries.length&&groupSiteAmounts.every((v):v is number=>v!==undefined&&Number.isFinite(v))){
      const implied=groupSiteAmounts.reduce((sum,v)=>sum+v,0);
      if(Math.abs(implied-eq)>0.05*Math.max(implied,eq)){
        const basis=groupEntries.every(g=>g.ew!==undefined||g.countKind==='measured')?'measured group data':'group data including nominal counts';
        issues.push(`"${chem.name}": AHEW ${chem.ahew} g/eq (as supplied) differs by more than 5% in N–H site concentration from ${basis} (implied AHEW ${implied>0?(parts.materialFraction/implied).toPrecision(5):'not finite'} g/eq). Enter consistent lot properties. Entered AHEW takes precedence for this N–H stoichiometry; network functionality remains an estimate.`);
      }
    }
  }
  for (const site of side.sites) {
    if (usesAhew && amine.has(site.group)) continue;
    const g = groupEq(line, site.group, site.sites, parts);
    if (!g.present) continue;
    present = true;
    if (g.eq === undefined) {
      unknown = true;
      issues.push(g.reason!);
    } else {
      eq += g.eq;
      byproduct += g.eq * (site.byproductPerSite ?? 0);
    }
  }
  return { eq: unknown ? undefined : eq, byproduct, present };
}

export function computeLineCoefficients(f: Formulation, ctx: CoefficientContext = reactionContext(f)): LineCoefficients[] {
  const resinIds = f.resinLineIds;
  return f.lines.map((line) => {
    const chem = line.chemical;
    const issues: string[] = [];
    const notes: string[] = [];

    const purityAssumed = chem.purity === undefined;
    const purity = (chem.purity ?? 100) / 100;
    if (!(purity > 0 && purity <= 1)) issues.push(`Purity of "${chem.name}" must be between 0 and 100 %.`);
    const solidsContent = (chem.solidsContent ?? 100) / 100;
    if (!(solidsContent > 0 && solidsContent <= 1)) issues.push(`Solids content of "${chem.name}" must be between 0 and 100 %.`);
    const dof = (chem.degreeOfFunctionalization ?? 100) / 100;

    let M = chem.mn ?? chem.mw;
    if (M !== undefined && !(M > 0)) M = undefined;
    let molarMassInferred = false;

    // Stock solution (line level, falls back to the chemical's default stock)
    const st = line.stock;
    let materialFraction = 1;
    let activeFraction = solidsContent * purity;
    let mLPerGram: number | undefined = chem.density && chem.density > 0 ? 1 / chem.density : undefined;
    let stockVolatile = true;
    if (st) {
      stockVolatile = st.solventVolatile ?? true;
      const rho = st.solutionDensity && st.solutionDensity > 0 ? st.solutionDensity : undefined;
      mLPerGram = rho ? 1 / rho : undefined;
      if (st.basis === 'wt_percent') {
        materialFraction = st.value / 100;
      } else if (st.basis === 'g_per_L') {
        if (!rho) issues.push(`Stock solution of "${chem.name}" in g/L requires the solution density.`);
        materialFraction = rho ? st.value / 1000 / rho : NaN;
      } else {
        if (!rho) issues.push(`Stock solution of "${chem.name}" in mol/L requires the solution density.`);
        if (!M) issues.push(`Stock solution of "${chem.name}" in mol/L requires its molar mass.`);
        const act = rho && M ? (st.value * M) / 1000 / rho : NaN;
        materialFraction = act / (solidsContent * purity);
      }
      activeFraction = materialFraction * solidsContent * purity;
      if (!(materialFraction > 0 && materialFraction <= 1)) {
        issues.push(
          `Stock concentration of "${chem.name}" is not physically possible (solute fraction ${(materialFraction * 100).toFixed(2)} % w/w).`,
        );
      }
    }

    // Molar mass inferred from EW × group count (commercial / polydisperse materials)
    if (!M) {
      const g = chem.groups.find((x) => x.ew && x.count);
      if (g) {
        // mol of molecules per g of the EW basis = 1/(count·EW); express per g of active substance
        const perActive = g.ewBasis === 'active' ? 1 : 1 / (solidsContent * purity);
        M = (g.count! * g.ew!) / perActive;
        molarMassInferred = true;
        notes.push(`Molar mass of "${chem.name}" inferred from functionality × EW (${g.count} × ${g.ew} g/eq).`);
      }
    }
    const molPerGram = M ? activeFraction / M : undefined;
    const parts: MassParts = { materialFraction, activeFraction, M, dof };

    // Reaction-dependent equivalents, per reaction subsystem
    const rx: Record<string, ReactionCoefficients> = {};
    let removed = 0;
    let removedUnknown = false;
    for (const r of ctx.reactionsOf(line)) {
      const rm = ctx.models[r.id];
      const rc: ReactionCoefficients = { eqA: 0, eqB: 0, eqPoly: 0, eqCta: 0, onA: false, onB: false, byproductMolPerGram: 0 };
      if (line.role === 'reactive' && (rm.mechanism === 'step' || rm.mechanism === 'self')) {
        const a = sideEq(line, rm.sideA, parts, issues);
        rc.eqA = a.eq;
        rc.onA = a.present;
        rc.byproductMolPerGram += a.byproduct;
        if (rm.mechanism === 'step') {
          const b = sideEq(line, rm.sideB, parts, issues);
          rc.eqB = b.eq;
          rc.onB = b.present;
          rc.byproductMolPerGram += b.byproduct;
        }
      }
      if (rm.polymerizable && line.role === 'reactive') {
        const p = sideEq(line, { label: 'poly', sites: rm.polymerizable }, parts, issues);
        rc.eqPoly = p.eq;
        rc.onA = rc.onA || p.present;
      }
      if (rm.mechanism === 'living' && line.role === 'control_agent') {
        const cg = rm.controlGroup;
        const g = cg ? groupEq(line, cg, 1, parts) : { present: false as const, eq: 0 };
        if (g.present) {
          rc.eqCta = g.eq;
          if (g.eq === undefined) issues.push(g.reason!);
        } else {
          rc.eqCta = molPerGram;
          notes.push(`"${chem.name}" (control agent) has no ${cg ? cg.replace(/_/g, ' ') + ' ' : ''}group entry: one initiating/controlling site per molecule assumed.`);
        }
        rc.onB = true;
      }
      rc.fA = rc.eqA !== undefined && molPerGram ? rc.eqA / molPerGram : undefined;
      rc.fB = rc.eqB !== undefined && molPerGram ? rc.eqB / molPerGram : undefined;
      rc.fPoly = rc.eqPoly !== undefined && molPerGram ? rc.eqPoly / molPerGram : undefined;
      rc.fCta = rc.eqCta !== undefined && molPerGram ? rc.eqCta / molPerGram : undefined;
      rx[r.id] = rc;

      if (rm.byproduct && (r.byproductFate ?? 'removed') === 'removed' && rc.byproductMolPerGram > 0) {
        if (r.byproductExtent === undefined) removedUnknown = true;
        else removed += r.byproductExtent * rc.byproductMolPerGram * rm.byproduct.M;
      }
    }

    // Calculation bases
    const fate = line.processingFate;
    if (fate && !['solvent','additive'].includes(line.role)) issues.push(`Processing fate of "${chem.name}" requires solvent or additive role.`);
    const retainedLiquid = fate === 'retained_liquid';
    // Volatility and processing removal are separate. Explicit false takes precedence.
    const volatileChem = !retainedLiquid && (chem.volatile ?? (line.role === 'solvent' || chem.category === 'solvent'));
    const removedNonvolatile = fate === 'removed' && !volatileChem;
    if (fate === 'removed' && chem.volatile === undefined && !volatileChem) notes.push(`"${chem.name}" is processing-removed; volatility not specified, treated as nonvolatile removal (not included in VOC).`);
    if (chem.volatile === false && line.role === 'additive' && chem.category !== 'solvent' && !fate) issues.push(`"${chem.name}" is nonvolatile; phase is unspecified. Treated as matrix precursor unless designated as retained liquid or processing-removed.`);
    const carrier = materialFraction * (1 - solidsContent);
    const stockSolvent = 1 - materialFraction;
    const solventFrac = (volatileChem ? materialFraction : carrier) + (stockVolatile ? stockSolvent : 0);
    // In explicitly configured lines, a stock solvent marked retained is also a liquid,
    // not polymer matrix. Leave the legacy no-fate behavior unchanged.
    const retainedLiquidFraction = (retainedLiquid ? materialFraction - carrier : 0) + (fate && !stockVolatile ? stockSolvent : 0);
    if (fate) notes.push(`Processing fate of "${chem.name}": ${fate === 'retained_liquid' ? 'material assumed retained as liquid' : 'material assumed removed'}; stock solvent follows its own setting.`);
    const removedNonvolatileFraction = removedNonvolatile ? materialFraction - carrier : 0;
    const solidsFrac = 1 - solventFrac - retainedLiquidFraction - removedNonvolatileFraction;
    const inResin = resinIds ? resinIds.includes(line.id) : line.role === 'reactive' || line.role === 'polymer';
    const nonVolatileMaterial = volatileChem || retainedLiquid || removedNonvolatile ? 0 : materialFraction - carrier;
    const basis: Record<Basis, number> = {
      total: 1,
      solvent: solventFrac,
      solids: solidsFrac,
      reactive: line.role === 'reactive' ? nonVolatileMaterial : 0,
      resin: inResin ? nonVolatileMaterial : 0,
      retained: removedUnknown ? NaN : solidsFrac + retainedLiquidFraction - removed,
    };
    const soluteIn: Record<Basis, boolean> = {
      total: true,
      solvent: volatileChem,
      solids: !volatileChem && !retainedLiquid && !removedNonvolatile,
      reactive: line.role === 'reactive' && !volatileChem && !retainedLiquid && !removedNonvolatile,
      resin: inResin && !volatileChem && !retainedLiquid && !removedNonvolatile,
      retained: !volatileChem && !removedNonvolatile,
    };
    if (purityAssumed && (line.role === 'reactive' || line.role === 'control_agent' || line.role === 'catalyst' || line.role === 'initiator')) {
      notes.push(`Purity of "${chem.name}" not specified — treated as 100 %.`);
    }
    return {
      lineId: line.id,
      name: chem.abbreviation || chem.name,
      materialFraction,
      solidsContent,
      purity,
      purityAssumed,
      activeFraction,
      molarMass: M,
      molarMassInferred,
      molPerGram,
      mLPerGram,
      rx,
      removedByproductPerGram: removedUnknown ? undefined : removed,
      retainedLiquidFraction,
      removedNonvolatileFraction,
      basis,
      soluteIn,
      isReactive: line.role === 'reactive',
      issues,
      notes,
    };
  });
}

/** eq of a functional group (1 site per group, reaction-independent) per g dispensed. */
export function groupEqPerGram(line: FormulationLine, lc: LineCoefficients, group: string): { eq?: number; reason?: string } {
  const r = groupEq(line, group, 1, {
    materialFraction: lc.materialFraction,
    activeFraction: lc.activeFraction,
    M: lc.molarMass,
    dof: (line.chemical.degreeOfFunctionalization ?? 100) / 100,
  });
  return { eq: r.eq, reason: r.reason };
}
