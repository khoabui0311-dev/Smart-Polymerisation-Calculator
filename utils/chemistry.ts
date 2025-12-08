
import { Material, MaterialInput, ReactionFamily, FunctionalGroupType, MixingMode, GelationModel, AdditiveMode } from '../types';

// Map reaction families to active groups on Side A and Side B
export const REACTION_MAP: Record<ReactionFamily, { A: FunctionalGroupType[]; B: FunctionalGroupType[]; name: string }> = {
  [ReactionFamily.AMINE_EPOXY]: {
    A: [FunctionalGroupType.EPOXY],
    B: [FunctionalGroupType.AMINE_PRIMARY, FunctionalGroupType.AMINE_SECONDARY],
    name: "Epoxy-Amine Curing"
  },
  [ReactionFamily.AMINE_ACRYLATE]: {
    A: [FunctionalGroupType.ACRYLATE],
    B: [FunctionalGroupType.AMINE_PRIMARY, FunctionalGroupType.AMINE_SECONDARY],
    name: "Michael Addition (Amine-Acrylate)"
  },
  [ReactionFamily.AMINE_CARBOXYL]: { 
    A: [FunctionalGroupType.CARBOXYL, FunctionalGroupType.ANHYDRIDE],
    B: [FunctionalGroupType.AMINE_PRIMARY, FunctionalGroupType.AMINE_SECONDARY],
    name: "Polyamide (Amine-Acid)"
  },
  [ReactionFamily.OH_ISOCYANATE]: {
    A: [FunctionalGroupType.ISOCYANATE],
    B: [FunctionalGroupType.HYDROXYL],
    name: "Polyurethane (PU)"
  },
  [ReactionFamily.OH_CARBOXYL]: {
    A: [FunctionalGroupType.CARBOXYL, FunctionalGroupType.ANHYDRIDE],
    B: [FunctionalGroupType.HYDROXYL],
    name: "Polyesterification"
  },
  [ReactionFamily.EPOXY_ANHYDRIDE]: {
    A: [FunctionalGroupType.EPOXY],
    B: [FunctionalGroupType.ANHYDRIDE],
    name: "Epoxy-Anhydride Curing"
  },
  [ReactionFamily.EPOXY_HYDROXYL]: { 
    A: [FunctionalGroupType.EPOXY],
    B: [FunctionalGroupType.HYDROXYL],
    name: "Epoxy-Polyol (Etherification)"
  },
  [ReactionFamily.EPOXY_PHENOL]: {
    A: [FunctionalGroupType.EPOXY],
    B: [FunctionalGroupType.PHENOLIC],
    name: "Epoxy-Phenolic"
  },
  [ReactionFamily.EPOXY_THIOL]: {
    A: [FunctionalGroupType.EPOXY],
    B: [FunctionalGroupType.THIOL],
    name: "Epoxy-Thiol"
  },
  [ReactionFamily.THIOL_MICHAEL]: {
    A: [FunctionalGroupType.ACRYLATE, FunctionalGroupType.MALEIMIDE],
    B: [FunctionalGroupType.THIOL],
    name: "Thiol-Michael Addition"
  },
  [ReactionFamily.POLYUREA]: {
    A: [FunctionalGroupType.ISOCYANATE],
    B: [FunctionalGroupType.AMINE_PRIMARY, FunctionalGroupType.AMINE_SECONDARY],
    name: "Polyurea"
  },
  [ReactionFamily.HYDROSILYLATION]: {
    A: [FunctionalGroupType.ACRYLATE, FunctionalGroupType.SILANE], 
    B: [FunctionalGroupType.SILANE],
    name: "Hydrosilylation"
  },
  [ReactionFamily.BENZOXAZINE]: {
    A: [FunctionalGroupType.OTHER], 
    B: [FunctionalGroupType.OTHER],
    name: "Benzoxazine"
  },
  [ReactionFamily.CYANATE_ESTER]: {
    A: [FunctionalGroupType.CYANATE],
    B: [FunctionalGroupType.CYANATE],
    name: "Cyanate Ester"
  },
  [ReactionFamily.BISMALEIMIDE]: {
    A: [FunctionalGroupType.MALEIMIDE],
    B: [FunctionalGroupType.MALEIMIDE],
    name: "Bismaleimide (BMI)"
  },
  [ReactionFamily.POLYISOCYANURATE]: {
    A: [FunctionalGroupType.ISOCYANATE],
    B: [FunctionalGroupType.ISOCYANATE],
    name: "Polyisocyanurate (PIR)"
  },
  [ReactionFamily.FREE_RADICAL]: {
    A: [FunctionalGroupType.ACRYLATE],
    B: [FunctionalGroupType.ACRYLATE], 
    name: "Free Radical Polymerization"
  }
};

export const detectReactionFamily = (materials: Material[]): ReactionFamily => {
  const allGroups = new Set<FunctionalGroupType>();
  materials.forEach(m => m.groups.forEach(g => allGroups.add(g.type)));
  const has = (t: FunctionalGroupType) => allGroups.has(t);

  // Priority detection
  if (has(FunctionalGroupType.CYANATE)) return ReactionFamily.CYANATE_ESTER;
  if (has(FunctionalGroupType.MALEIMIDE) && !has(FunctionalGroupType.THIOL)) return ReactionFamily.BISMALEIMIDE;
  if (has(FunctionalGroupType.SILANE)) return ReactionFamily.HYDROSILYLATION;
  
  // Isocyanate families
  if (has(FunctionalGroupType.ISOCYANATE)) {
    if (has(FunctionalGroupType.AMINE_PRIMARY) || has(FunctionalGroupType.AMINE_SECONDARY)) return ReactionFamily.POLYUREA;
    if (has(FunctionalGroupType.HYDROXYL)) return ReactionFamily.OH_ISOCYANATE;
    return ReactionFamily.POLYISOCYANURATE;
  }

  // Epoxy families
  if (has(FunctionalGroupType.EPOXY)) {
      if (has(FunctionalGroupType.AMINE_PRIMARY) || has(FunctionalGroupType.AMINE_SECONDARY)) return ReactionFamily.AMINE_EPOXY;
      if (has(FunctionalGroupType.ANHYDRIDE)) return ReactionFamily.EPOXY_ANHYDRIDE;
      if (has(FunctionalGroupType.PHENOLIC)) return ReactionFamily.EPOXY_PHENOL;
      if (has(FunctionalGroupType.THIOL)) return ReactionFamily.EPOXY_THIOL;
      if (has(FunctionalGroupType.HYDROXYL)) return ReactionFamily.EPOXY_HYDROXYL;
  }

  // Acid-Base / Polyamide / Polyester
  if (has(FunctionalGroupType.CARBOXYL) || has(FunctionalGroupType.ANHYDRIDE)) {
      if (has(FunctionalGroupType.AMINE_PRIMARY) || has(FunctionalGroupType.AMINE_SECONDARY)) return ReactionFamily.AMINE_CARBOXYL;
      if (has(FunctionalGroupType.HYDROXYL)) return ReactionFamily.OH_CARBOXYL;
  }

  // Others
  if ((has(FunctionalGroupType.AMINE_PRIMARY) || has(FunctionalGroupType.AMINE_SECONDARY)) && has(FunctionalGroupType.ACRYLATE)) return ReactionFamily.AMINE_ACRYLATE;
  if (has(FunctionalGroupType.THIOL) && (has(FunctionalGroupType.ACRYLATE) || has(FunctionalGroupType.MALEIMIDE))) return ReactionFamily.THIOL_MICHAEL;
  if (has(FunctionalGroupType.ACRYLATE)) return ReactionFamily.FREE_RADICAL;

  return ReactionFamily.AMINE_EPOXY;
};

const getReactiveSitesPerGroup = (type: FunctionalGroupType, family: ReactionFamily): number => {
  // AMINE LOGIC
  if (type === FunctionalGroupType.AMINE_PRIMARY) {
    // 2 active sites for Epoxy or Michael Addition
    if (family === ReactionFamily.AMINE_EPOXY || family === ReactionFamily.AMINE_ACRYLATE) return 2;
    // 1 active site for Isocyanate (Urea) or Acid (Amide)
    if (family === ReactionFamily.POLYUREA || family === ReactionFamily.AMINE_CARBOXYL) return 1;
  }
  if (type === FunctionalGroupType.AMINE_SECONDARY) {
    return 1;
  }

  // ANHYDRIDE LOGIC
  // In condensation (Polyester/Polyamide), 1 Anhydride ring opens to dicarboxylic acid behavior (Functionality 2)
  if (type === FunctionalGroupType.ANHYDRIDE && (family === ReactionFamily.OH_CARBOXYL || family === ReactionFamily.AMINE_CARBOXYL)) {
    return 2;
  }

  return 1; 
};

/**
 * Calculates Effective Equivalent Weight.
 * Supports toggle between Scientific (Mw / Sites * Purity) and Industrial (Titrated EEW/AHEW/etc).
 */
export const calculateEEW = (
    material: Material, 
    activeTypes: FunctionalGroupType[], 
    family: ReactionFamily,
    basis: 'scientific' | 'industrial' = 'scientific'
): number => {
  
  const std = material.industrial_standards;

  // INDUSTRIAL MODE: Try to use titrated values first
  if (basis === 'industrial' && std) {
     // 1. Explicit EEW or AHEW
     if (activeTypes.includes(FunctionalGroupType.EPOXY) && std.eew) return std.eew;
     if ((activeTypes.includes(FunctionalGroupType.AMINE_PRIMARY) || activeTypes.includes(FunctionalGroupType.AMINE_SECONDARY)) && std.ahew) return std.ahew;
     
     // 2. Amine Value (mg KOH/g) -> Eq Wt = 56100 / AV
     // Note: This conversion assumes the user provided Total Amine Value used for stoichiometry.
     if ((activeTypes.includes(FunctionalGroupType.AMINE_PRIMARY) || activeTypes.includes(FunctionalGroupType.AMINE_SECONDARY)) && std.amine_value && std.amine_value > 0) {
         return 56100 / std.amine_value;
     }

     // 3. Acid Value (mg KOH/g) -> Eq Wt = 56100 / AV
     if ((activeTypes.includes(FunctionalGroupType.CARBOXYL) || activeTypes.includes(FunctionalGroupType.ANHYDRIDE)) && std.acid_value && std.acid_value > 0) {
         return 56100 / std.acid_value;
     }

     // 4. OH Value (mg KOH/g) -> Eq Wt = 56100 / OHV
     if (activeTypes.includes(FunctionalGroupType.HYDROXYL) && std.oh_value && std.oh_value > 0) {
         return 56100 / std.oh_value;
     }

     // 5. NCO % -> Eq Wt = 4202 / %NCO (Standard NCO equivalent weight)
     if (activeTypes.includes(FunctionalGroupType.ISOCYANATE) && std.isocyanate_percent && std.isocyanate_percent > 0) {
         return 4202 / std.isocyanate_percent;
     }
  }

  // SCIENTIFIC MODE (or Fallback): Mw / (Sites * Purity)
  let totalActiveSites = 0;
  material.groups.forEach(g => {
    if (activeTypes.includes(g.type)) {
      const sitesPerGroup = getReactiveSitesPerGroup(g.type, family);
      totalActiveSites += g.count * sitesPerGroup;
    }
  });

  if (totalActiveSites === 0) return Infinity;
  return material.mw / (totalActiveSites * (material.purity_percent / 100));
};

export const calculateFunctionality = (material: Material, activeTypes: FunctionalGroupType[], family: ReactionFamily): number => {
  let f = 0;
  material.groups.forEach(g => {
    if (activeTypes.includes(g.type)) {
      const sitesPerGroup = getReactiveSitesPerGroup(g.type, family);
      f += g.count * sitesPerGroup;
    }
  });
  return f;
};

export const autoAssignRole = (material: Material, family: ReactionFamily): 'A' | 'B' | 'Additive' | 'Catalyst' => {
  const config = REACTION_MAP[family];
  const hasA = material.groups.some(g => config.A.includes(g.type));
  if (hasA) return 'A';
  const hasB = material.groups.some(g => config.B.includes(g.type));
  if (hasB) return 'B';
  return 'Additive';
};

const resolveSideMix = (
  materials: MaterialInput[],
  activeTypes: FunctionalGroupType[],
  family: ReactionFamily
): { materials: MaterialInput[], totalEq: number, totalMass: number, avgF: number, totalMoles: number } => {
  
  if (materials.length === 0) return { materials: [], totalEq: 0, totalMass: 0, avgF: 0, totalMoles: 0 };

  // 1. Determine Moles/Mass based on user input mode
  let tempMaterials = materials.map(m => {
    let eew: number;
    let f: number;

    // Check for Functionality Override (Manual user adjustment)
    if (m.functionality_override !== undefined && m.functionality_override >= 0) {
        f = m.functionality_override;
        // Recalculate EEW based on override f (EEW = Mw / (f * purity))
        // This ensures stoichiometry matches the user's manual "Active Sites" definition
        if (f === 0) eew = Infinity;
        else eew = m.mw / (f * (m.purity_percent / 100));
    } else {
        // Standard Calculation
        eew = calculateEEW(m, activeTypes, family, m.calculation_basis || 'scientific');
        f = calculateFunctionality(m, activeTypes, family);
    }

    const val = m.mix_ratio || 0;
    const mode = m.mixing_mode || 'mass_ratio'; 

    let relativeMass = 0;
    let relativeMoles = 0;
    let relativeEq = 0;

    if (mode === 'mass_ratio') {
      relativeMass = val;
      relativeMoles = relativeMass / m.mw;
      relativeEq = relativeMass / eew;
    } else if (mode === 'molar_ratio') {
      relativeMoles = val;
      relativeMass = relativeMoles * m.mw;
      relativeEq = relativeMass / eew;
    } else if (mode === 'volume_ratio') {
      const vol = val;
      relativeMass = vol * m.density;
      relativeMoles = relativeMass / m.mw;
      relativeEq = relativeMass / eew;
    } else if (mode === 'equivalent_percent') {
      relativeEq = val; 
      relativeMass = relativeEq * eew;
      relativeMoles = relativeMass / m.mw;
    }

    return {
      ...m,
      calculated_eew: eew,
      calculated_f: f,
      _tempMass: relativeMass,
      _tempEq: relativeEq,
      _tempMoles: relativeMoles
    };
  });

  const totalTempEq = tempMaterials.reduce((sum, m) => sum + m._tempEq, 0);

  if (totalTempEq === 0) {
    return { materials: tempMaterials, totalEq: 0, totalMass: 0, avgF: 0, totalMoles: 0 };
  }

  // 2. Normalize to exactly 1.0 Total Equivalent for this Side
  const normalizationFactor = 1 / totalTempEq;

  const normalizedMaterials = tempMaterials.map(m => {
    const finalEq = m._tempEq * normalizationFactor;
    const finalMass = m._tempMass * normalizationFactor;
    const finalMoles = m._tempMoles * normalizationFactor;
    
    return {
      ...m,
      calculated_mass: finalMass, 
      calculated_eq: finalEq,
      calculated_moles_molecules: finalMoles,
      contribution_percent: (finalEq / 1) * 100 
    };
  });

  // Calculate Weighted Average Functionality
  const sum_ni_fi = normalizedMaterials.reduce((sum, m) => sum + ((m.calculated_moles_molecules || 0) * (m.calculated_f || 0)), 0);
  const sum_ni_fi_sq = normalizedMaterials.reduce((sum, m) => sum + ((m.calculated_moles_molecules || 0) * (m.calculated_f || 0) ** 2), 0);
  
  const avgF = sum_ni_fi > 0 ? sum_ni_fi_sq / sum_ni_fi : 0;
  
  const massPerEq = normalizedMaterials.reduce((sum, m) => sum + (m.calculated_mass || 0), 0);
  const totalMolesPerEq = normalizedMaterials.reduce((sum, m) => sum + (m.calculated_moles_molecules || 0), 0);

  return { materials: normalizedMaterials, totalEq: 1, totalMass: massPerEq, avgF, totalMoles: totalMolesPerEq };
};


export const runFormulation = (
  family: ReactionFamily,
  materials: MaterialInput[],
  target_r: number, 
  target_total_mass: number,
  gelationModel: GelationModel = GelationModel.FLORY_STOCKMAYER,
  modelCorrectionFactor: number = 1.0 
): { results: MaterialInput[]; summary: any; chartData: any[]; warnings: string[] } => {
  
  const activeTypes = REACTION_MAP[family];
  const warnings: string[] = [];
  
  const sideA = materials.filter(m => m.role === 'A');
  const sideB = materials.filter(m => m.role === 'B');
  const additives = materials.filter(m => m.role === 'Additive');
  const catalysts = materials.filter(m => m.role === 'Catalyst');

  // 1. Resolve Side A 
  const resA = resolveSideMix(sideA, activeTypes.A, family);
  
  // 2. Resolve Side B 
  const resB = resolveSideMix(sideB, activeTypes.B, family);

  // Warning Checks
  if (sideA.length > 0 && resA.avgF === 0) {
      warnings.push(`Side A contains materials, but none have the required functional groups (${activeTypes.A.map(t => t.replace('_',' ')).join(', ')}).`);
  }
  if (sideB.length > 0 && resB.avgF === 0) {
      warnings.push(`Side B contains materials, but none have the required functional groups (${activeTypes.B.map(t => t.replace('_',' ')).join(', ')}).`);
  }

  // 3. Apply Stoichiometry (Target r)
  const rawMassA = resA.totalMass * target_r; 
  const rawMassB = resB.totalMass * 1.0;      
  
  const rawMolesA = resA.totalMoles * target_r;
  const rawMolesB = resB.totalMoles * 1.0;
  const rawTotalEqA = target_r;
  const rawTotalEqB = 1.0;

  const binderMass = rawMassA + rawMassB;     
  
  // 4. Handle Additives and Catalysts
  let rawMassAdditives = 0;
  let rawMassCatalysts = 0;
  
  // Process Additives
  const processedAdditives = additives.map(m => {
      let massContrib = 0;
      const val = m.mix_ratio;
      
      if (m.additive_mode === AdditiveMode.WEIGHT_PERCENT) {
          if (val < 100) {
              massContrib = binderMass * (val / (100 - val));
          }
      } else if (m.additive_mode === AdditiveMode.VOLUME_PERCENT) {
          let vA = 0, vB = 0;
          sideA.forEach((mat, i) => vA += (resA.materials[i].calculated_mass || 0) * target_r / mat.density);
          sideB.forEach((mat, i) => vB += (resB.materials[i].calculated_mass || 0) * 1.0 / mat.density);
          const rawVolBinder = vA + vB;
          
          if (val < 100) {
            const reqVolAdd = rawVolBinder * (val / (100 - val));
            massContrib = reqVolAdd * m.density;
          }
      } else {
          // Default to PHR 
          massContrib = binderMass * (val / 100);
      }
      
      rawMassAdditives += massContrib;
      return { ...m, _tempMass: massContrib };
  });

  // Process Catalysts 
  const processedCatalysts = catalysts.map(m => {
    let massContrib = 0;
    const val = m.mix_ratio;
    const mode = m.additive_mode || AdditiveMode.PHR;

    if (mode === AdditiveMode.MOL_PERCENT_GROUPS_TOTAL) {
      const molesCat = (rawTotalEqA + rawTotalEqB) * (val / 100);
      massContrib = molesCat * m.mw;
    } else if (mode === AdditiveMode.MOL_PERCENT_GROUPS_A) {
      const molesCat = rawTotalEqA * (val / 100);
      massContrib = molesCat * m.mw;
    } else if (mode === AdditiveMode.MOL_PERCENT_GROUPS_B) {
      const molesCat = rawTotalEqB * (val / 100);
      massContrib = molesCat * m.mw;
    } else if (mode === AdditiveMode.WEIGHT_PERCENT) {
      if (val < 100) massContrib = binderMass * (val / (100 - val));
    } else if (mode === AdditiveMode.VOLUME_PERCENT) {
       let vA = 0, vB = 0;
       sideA.forEach((mat, i) => vA += (resA.materials[i].calculated_mass || 0) * target_r / mat.density);
       sideB.forEach((mat, i) => vB += (resB.materials[i].calculated_mass || 0) * 1.0 / mat.density);
       const rawVolBinder = vA + vB;
       if (val < 100) {
         const reqVolCat = rawVolBinder * (val / (100 - val));
         massContrib = reqVolCat * m.density;
       }
    } else {
      // PHR
      massContrib = binderMass * (val / 100);
    }

    rawMassCatalysts += massContrib;
    return { ...m, _tempMass: massContrib };
  });

  const totalRawMass = binderMass + rawMassAdditives + rawMassCatalysts;
  
  // 5. Scale entire formulation to Target Total Mass
  const scaleFactor = target_total_mass / (totalRawMass || 1);

  let totalCost = 0;
  const finalMaterials: MaterialInput[] = [];

  const pushMaterial = (m: MaterialInput, rawMass: number, rawMoles: number) => {
    const realMass = rawMass * scaleFactor;
    const realMoles = realMass / m.mw;
    const realVol = realMass / m.density;
    totalCost += (realMass / 1000) * m.cost_per_kg;
    
    // Recalculate group moles for final output
    let activeGroupCount = 0;
    if (m.role === 'A') {
      m.groups.forEach(g => { if (activeTypes.A.includes(g.type)) activeGroupCount += g.count; });
    } else if (m.role === 'B') {
      m.groups.forEach(g => { if (activeTypes.B.includes(g.type)) activeGroupCount += g.count; });
    }
    const realMolesGroups = realMoles * activeGroupCount;

    finalMaterials.push({
      ...m,
      calculated_mass: realMass,
      calculated_vol: realVol,
      calculated_moles_molecules: realMoles,
      calculated_moles_groups: realMolesGroups
    });
  };

  // Finalize A
  resA.materials.forEach(m => pushMaterial(m, (m.calculated_mass || 0) * target_r, (m.calculated_moles_molecules || 0) * target_r));
  // Finalize B
  resB.materials.forEach(m => pushMaterial(m, (m.calculated_mass || 0) * 1.0, (m.calculated_moles_molecules || 0) * 1.0));
  // Finalize Additives
  processedAdditives.forEach(m => pushMaterial(m, m._tempMass, 0));
  // Finalize Catalysts
  processedCatalysts.forEach(m => pushMaterial(m, m._tempMass, 0));

  // --- Gel Point Calculation ---
  let gel_point: number | null = null;
  const fa = resA.avgF;
  const fb = resB.avgF;

  // FREE RADICAL or HOMOPOLYMERIZATION Logic
  const isHomopolymerization = family === ReactionFamily.FREE_RADICAL || 
                               family === ReactionFamily.CYANATE_ESTER || 
                               family === ReactionFamily.POLYISOCYANURATE || 
                               family === ReactionFamily.BISMALEIMIDE; 

  if (isHomopolymerization) {
      let num_eff = 0;
      let den_eff = 0;
      
      finalMaterials.forEach(m => {
         if (m.role === 'A' || m.role === 'B') {
             const ni = m.calculated_moles_molecules || 0;
             const fi = (m.calculated_f || 0) * 2; // Treat double bonds/rings as bifunctional in chain growth
             num_eff += ni * (fi ** 2);
             den_eff += ni * fi;
         }
      });
      
      const fw_eff = den_eff > 0 ? num_eff / den_eff : 0;

      if (fw_eff > 2) {
          gel_point = 1 / (fw_eff - 1);
      } else {
          gel_point = null; 
      }

  } else if (fa > 1 && fb > 1) {
    // STEP GROWTH Logic (Flory-Stockmayer)
    if (gelationModel === GelationModel.CAROTHERS) {
      // Carothers Equation
      const molesA_total = resA.totalMoles * target_r; 
      const molesB_total = resB.totalMoles * 1.0; 
      const eqA_total = target_r;
      const eqB_total = 1.0;
      
      const total_moles_molecules = molesA_total + molesB_total;
      const total_eq_groups = eqA_total + eqB_total;
      
      const f_avg_total = total_moles_molecules > 0 ? total_eq_groups / total_moles_molecules : 0;
      
      gel_point = f_avg_total > 0 ? 2 / f_avg_total : null;
      
    } else {
      // Flory-Stockmayer (Default) or Corrected
      const denom = Math.sqrt(target_r * (fa - 1) * (fb - 1));
      let theoretical_pc = denom > 0 ? 1 / denom : null;
      
      if (theoretical_pc !== null) {
        if (gelationModel === GelationModel.CORRECTED) {
          gel_point = theoretical_pc * modelCorrectionFactor;
        } else {
          gel_point = theoretical_pc;
        }
      }
    }
    
    if (gel_point && gel_point > 1) gel_point = null; 
  }

  // Chart Data Generation
  const chartData = [];
  
  if (isHomopolymerization) {
      // No chart for homopolymerization yet
  } else {
    // Standard Step Growth Plot
    for (let r = 0.8; r <= 1.25; r += 0.05) {
        let pc: number | null = null;
        
        if (gelationModel === GelationModel.CAROTHERS) {
            const molesA_loop = resA.totalMoles * r;
            const molesB_loop = resB.totalMoles * 1.0;
            const eqA_loop = r;
            const eqB_loop = 1.0;
            const f_loop = (eqA_loop + eqB_loop) / (molesA_loop + molesB_loop);
            pc = f_loop > 0 ? 2 / f_loop : null;
        } else {
            // Flory
            if (fa > 1 && fb > 1) {
                const d = Math.sqrt(r * (fa - 1) * (fb - 1));
                pc = d > 0 ? 1 / d : null;
                if (gelationModel === GelationModel.CORRECTED && pc) {
                   pc = pc * modelCorrectionFactor;
                }
            }
        }
        
        if (pc && pc > 1) pc = null; 
        chartData.push({ r: parseFloat(r.toFixed(2)), pc: pc ? parseFloat(pc.toFixed(3)) : null });
    }
  }

  return {
    results: finalMaterials,
    summary: {
      total_mass: target_total_mass,
      total_cost: totalCost,
      avg_f_a: fa,
      avg_f_b: fb,
      gel_point
    },
    chartData,
    warnings
  };
};
