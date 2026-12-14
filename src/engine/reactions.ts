import type { ReactionConfig } from './types';

/**
 * Reaction model registry.
 *
 * A step-growth model defines two mutually reactive sides (A and B). Each side lists the
 * functional groups that react and how many reactive *sites* each group provides in this
 * chemistry (e.g. a primary amine provides 2 N–H sites towards epoxides but 1 site towards
 * isocyanates or acetoacetates). Equivalents (eq) are always counted in sites.
 */

export interface SiteDef {
  group: string;
  /** Reactive sites per group in this chemistry. */
  sites: number;
  /** mol of condensation byproduct released per site of this group that reacts. */
  byproductPerSite?: number;
}

export interface SideDef {
  label: string;
  sites: SiteDef[];
  /** Use the chemical's AHEW (g per eq N–H) for amine groups on this side. */
  useAhew?: boolean;
}

/**
 * step       ideal A–B step growth / polyaddition (two mutually reactive populations)
 * self       A–A step growth where a single group type reacts with itself (e.g. silanol condensation)
 * trimerization  cyclotrimerization of one group type
 * chain      conventional radical chain growth
 * living     controlled/living chain growth (RAFT, ATRP, NMP, ROP, ROMP): ideal target-DP models
 * catalog    listed for completeness; formulation (mass/mole) calculations only
 * none       no reaction model
 */
export type Mechanism = 'step' | 'self' | 'trimerization' | 'chain' | 'living' | 'catalog' | 'none';

export type ModelStatus = 'planned' | 'implemented' | 'validated' | 'experimental' | 'unsupported';

export interface ReactionModel {
  id: string;
  name: string;
  family: string;
  mechanism: Mechanism;
  description: string;
  sideA?: SideDef;
  sideB?: SideDef;
  /** Chain-growth: polymerizable groups (each counts as one C=C). */
  polymerizable?: SiteDef[];
  /** Conventional way to quote the stoichiometric ratio: numerator side. */
  ratioNumerator?: 'A' | 'B';
  ratioName?: string;
  byproduct?: { name: string; M: number };
  /** Groups produced per bond formed (functional group ledger). */
  produces?: { group: string; perBond: number }[];
  /** Living polymerization: group id of the initiating / chain-controlling site on control-agent lines. */
  controlGroup?: string;
  /** Validation status of the numerical predictions of this model. */
  status: ModelStatus;
  assumptions: string[];
  limitations: string[];
  outputs: string[];
  references: string[];
  custom?: boolean;
  /**
   * Set when the ideal A–B statistical network theory does not describe the mechanism: only the
   * stoichiometry is computed and gel/network predictions are withheld with this explanation.
   */
  stoichiometryOnly?: string;
}

const WATER = { name: 'water', M: 18.015 };

const STEP_OUTPUTS = [
  'Functional group equivalents and concentrations',
  'Stoichiometric ratio and limiting group',
  'Molecule-number-average and group-weighted (weight-average) functionalities',
  'Gel point: Flory–Stockmayer (ideal statistical) and Carothers/Pinner (mean-field)',
  'Pre-gel number-average degree of polymerization and Mn at a chosen conversion',
  'Pre-gel weight-average Mw (Macosko–Miller) for non-condensation chemistries',
  'Post-gel ideal sol fraction and elastically active junction/strand concentrations (Macosko–Miller)',
  'Nominal crosslinker (f ≥ 3) concentration',
  'Residual functional groups at a chosen conversion',
];

const STEP_ASSUMPTIONS = [
  'Equal and independent reactivity of all sites of the same type (no substitution effect).',
  'No intramolecular reactions (cyclization) before gelation — tree-like (ideal) network.',
  'No side reactions; only the A–B reaction listed is considered.',
];

const STEP_REFS = [
  'Flory, P. J. Principles of Polymer Chemistry; Cornell University Press, 1953, Ch. IX.',
  'Stockmayer, W. H. J. Polym. Sci. 1952, 9, 69; 1953, 11, 424.',
  'Macosko, C. W.; Miller, D. R. Macromolecules 1976, 9, 199–206.',
  'Miller, D. R.; Macosko, C. W. Macromolecules 1976, 9, 206–211.',
  'Odian, G. Principles of Polymerization, 4th ed.; Wiley, 2004, Ch. 2.',
];

const step = (
  m: Omit<ReactionModel, 'mechanism' | 'outputs' | 'references' | 'assumptions' | 'status' | 'limitations'> & {
    status?: ModelStatus;
    limitations?: string[];
    assumptions?: string[];
    references?: string[];
  },
): ReactionModel => ({
  mechanism: 'step',
  outputs: m.stoichiometryOnly ? [STEP_OUTPUTS[0], STEP_OUTPUTS[1], STEP_OUTPUTS[2], 'Idealized group balance under stated alternating-reaction assumptions; no network predictions'] : STEP_OUTPUTS,
  // 'validated' is reserved for families with reference cases in the automated test suite.
  status: 'implemented',
  ...m,
  assumptions: [...STEP_ASSUMPTIONS, ...(m.assumptions ?? [])],
  limitations: [
    ...(m.limitations ?? []),
    'Gel point ≠ vitrification ≠ maximum attainable conversion: vitrification can arrest the reaction before or after gelation.',
  ],
  references: [...STEP_REFS, ...(m.references ?? [])],
});

export const REACTION_MODELS: ReactionModel[] = [
  {
    id: 'none',
    name: 'No reaction model (mass-based formulation)',
    family: 'General',
    mechanism: 'none',
    status: 'validated',
    description:
      'Pure compositional calculation: masses, volumes, moles, wt%/mol%/vol%, solids content and stock solutions. No functional group stoichiometry.',
    assumptions: ['Volumes are additive (ideal mixing) when volume-based quantities are used.'],
    limitations: ['No reaction stoichiometry or polymer/network predictions.'],
    outputs: ['Masses, volumes, moles, composition, mass balance'],
    references: [],
  },
  step({
    id: 'generic_ab',
    status: 'validated',
    name: 'Generic / custom A–B step-growth',
    family: 'Step-growth',
    description:
      'User-defined A–B reaction: choose which functional groups (including custom groups) react on each side and the number of sites per group.',
    sideA: { label: 'A', sites: [] },
    sideB: { label: 'B', sites: [] },
    ratioNumerator: 'B',
    ratioName: 'B : A',
    limitations: ['Validity depends on the user-defined chemistry obeying ideal A–B step-growth.'],
    custom: true,
  }),
  step({
    id: 'epoxy_amine',
    status: 'validated',
    produces: [{ group: 'beta_hydroxy_amine', perBond: 1 }],
    name: 'Epoxy–amine',
    family: 'Epoxy',
    description:
      'Epoxide ring opening by amine N–H. A primary amine supplies two N–H sites, a secondary amine one. AHEW (g/eq N–H) overrides the nominal value when given.',
    sideA: { label: 'Epoxide', sites: [{ group: 'epoxide', sites: 1 }] },
    sideB: {
      label: 'N–H',
      sites: [
        { group: 'amine_primary', sites: 2 },
        { group: 'amine_secondary', sites: 1 },
      ],
      useAhew: true,
    },
    ratioNumerator: 'B',
    ratioName: 'N–H : epoxide',
    assumptions: [
      'Primary and secondary amine hydrogens are equally reactive (ratio of rate constants = 1).',
      'Tertiary amine nitrogens (e.g. the central N of TREN) carry no N–H and are never counted.',
    ],
    limitations: [
      'Etherification (epoxide–OH) and homopolymerization are neglected; relevant with excess epoxide, tertiary-amine or high-temperature cures.',
      'Real primary/secondary N–H reactivity ratios (often 0.2–0.7) shift the gel point; vitrification may stop conversion before gelation.',
    ],
    references: ['Pascault, J.-P. et al. Thermosetting Polymers; Marcel Dekker, 2002.'],
  }),
  step({
    id: 'epoxy_anhydride',
    status: 'validated',
    produces: [{ group: 'ester', perBond: 1 }],
    name: 'Epoxy–anhydride (catalysed, alternating)',
    family: 'Epoxy',
    description: 'Catalysed alternating copolymerization; one anhydride reacts with one epoxide in the idealised scheme.',
    sideA: { label: 'Epoxide', sites: [{ group: 'epoxide', sites: 1 }] },
    sideB: { label: 'Anhydride', sites: [{ group: 'anhydride', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'anhydride : epoxide',
    stoichiometryOnly:
      'Not predicted for epoxy–anhydride: in the alternating chain-wise mechanism each anhydride bridges two epoxide-derived units, which the A–B step-growth statistics (one site per anhydride) cannot represent. Measure gel time / gel fraction experimentally.',
    assumptions: ['Strictly alternating epoxide/anhydride addition (anionic, tertiary-amine or imidazole catalysis).'],
    limitations: [
      'This is a chain-wise (alternating) mechanism; statistical step-growth gel-point and network predictions do not apply and are not shown (stoichiometry only).',
      'Etherification and catalyst-initiated homopolymerization are neglected; industrial A/E ratios of 0.85–1.0 are common.',
    ],
  }),
  step({
    id: 'epoxy_acid',
    produces: [{ group: 'beta_hydroxy_ester', perBond: 1 }],
    name: 'Epoxy–carboxylic acid (β-hydroxy ester)',
    family: 'Epoxy',
    description: 'Ring opening of epoxide by COOH forming β-hydroxy esters (e.g. transesterification vitrimers).',
    sideA: { label: 'Epoxide', sites: [{ group: 'epoxide', sites: 1 }] },
    sideB: { label: 'COOH', sites: [{ group: 'carboxylic_acid', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'COOH : epoxide',
    limitations: ['Esterification of the generated OH by remaining COOH and epoxide etherification are neglected.'],
    references: ['Montarnal, D.; Capelot, M.; Tournilhac, F.; Leibler, L. Science 2011, 334, 965.'],
  }),
  step({
    id: 'epoxy_thiol',
    produces: [{ group: 'thioether', perBond: 1 }, { group: 'hydroxyl', perBond: 1 }],
    name: 'Epoxy–thiol',
    family: 'Epoxy',
    description: 'Base-catalysed thiol–epoxy ring opening.',
    sideA: { label: 'Epoxide', sites: [{ group: 'epoxide', sites: 1 }] },
    sideB: { label: 'SH', sites: [{ group: 'thiol', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'SH : epoxide',
  }),
  step({
    id: 'epoxy_phenol',
    produces: [{ group: 'hydroxyl', perBond: 1 }],
    name: 'Epoxy–phenol',
    family: 'Epoxy',
    description: 'Catalysed phenol–epoxide addition.',
    sideA: { label: 'Epoxide', sites: [{ group: 'epoxide', sites: 1 }] },
    sideB: { label: 'ArOH', sites: [{ group: 'phenol', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'ArOH : epoxide',
  }),
  step({
    id: 'epoxy_hydroxyl',
    produces: [{ group: 'hydroxyl', perBond: 1 }],
    name: 'Epoxy–hydroxyl (etherification)',
    family: 'Epoxy',
    description: 'Catalysed epoxide–alcohol etherification.',
    sideA: { label: 'Epoxide', sites: [{ group: 'epoxide', sites: 1 }] },
    sideB: { label: 'OH', sites: [{ group: 'hydroxyl', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'OH : epoxide',
    limitations: ['Each ring opening generates a new secondary OH that can itself react; this chain-wise growth is not modelled.'],
  }),
  step({
    id: 'thiol_michael',
    status: 'validated',
    produces: [{ group: 'thioether', perBond: 1 }],
    name: 'Thiol–acrylate (thiol-Michael addition)',
    family: 'Thiol-X',
    description: 'Base- or nucleophile-catalysed thiol-Michael addition to electron-poor C=C (acrylates, maleimides, acrylamides).',
    sideA: {
      label: 'C=C',
      sites: [
        { group: 'acrylate', sites: 1 },
        { group: 'maleimide', sites: 1 },
        { group: 'acrylamide', sites: 1 },
        { group: 'methacrylate', sites: 1 },
      ],
    },
    sideB: { label: 'SH', sites: [{ group: 'thiol', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'SH : C=C',
    assumptions: ['Catalytic (base/nucleophile) mechanism: no radical homopolymerization of the acceptor.'],
    limitations: [
      'Methacrylates react orders of magnitude more slowly than acrylates; full conversion is not guaranteed.',
      'Disulfide formation and thiol oxidation are neglected.',
    ],
    references: ['Nair, D. P. et al. Chem. Mater. 2014, 26, 724–744.'],
  }),
  step({
    id: 'thiol_ene',
    status: 'validated',
    produces: [{ group: 'thioether', perBond: 1 }],
    name: 'Thiol–ene (radical, non-homopolymerizable ene)',
    family: 'Thiol-X',
    description:
      'Radical step-growth thiol–ene addition with enes that do not homopolymerize appreciably (allyl, vinyl ether, norbornene).',
    sideA: {
      label: 'Ene',
      sites: [
        { group: 'allyl', sites: 1 },
        { group: 'vinyl_ether', sites: 1 },
        { group: 'norbornene', sites: 1 },
        { group: 'vinyl', sites: 1 },
        { group: 'acrylate', sites: 1 },
        { group: 'methacrylate', sites: 1 },
      ],
    },
    sideB: { label: 'SH', sites: [{ group: 'thiol', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'SH : ene',
    assumptions: ['Alternating thiyl-radical addition / chain transfer; no ene homopolymerization.'],
    limitations: [
      '(Meth)acrylates and generic vinyl/styrenic groups may undergo competing radical chain growth. For those formulations only initial feed stoichiometry is reported; network predictions and the staged group-consumption ledger are withheld.',
    ],
    references: ['Hoyle, C. E.; Bowman, C. N. Angew. Chem. Int. Ed. 2010, 49, 1540–1573.'],
  }),
  step({
    id: 'thiol_yne',
    status: 'validated',
    name: 'Thiol–yne (radical)',
    family: 'Thiol-X',
    description:
      'Radical thiol–yne: each alkyne adds two thiols sequentially (vinyl sulfide intermediate), so one alkyne provides 2 sites.',
    sideA: { label: 'Yne (2 sites)', sites: [{ group: 'alkyne', sites: 2 }] },
    sideB: { label: 'SH', sites: [{ group: 'thiol', sites: 1 }] },
    produces: [{ group: 'thioether', perBond: 1 }],
    ratioNumerator: 'B',
    ratioName: 'SH : yne sites',
    assumptions: ['Both additions to the alkyne have equal reactivity (in reality the second, to the vinyl sulfide, is typically faster).'],
    limitations: ['Internal alkynes and electron-poor (activated) alkynes in nucleophilic thiol–yne show different stoichiometry (mono-addition); use the custom model.'],
    references: ['Lowe, A. B.; Hoyle, C. E.; Bowman, C. N. J. Mater. Chem. 2010, 20, 4745.'],
  }),
  step({
    id: 'thiol_isocyanate',
    name: 'Thiol–isocyanate (thiourethane)',
    family: 'Thiol-X',
    description: 'Base-catalysed thiourethane formation.',
    sideA: { label: 'NCO', sites: [{ group: 'isocyanate', sites: 1 }] },
    sideB: { label: 'SH', sites: [{ group: 'thiol', sites: 1 }] },
    produces: [{ group: 'thiourethane', perBond: 1 }],
    ratioNumerator: 'A',
    ratioName: 'NCO : SH',
    limitations: ['Moisture-induced urea formation is neglected.'],
  }),
  step({
    id: 'amine_acrylate',
    name: 'Aza-Michael (amine–acrylate)',
    family: 'Michael',
    description: 'Amine addition to acrylates; a primary amine can add twice (2 N–H sites).',
    sideA: { label: 'Acrylate', sites: [{ group: 'acrylate', sites: 1 }] },
    sideB: {
      label: 'N–H',
      sites: [
        { group: 'amine_primary', sites: 2 },
        { group: 'amine_secondary', sites: 1 },
      ],
      useAhew: true,
    },
    ratioNumerator: 'B',
    ratioName: 'N–H : acrylate',
    limitations: ['The second N–H addition is markedly slower; full bis-addition is often not reached at room temperature.'],
  }),
  step({
    id: 'isocyanate_polyol',
    status: 'validated',
    produces: [{ group: 'urethane', perBond: 1 }],
    name: 'Isocyanate–polyol (polyurethane)',
    family: 'Isocyanate',
    description: 'Urethane formation. Ratio quoted as NCO : OH (isocyanate index / 100).',
    sideA: { label: 'NCO', sites: [{ group: 'isocyanate', sites: 1 }] },
    sideB: { label: 'OH', sites: [{ group: 'hydroxyl', sites: 1 }] },
    ratioNumerator: 'A',
    ratioName: 'NCO : OH',
    limitations: [
      'Allophanate/biuret formation, isocyanurate trimerization and reaction with moisture (urea + CO₂) are neglected.',
      'Unequal reactivity of NCO groups (e.g. IPDI, TDI) is not modelled.',
    ],
  }),
  step({
    id: 'isocyanate_amine',
    produces: [{ group: 'urea', perBond: 1 }],
    name: 'Isocyanate–amine (polyurea)',
    family: 'Isocyanate',
    description: 'Urea formation; each primary or secondary amine group reacts with one NCO.',
    sideA: { label: 'NCO', sites: [{ group: 'isocyanate', sites: 1 }] },
    sideB: {
      label: 'Amine',
      sites: [
        { group: 'amine_primary', sites: 1 },
        { group: 'amine_secondary', sites: 1 },
      ],
    },
    ratioNumerator: 'A',
    ratioName: 'NCO : amine',
    limitations: ['Biuret formation (excess NCO) is neglected.'],
  }),
  step({
    id: 'polyesterification',
    status: 'validated',
    produces: [{ group: 'ester', perBond: 1 }],
    name: 'Polyesterification (acid/anhydride + alcohol)',
    family: 'Condensation',
    description:
      'Ester formation with release of water. A cyclic anhydride counts as two acid sites (ring opening, then esterification releasing one water).',
    sideA: {
      label: 'Acid',
      sites: [
        { group: 'carboxylic_acid', sites: 1, byproductPerSite: 1 },
        { group: 'anhydride', sites: 2, byproductPerSite: 0.5 },
      ],
    },
    sideB: { label: 'OH', sites: [{ group: 'hydroxyl', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'OH : acid',
    byproduct: WATER,
    limitations: [
      'Equilibrium: high conversion requires byproduct removal. Unequal reactivity of anhydride ring opening and subsequent esterification is not modelled.',
      'Etherification, transesterification and loss of volatile monomers are neglected.',
    ],
  }),
  step({
    id: 'polyamidation',
    status: 'validated',
    produces: [{ group: 'amide', perBond: 1 }],
    name: 'Polyamidation (acid + amine)',
    family: 'Condensation',
    description: 'Amide formation from carboxylic acids and amines with release of water.',
    sideA: { label: 'COOH', sites: [{ group: 'carboxylic_acid', sites: 1, byproductPerSite: 1 }] },
    sideB: {
      label: 'Amine',
      sites: [
        { group: 'amine_primary', sites: 1 },
        { group: 'amine_secondary', sites: 1 },
      ],
    },
    ratioNumerator: 'B',
    ratioName: 'amine : COOH',
    byproduct: WATER,
    limitations: ['Salt formation, imide formation with anhydrides and amine volatility are neglected.'],
  }),
  step({
    id: 'vinylogous_urethane',
    status: 'validated',
    produces: [{ group: 'vinylogous_urethane', perBond: 1 }],
    name: 'Vinylogous urethane (acetoacetate + primary amine)',
    family: 'Vitrimer',
    description:
      'Condensation of acetoacetates with primary amines into vinylogous urethanes (enaminones), releasing water. Excess amine is commonly used to enable transamination.',
    sideA: { label: 'AcAc', sites: [{ group: 'acetoacetate', sites: 1, byproductPerSite: 1 }] },
    sideB: { label: 'NH₂', sites: [{ group: 'amine_primary', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'NH₂ : AcAc',
    byproduct: WATER,
    assumptions: ['Primary-amine-selective condensation model: each NH₂ condenses with one acetoacetate.'],
    limitations: [
      'Secondary amines are excluded from this particular cure model, not assumed chemically inert in all conditions. They can participate in VU exchange; relative reactivity and exchange kinetics are outside this model. Post-gel predictions refer to the ideal static network.',
    ],
    references: ['Denissen, W. et al. Adv. Funct. Mater. 2015, 25, 2451–2457.', 'Van Lijsebetten, F. et al. Masked Primary Amines for a Controlled Plastic Flow of Vitrimers. ACS Macro Lett. 2022, 11, 919–924. DOI: 10.1021/acsmacrolett.2c00255.'],
  }),
  step({
    id: 'imine',
    produces: [{ group: 'imine', perBond: 1 }],
    name: 'Imine formation (aldehyde + primary amine)',
    family: 'Vitrimer',
    description: 'Schiff base condensation releasing water.',
    sideA: { label: 'CHO', sites: [{ group: 'aldehyde', sites: 1, byproductPerSite: 1 }] },
    sideB: { label: 'NH₂', sites: [{ group: 'amine_primary', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'NH₂ : CHO',
    byproduct: WATER,
    limitations: ['Imine formation is reversible; conversion depends on water removal.'],
  }),
  step({
    id: "acylhydrazone", name: "Acylhydrazone (carbonyl + hydrazide)", family: "Reversible covalent networks",
    description: "One aldehyde or ketone reacts with one terminal acyl hydrazide to form an acylhydrazone and one water.",
    sideA: {label:"Carbonyl", sites:[{group:"aldehyde",sites:1,byproductPerSite:1},{group:"ketone",sites:1,byproductPerSite:1}]},
    sideB: {label:"Hydrazide", sites:[{group:"hydrazide",sites:1}]},
    ratioNumerator:'B',ratioName:"Hydrazide : Carbonyl",
    byproduct:{name:"water",M:18.015},produces:[{group:"acylhydrazone",perBond:1}],
    assumptions:['Net ideal bond-forming conversion between the specifically declared motif populations.'],
    limitations:["Only the explicitly declared carbonyl and terminal hydrazide motifs are counted. Conversion is net condensation; pH, hydrolysis and equilibrium are not predicted."],
    references:["Towards Sustainable Materials: A Review of Acylhydrazone Chemistry for Reversible Polymers. DOI: 10.1002/chem.202401728."],
  }),
  step({
    id: "oxime", name: "Oxime ligation (carbonyl + aminooxy)", family: "Reversible covalent networks",
    description: "One aldehyde or ketone and one O-alkyl hydroxylamine form an oxime ether and one water.",
    sideA: {label:"Carbonyl", sites:[{group:"aldehyde",sites:1,byproductPerSite:1},{group:"ketone",sites:1,byproductPerSite:1}]},
    sideB: {label:"Aminooxy", sites:[{group:"aminooxy",sites:1}]},
    ratioNumerator:'B',ratioName:"Aminooxy : Carbonyl",
    byproduct:{name:"water",M:18.015},produces:[{group:"oxime",perBond:1}],
    assumptions:['Net ideal bond-forming conversion between the specifically declared motif populations.'],
    limitations:["Only aminooxy groups are counted, not NMP alkoxyamine initiators or ordinary primary amines. Hydrolysis and reaction selectivity are not predicted."],
    references:["Click chemistry strategies for the accelerated synthesis of functional macromolecules. DOI: 10.1002/pol.20210126."],
  }),
  step({
    id: "boronic_ester_formation", name: "Boronic ester (boronic acid + chelatable diol)", family: "Reversible covalent networks",
    description: "One boronic acid reacts with one independent chelatable diol pair to form one cyclic neutral boronic ester and two waters.",
    sideA: {label:"Boronic acid", sites:[{group:"boronic_acid",sites:1,byproductPerSite:2}]},
    sideB: {label:"Chelatable diol motif", sites:[{group:"chelatable_diol",sites:1}]},
    ratioNumerator:'B',ratioName:"Chelatable diol motif : Boronic acid",
    byproduct:{name:"water",M:18.015},produces:[{group:"boronic_ester",perBond:1}],
    assumptions:['Net ideal bond-forming conversion between the specifically declared motif populations.'],
    limitations:["Count non-overlapping diol motifs, not individual OH groups. No boroxine formation, overlapping catechol/diol motifs, ionic boronate speciation, aqueous equilibrium or swelling predictions."],
    references:["Dynamic covalent polymers. DOI: 10.1002/pola.28260."],
  }),
  step({
    id: "transesterification_methyl", name: "Transesterification (methyl ester + alcohol)", family: "Condensation",
    description: "One explicitly declared reactive methyl ester and one alcohol form one new ester connection and release methanol.",
    sideA: {label:"Methyl ester", sites:[{group:"methyl_ester",sites:1,byproductPerSite:1}]},
    sideB: {label:"OH", sites:[{group:"hydroxyl",sites:1}]},
    ratioNumerator:'B',ratioName:"OH : Methyl ester",
    byproduct:{name:"methanol",M:32.042},produces:[{group:"ester",perBond:1}],
    assumptions:['Net ideal bond-forming conversion between the specifically declared motif populations.'],
    limitations:["Ideal network-forming substitution only; generic backbone esters are not counted. Does not describe exchange of pre-existing network bonds, alcohol volatility, equilibria or secondary glycol-removal stages."],
    references:["Terephthalic Acid Copolyesters Containing Tetramethylcyclobutanediol for High-Performance Plastics. https://pmc.ncbi.nlm.nih.gov/articles/PMC8369847/"],
  }),
  step({
    id: "transesterification_ethyl", name: "Transesterification (ethyl ester + alcohol)", family: "Condensation",
    description: "One explicitly declared reactive ethyl ester and one alcohol form one new ester connection and release ethanol.",
    sideA: {label:"Ethyl ester", sites:[{group:"ethyl_ester",sites:1,byproductPerSite:1}]},
    sideB: {label:"OH", sites:[{group:"hydroxyl",sites:1}]},
    ratioNumerator:'B',ratioName:"OH : Ethyl ester",
    byproduct:{name:"ethanol",M:46.069},produces:[{group:"ester",perBond:1}],
    assumptions:['Net ideal bond-forming conversion between the specifically declared motif populations.'],
    limitations:["Ideal network-forming substitution only. Does not model an already crosslinked network's bond exchange or alcohol removal kinetics."],
    references:["Odian, Principles of Polymerization, 4th ed., Wiley, 2004, Ch. 2."],
  }),
  step({
    id: "acyl_chloride_amine", name: "Acyl chloride–amine (polyamide)", family: "Condensation",
    description: "One acyl chloride and one primary or secondary amine group form one amide, releasing one HCl equivalent.",
    sideA: {label:"Acyl chloride", sites:[{group:"acyl_chloride",sites:1,byproductPerSite:1}]},
    sideB: {label:"Amine", sites:[{group:"amine_primary",sites:1},{group:"amine_secondary",sites:1}]},
    ratioNumerator:'B',ratioName:"Amine : Acyl chloride",
    byproduct:{name:"hydrogen chloride equivalent",M:36.461},produces:[{group:"amide",perBond:1}],
    assumptions:['Net ideal bond-forming conversion between the specifically declared motif populations.'],
    limitations:["Assumes adequate independent acid scavenging and net removal of HCl from the reacting polymer. Protonation, base consumption, salts, hydrolysis and actual byproduct fate are not predicted; enter them separately. Not two N–H additions per NH₂."],
    references:["Odian, Principles of Polymerization, 4th ed., Wiley, 2004, Ch. 2."],
  }),
  step({
    id: "acyl_chloride_alcohol", name: "Acyl chloride–alcohol (polyester)", family: "Condensation",
    description: "One acyl chloride and one alcohol form one ester connection and one HCl equivalent.",
    sideA: {label:"Acyl chloride", sites:[{group:"acyl_chloride",sites:1,byproductPerSite:1}]},
    sideB: {label:"OH", sites:[{group:"hydroxyl",sites:1}]},
    ratioNumerator:'B',ratioName:"OH : Acyl chloride",
    byproduct:{name:"hydrogen chloride equivalent",M:36.461},produces:[{group:"ester",perBond:1}],
    assumptions:['Net ideal bond-forming conversion between the specifically declared motif populations.'],
    limitations:["Acid scavenger, salts and moisture-induced hydrolysis are not modeled. HCl equivalent is the polymer precursor mass difference, not a prediction of gaseous HCl emission."],
    references:["Odian, Principles of Polymerization, 4th ed., Wiley, 2004, Ch. 2."],
  }),
  step({
    id: "disulfide_pyridyl", name: "Disulfide crosslinking (thiol + 2-pyridyl disulfide)", family: "Reversible covalent networks",
    description: "One activated 2-pyridyl disulfide and one thiol form one new mixed disulfide connection, releasing 2-pyridinethione.",
    sideA: {label:"2-Pyridyl disulfide", sites:[{group:"pyridyl_disulfide",sites:1,byproductPerSite:1}]},
    sideB: {label:"Thiol", sites:[{group:"thiol",sites:1}]},
    ratioNumerator:'B',ratioName:"Thiol : 2-Pyridyl disulfide",
    byproduct:{name:"2-pyridinethione",M:111.164},produces:[{group:"disulfide",perBond:1}],
    assumptions:['Net ideal bond-forming conversion between the specifically declared motif populations.'],
    limitations:["Only activated 2-pyridyl disulfides are counted; this is not generic oxidative thiol coupling or exchange of an existing network. No redox kinetics or equilibrium predictions."],
    references:["Pyridyl disulfide-based thiol–disulfide exchange reaction: shaping the design of redox-responsive polymeric materials. DOI: 10.1039/D0PY01215G."],
  }),
  step({
    id: 'cuaac',
    name: 'CuAAC (organic azide + terminal alkyne)',
    family: 'Click chemistry',
    description: 'Copper-catalysed cycloaddition of one organic azide and one terminal alkyne to one triazole linkage, without a stoichiometric small-molecule byproduct.',
    sideA: { label: 'Organic azide', sites: [{ group: 'organic_azide', sites: 1 }] },
    sideB: { label: 'Terminal alkyne', sites: [{ group: 'alkyne', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'terminal alkyne : azide',
    produces: [{ group: 'triazole', perBond: 1 }],
    assumptions: ['User verifies that every counted alkyne is terminal and CuAAC-compatible; the generic alkyne tag does not distinguish substitution. One cycloaddition per pair.'],
    limitations: ['Not a SPAAC or internal-alkyne model. Copper speciation, accessibility, oxidative homocoupling, conversion and rate are not predicted. Network predictions assume ideal A–B step growth.'],
    references: ['The CuAAC: Principles, Homogeneous and Heterogeneous Catalysts, and Novel Developments and Applications. Macromol. Rapid Commun. DOI: 10.1002/marc.201900359.'],
  }),
  step({
    id: 'diels_alder_furan_maleimide',
    name: 'Diels–Alder (furan + maleimide)',
    family: 'Reversible covalent networks',
    description: 'One furan diene and one maleimide dienophile form one reversible cycloadduct, with no stoichiometric small-molecule byproduct.',
    sideA: { label: 'Furan', sites: [{ group: 'furan_diene', sites: 1 }] },
    sideB: { label: 'Maleimide', sites: [{ group: 'maleimide', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'maleimide : furan',
    produces: [{ group: 'furan_maleimide_adduct', perBond: 1 }],
    assumptions: ['Only the specified cycloaddition is counted. User-stated conversion refers to net adduct formation, not cumulative forward reaction events.'],
    limitations: ['Ideal gel conversion is a connectivity threshold, not an equilibrium conversion or gel transition temperature. No forward/reverse kinetics, equilibrium constant or endo/exo distribution is modelled. Side reactions and cyclization are neglected.'],
    references: ['The Influence of the Furan and Maleimide Stoichiometry on the Thermoreversible Diels–Alder Network Polymerization. https://pmc.ncbi.nlm.nih.gov/articles/PMC8347837/'],
  }),
  step({
    id: 'nipu',
    status: 'validated',
    produces: [{ group: 'hydroxyurethane', perBond: 1 }],
    name: 'Cyclic carbonate–amine (NIPU, primary-amine selective)',
    family: 'Isocyanate-free',
    description: 'Primary-amine-selective aminolysis of 5-membered cyclic carbonates into hydroxyurethanes; one site per NH₂ group.',
    sideA: { label: 'cCarbonate', sites: [{ group: 'cyclic_carbonate', sites: 1 }] },
    sideB: { label: 'NH₂', sites: [{ group: 'amine_primary', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'NH₂ : carbonate',
    limitations: ['Secondary amines are excluded by this model choice, not assumed universally inert. Use the separate mixed-amine model only when both group populations are expected to react. Urea formation from excess amine is neglected.'],
  }),
  step({
    id: 'nipu_mixed_amine',
    name: 'Cyclic carbonate–amine (NIPU, primary + secondary amines)',
    family: 'Isocyanate-free',
    description: 'Ideal aminolysis of 5-membered cyclic carbonate rings by primary and secondary amines. Each NH₂ or NH group supplies one reactive site; tertiary amines supply none.',
    sideA: { label: 'cCarbonate', sites: [{ group: 'cyclic_carbonate', sites: 1 }] },
    sideB: { label: 'Amine', sites: [{ group: 'amine_primary', sites: 1 }, { group: 'amine_secondary', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'amine groups : carbonate',
    produces: [{ group: 'hydroxyurethane', perBond: 1 }],
    assumptions: ['Opt-in ideal stoichiometric model: user confirms both primary and secondary amine populations are capable of aminolysis under their conditions. Count groups, not N–H hydrogens.'],
    limitations: ['Secondary amine aminolysis is structure- and temperature-dependent; equal reactivity and full conversion are not guaranteed. Ideal network thresholds are conditional, not kinetic or experimental predictions. AHEW alone does not determine group counts.'],
    references: ['Reactivity of secondary amines for the synthesis of non-isocyanate polyurethanes. Eur. Polym. J. 2014, 55, 17–26. DOI: 10.1016/j.eurpolymj.2014.03.011.'],
  }),
  step({
    id: 'hydrosilylation',
    status: 'validated',
    produces: [{ group: 'carbosilane', perBond: 1 }],
    name: 'Hydrosilylation (Si–H + vinyl)',
    family: 'Silicone',
    description: 'Pt-catalysed addition of Si–H across vinyl/allyl C=C.',
    sideA: {
      label: 'Vinyl',
      sites: [
        { group: 'vinyl', sites: 1 },
        { group: 'allyl', sites: 1 },
      ],
    },
    sideB: { label: 'Si–H', sites: [{ group: 'silane_h', sites: 1 }] },
    ratioNumerator: 'B',
    ratioName: 'Si–H : vinyl',
    limitations: ['Dehydrogenative side reactions and Si–H hydrolysis are neglected; Si–H excess (1.2–2) is common in practice.'],
  }),
  {
    id: 'silanol_condensation',
    name: 'Silanol condensation (A–A)',
    family: 'Silicone / sol–gel',
    mechanism: 'self',
    status: 'validated',
    description: 'Two Si–OH groups condense to Si–O–Si with release of water. One group population reacts with itself.',
    sideA: { label: 'SiOH', sites: [{ group: 'silanol', sites: 1, byproductPerSite: 0.5 }] },
    byproduct: WATER,
    produces: [{ group: 'siloxane', perBond: 1 }],
    assumptions: ['Ideal random A_f homo-condensation; equal reactivity; no cyclization.'],
    limitations: [
      'Sol–gel systems cyclize extensively and condensation reactivity depends on substitution; observed gel points can deviate strongly from the ideal α_c = 1/(f_w − 1).',
      'Alkoxysilane hydrolysis is not modelled — enter silanol content directly.',
    ],
    outputs: ['Silanol concentration', 'Group-weighted functionality', 'Ideal gel conversion α_c = 1/(f_w − 1)', 'Water released'],
    references: ['Flory, P. J. Principles of Polymer Chemistry, 1953, Ch. IX.', 'Brinker, C. J.; Scherer, G. W. Sol-Gel Science; Academic Press, 1990.'],
  },
  {
    id: 'cyclotrimerization',
    name: 'Cyclotrimerization (cyanate ester / isocyanurate)',
    family: 'Homopolymerization',
    mechanism: 'trimerization',
    status: 'implemented',
    description: 'Three cyanate (or isocyanate) groups form one triazine (isocyanurate) ring junction.',
    polymerizable: [
      { group: 'cyanate', sites: 1 },
      { group: 'isocyanate', sites: 1 },
    ],
    assumptions: ['Ideal random trimerization, equal reactivity, no cyclization within finite species.'],
    limitations: ['Gel point from branching theory: α_c = 1/(2(f_w − 1)); measured values for dicyanates are ≈ 0.60–0.65 versus 0.50 predicted.'],
    outputs: ['Group concentration', 'Group-weighted functionality', 'Ideal gel conversion'],
    references: [
      'Gupta, A. M.; Macosko, C. W. Macromolecules 1993, 26, 2455.',
      'Simon, S. L.; Gillham, J. K. J. Appl. Polym. Sci. 1993, 47, 461.',
    ],
  },
  {
    id: 'radical',
    name: 'Free-radical (meth)acrylate / vinyl polymerization',
    family: 'Chain-growth',
    mechanism: 'chain',
    status: 'implemented',
    description:
      'Conventional thermal or photo-initiated radical (co)polymerization, including multifunctional (meth)acrylate networks.',
    polymerizable: [
      { group: 'acrylate', sites: 1 },
      { group: 'methacrylate', sites: 1 },
      { group: 'acrylamide', sites: 1 },
      { group: 'vinyl', sites: 1 },
      { group: 'maleimide', sites: 1 },
    ],
    assumptions: ['Each C=C is counted as one polymerizable group.'],
    limitations: [
      'Molecular weight, gel point and effective crosslink density depend on kinetics (initiation, termination, chain transfer), primary chain length, cyclization and diffusion control. These are NOT predicted.',
      'Only nominal compositional quantities are reported (C=C concentration, crosslinker content, initiator loading).',
    ],
    outputs: ['C=C concentration', 'Crosslinker (multifunctional monomer) mol% and concentration', 'Initiator loading per C=C'],
    references: ['Odian, G. Principles of Polymerization, 4th ed., Ch. 3 & 6.'],
  },
  {
    id: 'raft',
    name: 'RAFT polymerization',
    family: 'Controlled radical',
    mechanism: 'living',
    controlGroup: 'raft_cta',
    status: 'validated',
    description: 'Reversible addition–fragmentation chain transfer. Lines with role "control agent" are the RAFT agent (CTA).',
    polymerizable: [
      { group: 'acrylate', sites: 1 },
      { group: 'methacrylate', sites: 1 },
      { group: 'acrylamide', sites: 1 },
      { group: 'vinyl', sites: 1 },
    ],
    assumptions: [
      'All CTA molecules are active and each generates one chain per thiocarbonylthio group.',
      'Theoretical Mn = p·m(monomer)/n(CTA sites) + M(CTA) (chains derived from the initiator neglected).',
    ],
    limitations: [
      'Dispersity is not predicted. Initiator-derived (dead) chains lower Mn; their fraction is estimated only if kd, time and efficiency are supplied.',
      'Multifunctional monomers (crosslinkers) invalidate linear-chain predictions.',
    ],
    outputs: ['[M]₀ : [CTA]₀ : [I]₀', 'Target DP and theoretical Mn at conversion p', 'Fraction of initiator-derived chains (if kinetic data supplied)'],
    references: [
      'Moad, G.; Rizzardo, E.; Thang, S. H. Aust. J. Chem. 2005, 58, 379; 2012, 65, 985.',
      'Perrier, S. Macromolecules 2017, 50, 7433–7447.',
    ],
  },
  {
    id: 'atrp',
    name: 'ATRP',
    family: 'Controlled radical',
    mechanism: 'living',
    controlGroup: 'atrp_initiator',
    status: 'validated',
    description:
      'Atom transfer radical polymerization. Lines with role "control agent" are the alkyl halide initiator(s); copper salt and ligand are catalysts.',
    polymerizable: [
      { group: 'acrylate', sites: 1 },
      { group: 'methacrylate', sites: 1 },
      { group: 'acrylamide', sites: 1 },
      { group: 'vinyl', sites: 1 },
    ],
    assumptions: ['Quantitative, fast initiation: every C–X site starts one chain.', 'Theoretical Mn = p·m(monomer)/n(initiator molecules) + M(initiator).'],
    limitations: ['Termination and slow initiation are not modelled; dispersity is not predicted.'],
    outputs: ['[M]₀ : [R–X]₀ : [Cu] : [L]', 'Target DP per arm and theoretical Mn at conversion p'],
    references: [
      'Matyjaszewski, K.; Xia, J. Chem. Rev. 2001, 101, 2921–2990.',
      'Truong, N. P.; Jones, G. R.; Bradford, K. G. E.; Konkolewicz, D.; Anastasaki, A. Nat. Rev. Chem. 2021, 5, 859–869.',
    ],
  },
  {
    id: 'nmp',
    name: 'Nitroxide-mediated polymerization (NMP)',
    family: 'Controlled radical',
    mechanism: 'living',
    controlGroup: 'alkoxyamine',
    status: 'implemented',
    description: 'Alkoxyamine-initiated NMP. Lines with role "control agent" are the alkoxyamine(s); free nitroxide is an additive.',
    polymerizable: [
      { group: 'vinyl', sites: 1 },
      { group: 'acrylate', sites: 1 },
      { group: 'methacrylate', sites: 1 },
      { group: 'acrylamide', sites: 1 },
    ],
    assumptions: ['Each alkoxyamine site initiates one chain; Mn,th = p·m(monomer)/n(alkoxyamine) + M(alkoxyamine).'],
    limitations: ['Thermal self-initiation (styrene) and irreversible termination lower Mn; methacrylates are poorly controlled by many nitroxides.'],
    outputs: ['[M]₀ : [alkoxyamine]₀', 'Target DP and theoretical Mn at conversion p'],
    references: ['Nicolas, J. et al. Prog. Polym. Sci. 2013, 38, 63–235.'],
  },
  {
    id: 'rop',
    name: 'Ring-opening polymerization (ROP, initiated)',
    family: 'Ring-opening',
    mechanism: 'living',
    controlGroup: 'hydroxyl',
    status: 'validated',
    description:
      'Initiated ROP of lactones/lactides (cyclic_ester group in the current registry; cyclic carbonates require a separate validated model). Control-agent lines are the initiators; each initiator OH starts one chain.',
    polymerizable: [{ group: 'cyclic_ester', sites: 1 }],
    assumptions: ['Every initiator OH starts one chain; no transesterification or water-initiated chains.'],
    limitations: ['Adventitious water and catalyst-bound initiation generate extra chains; inter-/intramolecular transesterification broadens dispersity.'],
    outputs: ['[M]₀ : [I]₀ (per OH)', 'Target DP per arm and theoretical Mn at conversion p'],
    references: ['Dechy-Cabaret, O.; Martin-Vaca, B.; Bourissou, D. Chem. Rev. 2004, 104, 6147.'],
  },
  {
    id: 'romp',
    name: 'Ring-opening metathesis polymerization (ROMP)',
    family: 'Ring-opening',
    mechanism: 'living',
    status: 'validated',
    description: 'Living ROMP of strained cyclic olefins with a well-defined initiator (control-agent line; one chain per initiator molecule).',
    polymerizable: [{ group: 'cyclic_olefin', sites: 1 }],
    assumptions: ['Fast, complete initiation (k_i ≥ k_p); one chain per initiator molecule.'],
    limitations: [
      'Slow initiation (e.g. Grubbs I with norbornenes) and secondary metathesis invalidate the ideal Mn.',
      'Theoretical Mn adds the whole initiator molar mass; in ROMP only the alkylidene end group (and the quenching end group, e.g. from ethyl vinyl ether) remains in the chain. For low DP correct Mn for the actual end groups.',
    ],
    outputs: ['[M]₀ : [initiator]₀', 'Target DP and theoretical Mn at conversion p'],
    references: ['Bielawski, C. W.; Grubbs, R. H. Prog. Polym. Sci. 2007, 32, 1–29.'],
  },
  {
    id: 'ionic',
    name: 'Ionic (anionic / cationic) polymerization',
    family: 'Chain-growth',
    mechanism: 'catalog',
    status: 'planned',
    description: 'Listed for completeness. Formulation (mass / mole / ratio) calculations only; no molecular-weight predictions in v1.0.',
    assumptions: [],
    limitations: ['No predictions: initiation efficiency and termination/transfer are highly system-specific.'],
    outputs: ['Masses, moles, ratios'],
    references: [],
  },
  {
    id: 'other_homopolymerization',
    name: 'Other thermal homopolymerization (benzoxazine, bismaleimide)',
    family: 'Homopolymerization',
    mechanism: 'catalog',
    status: 'planned',
    description: 'Formulation (mass / mole / group concentration) calculations only. Ring-opening of benzoxazines and BMI homo/ene reactions have no reliable general stoichiometric network model.',
    assumptions: [],
    limitations: ['No gel point or network predictions.'],
    outputs: ['Masses, moles, functional group concentrations'],
    references: [],
  },
];

/** Models whose numerical predictions are exposed in the production interface. */
export function isPredictive(m: ReactionModel): boolean {
  return m.status === 'validated' || m.status === 'implemented' || m.status === 'experimental';
}

const byId = new Map(REACTION_MODELS.map((m) => [m.id, m]));

export function getReactionModel(cfg: ReactionConfig): ReactionModel {
  const base = byId.get(cfg.modelId) ?? byId.get('none')!;
  if (base.id === 'generic_ab') {
    const bp = cfg.customByproductM && cfg.customByproductM > 0;
    return {
      ...base,
      sideA: { label: 'A', sites: (cfg.customA ?? []).map((s) => ({ ...s, byproductPerSite: bp ? 1 : undefined })) },
      sideB: { label: 'B', sites: (cfg.customB ?? []).map((s) => ({ ...s })) },
      byproduct: bp ? { name: cfg.customByproductName || 'byproduct', M: cfg.customByproductM! } : undefined,
    };
  }
  return base;
}

export function listReactionModels(): ReactionModel[] {
  return REACTION_MODELS;
}
