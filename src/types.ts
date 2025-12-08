
export enum FunctionalGroupType {
  AMINE_PRIMARY = 'amine_primary',
  AMINE_SECONDARY = 'amine_secondary',
  HYDROXYL = 'hydroxyl',
  EPOXY = 'epoxy',
  CARBOXYL = 'carboxyl',
  ISOCYANATE = 'isocyanate',
  ANHYDRIDE = 'anhydride',
  ACRYLATE = 'acrylate',
  THIOL = 'thiol',
  PHENOLIC = 'phenolic',
  MALEIMIDE = 'maleimide',
  CYANATE = 'cyanate',
  SILANE = 'silane',
  OTHER = 'other'
}

export enum ReactionFamily {
  AMINE_EPOXY = 'amine_epoxy',
  AMINE_ACRYLATE = 'amine_acrylate', // Michael Addition
  AMINE_CARBOXYL = 'amine_carboxyl', // New: Polyamide
  OH_ISOCYANATE = 'oh_isocyanate',
  OH_CARBOXYL = 'oh_carboxyl',
  EPOXY_ANHYDRIDE = 'epoxy_anhydride',
  EPOXY_HYDROXYL = 'epoxy_hydroxyl', // New: Polyol/Etherification
  EPOXY_PHENOL = 'epoxy_phenol',
  EPOXY_THIOL = 'epoxy_thiol',
  THIOL_MICHAEL = 'thiol_michael', // Thiol-Ene / Thiol-Michael
  POLYUREA = 'polyurea', // Isocyanate-Amine
  HYDROSILYLATION = 'hydrosilylation',
  BENZOXAZINE = 'benzoxazine',
  CYANATE_ESTER = 'cyanate_ester',
  BISMALEIMIDE = 'bismaleimide',
  POLYISOCYANURATE = 'polyisocyanurate',
  FREE_RADICAL = 'free_radical' // Acrylates homopolymerization
}

export enum GelationModel {
  FLORY_STOCKMAYER = 'flory_stockmayer',
  CAROTHERS = 'carothers',
  CORRECTED = 'corrected' // Account for steric hindrance / non-ideality
}

export interface FunctionalGroup {
  type: FunctionalGroupType;
  count: number;
}

export interface IndustrialStandards {
  eew?: number;        // Epoxy Equivalent Weight (g/eq)
  ahew?: number;       // Amine Hydrogen Equivalent Weight (g/eq)
  amine_value?: number;// mg KOH/g
  acid_value?: number; // mg KOH/g
  oh_value?: number;   // mg KOH/g
  isocyanate_percent?: number; // NCO %
}

export type MaterialCategory = 'monomer' | 'catalyst' | 'additive';

export interface Material {
  id: string;
  name: string;
  batch: string;
  supplier: string;
  mw: number;
  density: number;
  purity_percent: number;
  cost_per_kg: number;
  groups: FunctionalGroup[];
  industrial_standards?: IndustrialStandards;
  notes?: string;
  created_at: string;
  isFavorite?: boolean;
  category?: MaterialCategory;
}

export type MixingMode = 'molar_ratio' | 'mass_ratio' | 'volume_ratio' | 'equivalent_percent';

// Extended modes for Additives and Catalysts (Enum)
export enum AdditiveMode {
  PHR = 'phr',                                   // Parts per Hundred Resin (Mass)
  WEIGHT_PERCENT = 'weight_percent',             // % of Total Mass
  VOLUME_PERCENT = 'volume_percent',             // % of Total Volume
  MOL_PERCENT_GROUPS_TOTAL = 'mol_percent_groups_total', // Mol Catalyst / Total Functional Groups (EqA + EqB)
  MOL_PERCENT_GROUPS_A = 'mol_percent_groups_A',       // Mol Catalyst / Functional Groups Side A (EqA)
  MOL_PERCENT_GROUPS_B = 'mol_percent_groups_B'        // Mol Catalyst / Functional Groups Side B (EqB)
}

export interface MaterialInput extends Material {
  instanceId: string; // Unique ID for this specific instance in the calculation
  role: 'A' | 'B' | 'Additive' | 'Catalyst';
  manual_role_override?: boolean; // If true, auto-assign logic skips this material
  
  // User Input
  mix_ratio: number; // The generic value entered by user
  mixing_mode?: MixingMode; // Specific mixing mode for this material (A/B)
  additive_mode?: AdditiveMode; // Specific for additives/catalysts
  
  // Calculation Basis
  calculation_basis?: 'scientific' | 'industrial'; // Default scientific (Mw) vs Industrial (EEW/Titration)
  functionality_override?: number; // User manually sets f, overriding calculated value

  // Calculated values
  calculated_mass?: number;
  calculated_vol?: number;
  calculated_moles_molecules?: number; // Moles of the whole molecule
  calculated_moles_groups?: number;    // Moles of the active functional group
  calculated_eq?: number;              // Active Equivalents contributed
  calculated_eew?: number;             // Effective Equivalent Weight used
  calculated_f?: number;               // Functionality used
  
  // Analysis
  contribution_percent?: number;       // % of the side's total active groups this material provides
}

// NEW: Configuration object for any reaction model (built-in or custom)
export interface ReactionModelConfig {
  id: string; // ReactionFamily enum or custom UUID
  name: string;
  activeGroups: {
    A: FunctionalGroupType[];
    B: FunctionalGroupType[];
  };
  // Logic Rules
  primaryAmineSites: 1 | 2;    // Does NH2 count as 1 or 2?
  anhydrideSites: 1 | 2;       // Does Anhydride count as 1 or 2?
  isChainGrowth: boolean;      // Uses different gelation math
  isCustom?: boolean;
}

export interface CalculationResult {
  id: string;
  name: string;
  reaction_family: string; // Changed from Enum to string to support Custom Models
  target_r: number;
  target_mass: number;
  total_cost: number;
  gel_point: number | null;
  gelation_model: GelationModel;
  model_correction_factor?: number; // For steric/end-group effects
  avg_functionality_a: number;
  avg_functionality_b: number;
  materials_snapshot: MaterialInput[];
  created_at: string;
  chart_data: Array<{ r: number; pc: number | null }>;
}
