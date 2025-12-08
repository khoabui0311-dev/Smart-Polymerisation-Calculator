
import { Material, MaterialInput, ReactionFamily, FunctionalGroupType, MixingMode, GelationModel, AdditiveMode, ReactionModelConfig } from '../types';

// COMPLETE MAP OF REACTION BEHAVIORS
// This acts as the "Standard Library" of reactions
export const REACTION_CONFIGS: Record<ReactionFamily, ReactionModelConfig> = {
  [ReactionFamily.AMINE_EPOXY]: {
    id: ReactionFamily.AMINE_EPOXY, name: "Epoxy-Amine Curing",
    activeGroups: { A: [FunctionalGroupType.EPOXY], B: [FunctionalGroupType.AMINE_PRIMARY, FunctionalGroupType.AMINE_SECONDARY] },
    primaryAmineSites: 2, anhydrideSites: 1, isChainGrowth: false
  },
  [ReactionFamily.AMINE_ACRYLATE]: {
    id: ReactionFamily.AMINE_ACRYLATE, name: "Michael Addition (Amine-Acrylate)",
    activeGroups: { A: [FunctionalGroupType.ACRYLATE], B: [FunctionalGroupType.AMINE_PRIMARY, FunctionalGroupType.AMINE_SECONDARY] },
    primaryAmineSites: 2, anhydrideSites: 1, isChainGrowth: false
  },
  [ReactionFamily.AMINE_CARBOXYL]: {
    id: ReactionFamily.AMINE_CARBOXYL, name: "Polyamide (Amine-Acid)",
    activeGroups: { A: [FunctionalGroupType.CARBOXYL, FunctionalGroupType.ANHYDRIDE], B: [FunctionalGroupType.AMINE_PRIMARY, FunctionalGroupType.AMINE_SECONDARY] },
    primaryAmineSites: 1, anhydrideSites: 2, isChainGrowth: false
  },
  [ReactionFamily.OH_ISOCYANATE]: {
    id: ReactionFamily.OH_ISOCYANATE, name: "Polyurethane (PU)",
    activeGroups: { A: [FunctionalGroupType.ISOCYANATE], B: [FunctionalGroupType.HYDROXYL] },
    primaryAmineSites: 1, anhydrideSites: 1, isChainGrowth: false
  },
  [ReactionFamily.OH_CARBOXYL]: {
    id: ReactionFamily.OH_CARBOXYL, name: "Polyesterification",
    activeGroups: { A: [FunctionalGroupType.CARBOXYL, FunctionalGroupType.ANHYDRIDE], B: [FunctionalGroupType.HYDROXYL] },
    primaryAmineSites: 1, anhydrideSites: 2, isChainGrowth: false
  },
  [ReactionFamily.EPOXY_ANHYDRIDE]: {
    id: ReactionFamily.EPOXY_ANHYDRIDE, name: "Epoxy-Anhydride Curing",
    activeGroups: { A: [FunctionalGroupType.EPOXY], B: [FunctionalGroupType.ANHYDRIDE] },
    primaryAmineSites: 1, anhydrideSites: 1, isChainGrowth: false 
  },
  [ReactionFamily.EPOXY_HYDROXYL]: {
    id: ReactionFamily.EPOXY_HYDROXYL, name: "Epoxy-Polyol (Etherification)",
    activeGroups: { A: [FunctionalGroupType.EPOXY], B: [FunctionalGroupType.HYDROXYL] },
    primaryAmineSites: 1, anhydrideSites: 1, isChainGrowth: false
  },
  [ReactionFamily.EPOXY_PHENOL]: {
    id: ReactionFamily.EPOXY_PHENOL, name: "Epoxy-Phenolic",
    activeGroups: { A: [FunctionalGroupType.EPOXY], B: [FunctionalGroupType.PHENOLIC] },
    primaryAmineSites: 1, anhydrideSites: 1, isChainGrowth: false
  },
  [ReactionFamily.EPOXY_THIOL]: {
    id: ReactionFamily.EPOXY_THIOL, name: "Epoxy-Thiol",
    activeGroups: { A: [FunctionalGroupType.EPOXY], B: [FunctionalGroupType.THIOL] },
    primaryAmineSites: 1, anhydrideSites: 1, isChainGrowth: false
  },
  [ReactionFamily.THIOL_MICHAEL]: {
    id: ReactionFamily.THIOL_MICHAEL, name: "Thiol-Michael Addition",
    activeGroups: { A: [FunctionalGroupType.ACRYLATE, FunctionalGroupType.MALEIMIDE], B: [FunctionalGroupType.THIOL] },
    primaryAmineSites: 1, anhydrideSites: 1, isChainGrowth: false
  },
  [ReactionFamily.POLYUREA]: {
    id: ReactionFamily.POLYUREA, name: "Polyurea",
    activeGroups: { A: [FunctionalGroupType.ISOCYANATE], B: [FunctionalGroupType.AMINE_PRIMARY, FunctionalGroupType.AMINE_SECONDARY] },
    primaryAmineSites: 1, anhydrideSites: 1, isChainGrowth: false
  },
  [ReactionFamily.HYDROSILYLATION]: {
    id: ReactionFamily.HYDROSILYLATION, name: "Hydrosilylation",
    activeGroups: { A: [FunctionalGroupType.ACRYLATE, FunctionalGroupType.SILANE], B: [FunctionalGroupType.SILANE] },
    primaryAmineSites: 1, anhydrideSites: 1, isChainGrowth: false
  },
  [ReactionFamily.BENZOXAZINE]: {
    id: ReactionFamily.BENZOXAZINE, name: "Benzoxazine",
    activeGroups: { A: [FunctionalGroupType.OTHER], B: [FunctionalGroupType.OTHER] },
    primaryAmineSites: 1, anhydrideSites: 1, isChainGrowth: true 
  },
  [ReactionFamily.CYANATE_ESTER]: {
    id: ReactionFamily.CYANATE_ESTER, name: "Cyanate Ester",
    activeGroups: { A: [FunctionalGroupType.CYANATE], B: [FunctionalGroupType.CYANATE] },
    primaryAmineSites: 1, anhydrideSites: 1, isChainGrowth: true
  },
  [ReactionFamily.BISMALEIMIDE]: {
    id: ReactionFamily.BISMALEIMIDE, name: "Bismaleimide (BMI)",
    activeGroups: { A: [FunctionalGroupType.MALEIMIDE], B: [FunctionalGroupType.MALEIMIDE] },
    primaryAmineSites: 1, anhydrideSites: 1, isChainGrowth: true
  },
  [ReactionFamily.POLYISOCYANURATE]: {
    id: ReactionFamily.POLYISOCYANURATE, name: "Polyisocyanurate (PIR)",
    activeGroups: { A: [FunctionalGroupType.ISOCYANATE], B: [FunctionalGroupType.ISOCYANATE] },
    primaryAmineSites: 1, anhydrideSites: 1, isChainGrowth: true
  },
  [ReactionFamily.FREE_RADICAL]: {
    id: ReactionFamily.FREE_RADICAL, name: "Free Radical Polymerization",
    activeGroups: { A: [FunctionalGroupType.ACRYLATE], B: [FunctionalGroupType.ACRYLATE] },
    primaryAmineSites: 1, anhydrideSites: 1, isChainGrowth: true
  }
};

// Legacy Map for compatibility with UI dropdowns that might expect the old structure
// But the UI should ideally consume REACTION_CONFIGS values directly
export const REACTION_MAP = Object.fromEntries(
    Object.values(REACTION_CONFIGS).map(c => [c.id, { A: c.activeGroups.A, B: c.activeGroups.B, name: c.name }])
);

// Helper to merge custom models with built-ins
export const getReactionConfig = (id: string, customModels: ReactionModelConfig[] = []): ReactionModelConfig => {
    // Check custom first
    const custom = customModels.find(c => c.id === id);
    if (custom) return custom;
    // Then built-in
    return REACTION_CONFIGS[id as ReactionFamily] || REACTION_CONFIGS[ReactionFamily.AMINE_EPOXY];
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

const getReactiveSitesPerGroup = (type: FunctionalGroupType, config: ReactionModelConfig): number => {
  // AMINE LOGIC
  if (type === FunctionalGroupType.AMINE_PRIMARY) {
    return config.primaryAmineSites;
  }
  if (type === FunctionalGroupType.AMINE_SECONDARY) {
    return 1;
  }
  // ANHYDRIDE LOGIC
  if (type === FunctionalGroupType.ANHYDRIDE) {
    return config.anhydrideSites;
  }
  return 1; 
};

/**
 * Calculates Effective Equivalent Weight.
 */
export const calculateEEW = (
    material: Material, 
    activeTypes: FunctionalGroupType[], 
    config: ReactionModelConfig, 
    basis: 'scientific' | 'industrial' = 'scientific'
): number => {
  
  const std = material.industrial_standards;

  // INDUSTRIAL MODE: Try to use titrated values first
  if (basis === 'industrial' && std) {
     if (activeTypes.includes(FunctionalGroupType.EPOXY) && std.eew) return std.eew;
     if ((activeTypes.includes(FunctionalGroupType.AMINE_PRIMARY) || activeTypes.includes(FunctionalGroupType.AMINE_SECONDARY)) && std.ahew) return std.ahew;
     if ((activeTypes.includes(FunctionalGroupType.AMINE_PRIMARY) || activeTypes.includes(FunctionalGroupType.AMINE_SECONDARY)) && std.amine_value && std.amine_value > 0) return 56100 / std.amine_value;
     if ((activeTypes.includes(FunctionalGroupType.CARBOXYL) || activeTypes.includes(FunctionalGroupType.ANHYDRIDE)) && std.acid_value && std.acid_value > 0) return 56100 / std.acid_value;
     if (activeTypes.includes(FunctionalGroupType.HYDROXYL) && std.oh_value && std.oh_value > 0) return 56100 / std.oh_value;
     if (activeTypes.includes(FunctionalGroupType.ISOCYANATE) && std.isocyanate_percent && std.isocyanate_percent > 0) return 4202 / std.isocyanate_percent;
  }

  // SCIENTIFIC MODE
  let totalActiveSites = 0;
  material.groups.forEach(g => {
    if (activeTypes.includes(g.type)) {
      const sitesPerGroup = getReactiveSitesPerGroup(g.type, config);
      totalActiveSites += g.count * sitesPerGroup;
    }
  });

  if (totalActiveSites === 0) return Infinity;
  return material.mw / (totalActiveSites * (material.purity_percent / 100));
};

export const calculateFunctionality = (material: Material, activeTypes: FunctionalGroupType[], config: ReactionModelConfig): number => {
  let f = 0;
  material.groups.forEach(g => {
    if (activeTypes.includes(g.type)) {
      const sitesPerGroup = getReactiveSitesPerGroup(g.type, config);
      f += g.count * sitesPerGroup;
    }
  });
  return f;
};

export const autoAssignRole = (material: Material, config: ReactionModelConfig): 'A' | 'B' | 'Additive' | 'Catalyst' => {
  const hasA = material.groups.some(g => config.activeGroups.A.includes(g.type));
  if (hasA) return 'A';
  const hasB = material.groups.some(g => config.activeGroups.B.includes(g.type));
  if (hasB) return 'B';
  return 'Additive';
};

const resolveSideMix = (
  materials: MaterialInput[],
  activeTypes: FunctionalGroupType[],
  config: ReactionModelConfig
): { materials: MaterialInput[], totalEq: number, totalMass: number, avgF: number, totalMoles: number } => {
  
  if (materials.length === 0) return { materials: [], totalEq: 0, totalMass: 0, avgF: 0, totalMoles: 0 };

  // 1. Determine Moles/Mass based on user input mode
  let tempMaterials = materials.map(m => {
    let eew: number;
    let f: number;

    // Check for Functionality Override (Manual user adjustment)
    if (m.functionality_override !== undefined && m.functionality_override >= 0) {
        f = m.functionality_override;
        if (f === 0) eew = Infinity;
        else eew = m.mw / (f * (m.purity_percent / 100));
    } else {
        // Standard Calculation
        eew = calculateEEW(m, activeTypes, config, m.calculation_basis || 'scientific');
        f = calculateFunctionality(m, activeTypes, config);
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
  config: ReactionModelConfig, // Changed signature: takes Config object now
  materials: MaterialInput[],
  target_r: number, 
  target_total_mass: number,
  gelationModel: GelationModel = GelationModel.FLORY_STOCKMAYER,
  modelCorrectionFactor: number = 1.0 
): { results: MaterialInput[]; summary: any; chartData: any[]; warnings: string[] } => {
  
  const activeTypes = config.activeGroups;
  const warnings: string[] = [];
  
  const sideA = materials.filter(m => m.role === 'A');
  const sideB = materials.filter(m => m.role === 'B');
  const additives = materials.filter(m => m.role === 'Additive');
  const catalysts = materials.filter(m => m.role === 'Catalyst');

  // 1. Resolve Side A 
  const resA = resolveSideMix(sideA, activeTypes.A, config);
  
  // 2. Resolve Side B 
  const resB = resolveSideMix(sideB, activeTypes.B, config);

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

  // Use the configuration flag for Chain Growth logic instead of hardcoded family check
  if (config.isChainGrowth) {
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
  
  if (config.isChainGrowth) {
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
