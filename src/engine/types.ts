/**
 * Core data model for PolyLab AI.
 *
 * Conventions
 *  - All stored numeric quantities are in engine base units: g, mL, mol, eq (see units.ts).
 *  - Optional numeric fields that are `undefined` mean "unknown". The engine never substitutes
 *    an invented value for an unknown property; a calculation that needs it reports an error.
 *  - Equivalent weights (EW) stored on a chemical refer to the material *as supplied*
 *    (g of material as received per mol of reactive group). Purity is therefore NOT applied
 *    again to a measured EW (it already reflects the real material).
 */

export type ChemicalKind = 'small_molecule' | 'oligomer' | 'polymer' | 'mixture';

export type ChemicalCategory =
  | 'monomer'
  | 'crosslinker'
  | 'chain_extender'
  | 'oligomer'
  | 'polymer'
  | 'catalyst'
  | 'initiator'
  | 'photoinitiator'
  | 'raft_agent'
  | 'atrp_initiator'
  | 'ligand'
  | 'solvent'
  | 'filler'
  | 'additive'
  | 'other';

/** Functional group content of a chemical. */
export interface GroupEntry {
  /** Functional group id (built-in or custom, see groups.ts). Identity only — how many reactive
   *  sites a group provides is defined by each reaction model, never stored here. */
  group: string;
  /** Number of groups per molecule. Unknown → undefined. */
  count?: number;
  /** 'nominal' = from the chemical structure; 'measured' = measured average (may be non-integer). */
  countKind?: 'nominal' | 'measured';
  /**
   * Measured equivalent weight of this group: g of material per mol of GROUP.
   * When present it overrides the M/(count·purity) calculation for equivalents.
   */
  ew?: number;
  /**
   * Basis of `ew`: 'as_supplied' (default — the material as received, impurities/solvent included;
   * purity and solids content are then NOT applied again) or 'active' (per g of pure active substance).
   */
  ewBasis?: 'as_supplied' | 'active';
  /** Where the EW value came from (e.g. "CoA lot 1234, titration", "OH value 112 mg KOH/g"). */
  ewSource?: string;
}

/** Where one value of a material comes from. A value without a stated source is shown as "Not stated", never as published. */
export interface ValueSource {
  kind: 'calculated' | 'published' | 'datasheet' | 'typical' | 'measured' | 'entered';
  /** Handbook, product, certificate, … as a person would cite it. */
  ref?: string;
  url?: string;
}
/** Values of a material that carry a source. */
export type SourcedValue = 'molarMass' | 'density' | 'purity' | 'ahew' | 'solidsContent';

/** One physical container of a lot. Every field but the label can stay unknown. Dates are YYYY-MM-DD. */
export interface Bottle {
  id: string;
  label: string;
  receivedOn?: string;
  openedOn?: string;
  /** Expiry or retest date, as printed on the label. */
  useBy?: string;
  place?: string;
  /** Finished or discarded: kept for the records, not offered when weighing. */
  emptiedOn?: string;
}

export interface StockSolution {
  /** How the concentration is expressed. */
  basis: 'wt_percent' | 'g_per_L' | 'mol_per_L';
  value: number;
  /** Density of the solution (g/mL). Required for g/L and mol/L stocks to convert volume ↔ mass. */
  solutionDensity?: number;
  /** Solvent name (for documentation and recipes). */
  solventName?: string;
  /** Whether the solvent of the stock is volatile (counts as solvent rather than solids). Default true. */
  solventVolatile?: boolean;
}

export interface Chemical {
  id: string;
  name: string;
  abbreviation?: string;
  cas?: string;
  formula?: string;
  kind: ChemicalKind;
  category: ChemicalCategory;
  /** Molar mass of a small molecule (g/mol). */
  mw?: number;
  /** Number-average molar mass for polymers/oligomers (g/mol). Used in preference to mw when set. */
  mn?: number;
  /** Weight-average molar mass of a polymeric material (g/mol). Documentation only (not used for moles). */
  mwWeightAvg?: number;
  /** Molar mass of the repeat (structural) unit (g/mol). */
  repeatUnitM?: number;
  /** Degree of end-group functionalization, % (applied to nominal group counts, not to measured EW). */
  degreeOfFunctionalization?: number;
  /**
   * Non-volatile (solids) content of the material as supplied, % (w/w). For dispersions or
   * solutions sold as such (e.g. PEDOT:PSS 1.3 wt%). The remainder is a volatile carrier.
   */
  solidsContent?: number;
  /** Name of the volatile carrier of a material with solidsContent < 100 (e.g. "water"). */
  carrierName?: string;
  /** Latent catalyst (photobase/photoacid generator, blocked catalyst). */
  latent?: { releasedSpecies: string; perMolecule: number; releasedM?: number };
  /** Volatile solvent classified as exempt from VOC (e.g. water). Only used for the informational VOC estimate. */
  vocExempt?: boolean;
  /** Density of the neat material (g/mL). */
  density?: number;
  /** Purity / active content, % (w/w). Undefined → treated as 100 % with an explicit note. */
  purity?: number;
  groups: GroupEntry[];
  /** Amine hydrogen equivalent weight (g/eq N–H, as supplied). Used where amine N–H is the reacting site. */
  ahew?: number;
  /** True if the material is volatile and removed (solvent). Defaults from category. */
  volatile?: boolean;
  /** Optional default stock solution applied when added to a formulation. */
  defaultStock?: StockSolution;
  supplier?: string;
  /** Stable commercial-grade family identity. Older standalone records use their own id. */
  gradeId?: string;
  lot?: string;
  reference?: string;
  costPerKg?: number;
  /** Free text: where the property values come from. */
  propertySource?: string;
  /** Where each value comes from. Absent = not stated (records made before 2.3). */
  sources?: Partial<Record<SourcedValue, ValueSource>>;
  /** Date of manufacture of this lot (YYYY-MM-DD). */
  madeOn?: string;
  /** Containers of this lot. Inventory only: never copied into a recipe, and a change is not a new revision of the material. */
  bottles?: Bottle[];
  notes?: string;
  /** True for the built-in example records shipped with the application. */
  builtin?: boolean;
  createdAt: string;
  updatedAt: string;
  /** Incremented on each edit. Snapshots in formulations record the revision they copied. */
  revision: number;
}

/** Role of a component in a formulation. Determines calculation bases. */
export type Role =
  | 'reactive'
  | 'catalyst'
  | 'initiator'
  | 'control_agent'
  | 'polymer'
  | 'filler'
  | 'additive'
  | 'solvent';

export interface FormulationLine {
  id: string;
  /** Reaction subsystems this line takes part in (role must be 'reactive' or 'control_agent').
   *  Undefined → the first reaction subsystem. */
  reactionIds?: string[];
  /** Snapshot of the chemical at the time it was added/updated: keeps formulations reproducible. */
  chemical: Chemical;
  /** Library id the snapshot was taken from (may no longer exist). */
  libraryId?: string;
  role: Role;
  /** Formulation-specific processing intent for a non-reactive solvent/additive. Unset preserves legacy behavior. */
  processingFate?: 'removed' | 'retained_liquid';
  stock?: StockSolution;
  notes?: string;
}

/** Named mass bases. "total" includes everything dispensed (incl. solvents). */
export type Basis = 'total' | 'reactive' | 'solids' | 'resin' | 'solvent' | 'retained';

export type Selector =
  | { type: 'line'; lineId: string }
  | { type: 'lines'; lineIds: string[] }
  | { type: 'basis'; basis: Basis }
  | { type: 'side'; reactionId: string; side: 'A' | 'B' | 'AB' }
  /** Lines taking part in a reaction subsystem (e.g. one network of an IPN). */
  | { type: 'reaction'; reactionId: string }
  /** Functional group content (1 eq per group, reaction-independent) of all or selected lines. */
  | { type: 'group'; group: string; lineIds?: string[] };

/**
 * Quantities that can be constrained. For a line:
 *  mass        dispensed mass (g) — for a stock solution, the solution mass
 *  volume      dispensed volume (mL)
 *  activeMass  mass of active substance (g) = mass × stock fraction × purity
 *  moles       mol of the active chemical
 *  eq          mol of reactive sites (for side/reaction selectors: in that reaction; for a group
 *              selector: mol of that group)
 *  solidsMass  non-volatile mass (g)
 *  retainedMass theoretical final retained mass: matrix + explicitly retained liquid − removed condensation byproduct at the
 *              explicitly stated reaction extent
 */
export type Quantity = 'mass' | 'volume' | 'activeMass' | 'moles' | 'eq' | 'solidsMass' | 'retainedMass';

export interface ValueConstraint {
  id: string;
  type: 'value';
  target: Selector;
  quantity: Quantity;
  /** In engine base units (g, mL, mol, eq). */
  value: number;
  /** Unit the user entered (for display only). */
  displayUnit?: string;
  /** Line this constraint is attached to in the UI (if any). */
  ownerLineId?: string;
  label?: string;
  /**
   * Kept fixed when the batch size is changed (the user locked it). Ignored by the solver; it only
   * decides which entered amounts a batch-size change may rescale.
   */
  fixed?: boolean;
}

/**
 * Ratio constraint:  Σ_num q_num  =  k · Σ_den q_den,  with k = value × scaleFactor.
 * scale 'percent' and 'phr' divide by 100; 'ratio' uses value as is; 'per_L' converts mol/L to mol/mL.
 */
export interface RatioConstraint {
  id: string;
  type: 'ratio';
  num: Selector;
  numQuantity: Quantity;
  den: Selector;
  denQuantity: Quantity;
  value: number;
  scale: 'ratio' | 'percent' | 'phr' | 'per_L';
  ownerLineId?: string;
  /** For two-number molar ratios ("6 : 1") the UI stores the original pair. */
  pair?: [number, number];
  label?: string;
}

export type Constraint = ValueConstraint | RatioConstraint;

export interface ReactionConfig {
  modelId: string;
  /** Generic step-growth: group ids for side A and B with sites per group. Also used as
   *  overrides for any model when the user customizes stoichiometry. */
  /** For generic/custom step-growth: group ids of side A and B and sites per group. */
  customA?: { group: string; sites: number }[];
  customB?: { group: string; sites: number }[];
  /** Molar mass of condensation byproduct for custom models (g/mol), per bond formed. */
  customByproductM?: number;
  customByproductName?: string;
}

/** One reaction subsystem (e.g. one network of an IPN, or one stage of a dual-cure). */
export interface ReactionSystem {
  id: string;
  name: string;
  config: ReactionConfig;
  /** Synthesis stage (1, 2, …). Same stage = simultaneous. Used for ordering in the group ledger. */
  stage: number;
  /** Fate of a condensation byproduct. Explicit user choice; affects retained dry mass only. */
  byproductFate?: 'removed' | 'retained';
  /**
   * Stated extent for retained-mass calculations: conversion (0–1) of the byproduct-releasing
   * side-A groups. Undefined → retained-mass constraints are not available for this reaction.
   */
  byproductExtent?: number;
  /**
   * Stated conversion used for conversion-dependent predictions of this subsystem.
   * Step growth: conversion of the group population given by `conversionOf` (default: limiting).
   * Chain/living/trimerization: monomer (group) conversion. Undefined → not evaluated.
   */
  conversion?: number;
  conversionOf?: 'limiting' | 'A' | 'B';
  /** Per-line monomer conversions for controlled radical polymerization (lineId → p). */
  lineConversions?: Record<string, number>;
  /** Latent catalyst activation yield (0–1) per line, for released-catalyst estimates. */
  activationYield?: Record<string, number>;
}

export interface AnalysisSettings {
  /** Network (cured material) density, g/mL, for volumetric concentrations. Optional. */
  networkDensity?: number;
  /** Temperature (K) for optional ideal rubber-elasticity estimates. */
  temperatureK?: number;
  /** Copolymerization terminal-model reactivity ratios for two monomer lines. */
  copolymer?: { line1: string; line2: string; r1: number; r2: number };
  /** Coatings: applied wet film thickness (µm) for the theoretical dry film thickness. */
  wetFilmThickness?: number;
  /** Controlled radical polymerization: initiator efficiency, decomposition rate constant (1/s), time (s). */
  initiatorEfficiency?: number;
  kd?: number;
  time?: number;
}

export interface ActualLineEntry {
  lineId: string;
  /** Actual dispensed mass (g). */
  mass?: number;
  /** Actual dispensed volume (mL), used when mass not recorded (requires density). */
  volume?: number;
  /** Actual stock concentration if different from the nominal one (same basis as line stock). */
  stockValue?: number;
  /** Lot number read from the bottle that was weighed. Absent = not recorded; it is never filled in from the recipe. */
  lot?: string;
  /** Label of the bottle that was weighed from. Absent = not recorded. */
  bottle?: string;
}

export interface ActualRecord {
  id: string;
  sampleId: string;
  date: string;
  operator?: string;
  conditions?: string;
  notes?: string;
  entries: ActualLineEntry[];
  createdAt: string;
  /** 'final' once the weighing was reviewed and closed; drafts can still be edited. Absent = legacy record. */
  status?: 'draft' | 'final';
  finalizedAt?: string;
  /** Tolerance (% of target) used when the record was made. */
  tolerancePct?: number;
  /** Why out-of-tolerance or missing amounts were accepted (required by the review step). */
  deviationNote?: string;
  /**
   * The recipe this record was weighed against (revision, chemicals with their properties, targets),
   * captured when the record is created and refreshed while it is a draft. Records are evaluated against
   * this snapshot, so later edits of the formulation cannot re-interpret them.
   */
  recipe?: { revision: number; capturedAt: string; snapshot: Omit<Formulation, 'history' | 'actuals'> };
}

export interface FormulationRevision {
  revision: number;
  savedAt: string;
  note?: string;
  snapshot: Omit<Formulation, 'history'>;
}

export interface Formulation {
  id: string;
  name: string;
  sampleId?: string;
  /** Free-text project name used to group formulations (e.g. "VU vitrimers 2026"). */
  project?: string;
  description?: string;
  reactions: ReactionSystem[];
  lines: FormulationLine[];
  constraints: Constraint[];
  /** Lines counted as "resin" for phr; undefined → reactive + polymer lines. */
  resinLineIds?: string[];
  analysis: AnalysisSettings;
  actuals: ActualRecord[];
  tags?: string[];
  /** Stable identity shared by all members of a screening series. */
  seriesId?: string;
  /** Legacy display text "variable = value" (kept for compatibility; use seriesVariable/seriesValue). */
  seriesLabel?: string;
  /** Name of the series the member belongs to. */
  seriesName?: string;
  /** The varied quantity, e.g. "N–H : Epoxide". */
  seriesVariable?: string;
  /** The member's value of the varied quantity (in the units the target is shown in). */
  seriesValue?: number;
  /** 1-based position in the series. */
  seriesIndex?: number;
  parentId?: string;
  /** Hidden from the workspace list unless "Show archived" is on; never deleted. */
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
  revision: number;
  history: FormulationRevision[];
}

export interface CustomGroupDef {
  id: string;
  name: string;
  symbol: string;
  description?: string;
}
