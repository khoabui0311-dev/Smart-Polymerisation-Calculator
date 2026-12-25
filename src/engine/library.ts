import type { Chemical, ChemicalCategory, ChemicalKind, GroupEntry, ValueSource } from './types';
import { molarMassFromFormula } from './formula';
import { EXTRA_SEEDS } from './libraryExtra';

/**
 * Built-in example library.
 * - Molar masses are computed from the molecular formula with IUPAC abridged atomic weights.
 * - Densities are only given where a widely published supplier value at ~25 °C exists; they are
 *   labelled as typical values. Purity is left unknown (→ treated as 100 % with a visible note)
 *   because it is lot-specific. Commercial grades carry nominal datasheet values and must be
 *   replaced by the CoA values of the lot in use.
 */
const SRC_FORMULA = 'Molar mass from molecular formula (IUPAC atomic weights).';
const SRC_DENSITY = 'Density: typical supplier value at 25 °C — verify for your lot.';

export interface Seed {
  id: string;
  name: string;
  abbreviation?: string;
  cas?: string;
  formula?: string;
  category: ChemicalCategory;
  kind?: ChemicalKind;
  groups?: GroupEntry[];
  density?: number;
  densitySource?: ValueSource;
  mn?: number;
  ahew?: number;
  notes?: string;
  source?: string;
  volatile?: boolean;
  vocExempt?: boolean;
}

const seeds: Seed[] = [
  // Thiols
  { id: 'eddet', name: '2,2′-(Ethylenedioxy)diethanethiol', abbreviation: 'EDDET', cas: '14970-87-7', formula: 'C6H14O2S2', category: 'chain_extender', groups: [{ group: 'thiol', count: 2 }], density: 1.12 },
  { id: 'tmpmp', name: 'Trimethylolpropane tris(3-mercaptopropionate)', abbreviation: 'TMPMP', cas: '33007-83-9', formula: 'C15H26O6S3', category: 'crosslinker', groups: [{ group: 'thiol', count: 3 }], density: 1.21 },
  { id: 'petmp', name: 'Pentaerythritol tetrakis(3-mercaptopropionate)', abbreviation: 'PETMP', cas: '7575-23-7', formula: 'C17H28O8S4', category: 'crosslinker', groups: [{ group: 'thiol', count: 4 }], density: 1.28 },
  // Acrylates / methacrylates
  { id: 'bdda', name: '1,4-Butanediol diacrylate', abbreviation: 'BDDA', cas: '1070-70-8', formula: 'C10H14O4', category: 'monomer', groups: [{ group: 'acrylate', count: 2 }], density: 1.051 },
  { id: 'hdda', name: '1,6-Hexanediol diacrylate', abbreviation: 'HDDA', cas: '13048-33-4', formula: 'C12H18O4', category: 'monomer', groups: [{ group: 'acrylate', count: 2 }], density: 1.01 },
  { id: 'tmpta', name: 'Trimethylolpropane triacrylate', abbreviation: 'TMPTA', cas: '15625-89-5', formula: 'C15H20O6', category: 'crosslinker', groups: [{ group: 'acrylate', count: 3 }], density: 1.1 },
  {
    id: 'pegda700', name: 'Poly(ethylene glycol) diacrylate, Mn ≈ 700', abbreviation: 'PEGDA-700', cas: '26570-48-9', category: 'oligomer', kind: 'oligomer', mn: 700,
    groups: [{ group: 'acrylate', count: 2 }], density: 1.12, source: 'Nominal Mn from supplier grade name; use NMR end-group analysis for the actual acrylate content.',
  },
  { id: 'mma', name: 'Methyl methacrylate', abbreviation: 'MMA', cas: '80-62-6', formula: 'C5H8O2', category: 'monomer', groups: [{ group: 'methacrylate', count: 1 }], density: 0.936 },
  { id: 'ma', name: 'Methyl acrylate', abbreviation: 'MA', cas: '96-33-3', formula: 'C4H6O2', category: 'monomer', groups: [{ group: 'acrylate', count: 1 }], density: 0.956 },
  { id: 'styrene', name: 'Styrene', abbreviation: 'St', cas: '100-42-5', formula: 'C8H8', category: 'monomer', groups: [{ group: 'vinyl', count: 1 }], density: 0.906 },
  { id: 'egdma', name: 'Ethylene glycol dimethacrylate', abbreviation: 'EGDMA', cas: '97-90-5', formula: 'C10H14O4', category: 'crosslinker', groups: [{ group: 'methacrylate', count: 2 }], density: 1.051 },
  // Epoxies and amines
  {
    id: 'dgeba', name: 'Bisphenol A diglycidyl ether (pure)', abbreviation: 'DGEBA', cas: '1675-54-3', formula: 'C21H24O4', category: 'monomer', groups: [{ group: 'epoxide', count: 2 }], density: 1.16,
    notes: 'Pure compound (EEW 170.2). Commercial liquid epoxy resins (EEW ≈ 182–192) contain oligomers — enter the CoA EEW.',
  },
  { id: 'ipda', name: 'Isophorone diamine', abbreviation: 'IPDA', cas: '2855-13-2', formula: 'C10H22N2', category: 'crosslinker', groups: [{ group: 'amine_primary', count: 2 }], density: 0.924 },
  {
    id: 'tren', name: 'Tris(2-aminoethyl)amine', abbreviation: 'TREN', cas: '4097-89-6', formula: 'C6H18N4', category: 'crosslinker',
    groups: [{ group: 'amine_primary', count: 3 }, { group: 'amine_tertiary', count: 1 }], density: 0.976,
    notes: '3 NH₂ (6 N–H) + 1 tertiary N. Functionality: 6 towards epoxides, 3 towards acetoacetates/isocyanates.',
  },
  { id: 'mxda', name: 'm-Xylylenediamine', abbreviation: 'MXDA', cas: '1477-55-0', formula: 'C8H12N2', category: 'chain_extender', groups: [{ group: 'amine_primary', count: 2 }], density: 1.032 },
  {
    id: 'd230', name: 'Polyetheramine D-230 (commercial grade)', abbreviation: 'D-230', cas: '9046-10-0', category: 'crosslinker', kind: 'oligomer', mn: 230, ahew: 60,
    groups: [{ group: 'amine_primary', count: 2 }], density: 0.948, source: 'Nominal Mn and AHEW from the manufacturer datasheet (typical values) — replace with the CoA of your lot.',
  },
  // Isocyanates / polyols
  { id: 'hdi', name: 'Hexamethylene diisocyanate', abbreviation: 'HDI', cas: '822-06-0', formula: 'C8H12N2O2', category: 'monomer', groups: [{ group: 'isocyanate', count: 2 }], density: 1.047 },
  { id: 'bdo', name: '1,4-Butanediol', abbreviation: 'BDO', cas: '110-63-4', formula: 'C4H10O2', category: 'chain_extender', groups: [{ group: 'hydroxyl', count: 2 }], density: 1.017 },
  { id: 'glycerol', name: 'Glycerol', cas: '56-81-5', formula: 'C3H8O3', category: 'crosslinker', groups: [{ group: 'hydroxyl', count: 3 }], density: 1.26 },
  // Acids
  { id: 'adipic', name: 'Adipic acid', cas: '124-04-9', formula: 'C6H10O4', category: 'monomer', groups: [{ group: 'carboxylic_acid', count: 2 }] },
  { id: 'sebacic', name: 'Sebacic acid', cas: '111-20-6', formula: 'C10H18O4', category: 'monomer', groups: [{ group: 'carboxylic_acid', count: 2 }] },
  // Vitrimer building blocks
  {
    id: 'tmp_acac', name: 'Trimethylolpropane tris(acetoacetate)', abbreviation: 'TMP-AcAc', cas: '22408-91-9', formula: 'C18H26O9', category: 'crosslinker',
    groups: [{ group: 'acetoacetate', count: 3 }, { group: 'ester', count: 3 }], notes: 'Ester count refers to the three acetoacetate esters.',
  },
  { id: 'tbd', name: '1,5,7-Triazabicyclo[4.4.0]dec-5-ene', abbreviation: 'TBD', cas: '5807-14-7', formula: 'C7H13N3', category: 'catalyst' },
  { id: 'dbu', name: '1,8-Diazabicyclo[5.4.0]undec-7-ene', abbreviation: 'DBU', cas: '6674-22-2', formula: 'C9H16N2', category: 'catalyst', density: 1.018 },
  { id: 'tea', name: 'Triethylamine', abbreviation: 'TEA', cas: '121-44-8', formula: 'C6H15N', category: 'catalyst', density: 0.726, groups: [{ group: 'amine_tertiary', count: 1 }] },
  // Initiators
  { id: 'dmpa', name: '2,2-Dimethoxy-2-phenylacetophenone', abbreviation: 'DMPA', cas: '24650-42-8', formula: 'C16H16O3', category: 'photoinitiator' },
  { id: 'tpo', name: 'Diphenyl(2,4,6-trimethylbenzoyl)phosphine oxide', abbreviation: 'TPO', cas: '75980-60-8', formula: 'C22H21O2P', category: 'photoinitiator' },
  { id: 'aibn', name: '2,2′-Azobis(2-methylpropionitrile)', abbreviation: 'AIBN', cas: '78-67-1', formula: 'C8H12N4', category: 'initiator' },
  // Controlled polymerization
  { id: 'cpdb', name: '2-Cyano-2-propyl benzodithioate', abbreviation: 'CPDB', cas: '201611-85-0', formula: 'C11H11NS2', category: 'raft_agent', groups: [{ group: 'raft_cta', count: 1 }] },
  { id: 'ebib', name: 'Ethyl α-bromoisobutyrate', abbreviation: 'EBiB', cas: '600-00-0', formula: 'C6H11BrO2', category: 'atrp_initiator', groups: [{ group: 'atrp_initiator', count: 1 }], density: 1.329 },
  { id: 'cubr', name: 'Copper(I) bromide', cas: '7787-70-4', formula: 'CuBr', category: 'catalyst' },
  { id: 'pmdeta', name: 'N,N,N′,N″,N″-Pentamethyldiethylenetriamine', abbreviation: 'PMDETA', cas: '3030-47-5', formula: 'C9H23N3', category: 'ligand', density: 0.83 },
  { id: 'cl', name: 'ε-Caprolactone', abbreviation: 'ε-CL', cas: '502-44-3', formula: 'C6H10O2', category: 'monomer', groups: [{ group: 'cyclic_ester', count: 1 }], density: 1.03 },
  { id: 'bnoh', name: 'Benzyl alcohol', abbreviation: 'BnOH', cas: '100-51-6', formula: 'C7H8O', category: 'initiator', groups: [{ group: 'hydroxyl', count: 1 }], density: 1.044 },
  { id: 'snoct', name: 'Tin(II) 2-ethylhexanoate', abbreviation: 'Sn(Oct)₂', cas: '301-10-0', formula: 'C16H30O4Sn', category: 'catalyst', density: 1.251 },
  // Solvents
  { id: 'water', name: 'Water', formula: 'H2O', cas: '7732-18-5', category: 'solvent', density: 0.997, vocExempt: true },
  { id: 'thf', name: 'Tetrahydrofuran', abbreviation: 'THF', cas: '109-99-9', formula: 'C4H8O', category: 'solvent', density: 0.889 },
  { id: 'toluene', name: 'Toluene', cas: '108-88-3', formula: 'C7H8', category: 'solvent', density: 0.867 },
  { id: 'dcm', name: 'Dichloromethane', abbreviation: 'DCM', cas: '75-09-2', formula: 'CH2Cl2', category: 'solvent', density: 1.325 },
  { id: 'dmf', name: 'N,N-Dimethylformamide', abbreviation: 'DMF', cas: '68-12-2', formula: 'C3H7NO', category: 'solvent', density: 0.944 },
  { id: 'acetone', name: 'Acetone', cas: '67-64-1', formula: 'C3H6O', category: 'solvent', density: 0.791 },
  // Fillers
  { id: 'fumed_silica', name: 'Fumed silica (hydrophilic)', cas: '112945-52-5', category: 'filler', kind: 'mixture', density: 2.2, source: 'Skeletal density of amorphous silica (typical).' },
];

const TYPICAL: ValueSource = { kind: 'typical', ref: 'Typical supplier value at about 25 °C. Check it for your lot.' };
const FORMULA: ValueSource = { kind: 'calculated', ref: 'From the molecular formula (IUPAC abridged atomic weights)' };
const GRADE: ValueSource = { kind: 'datasheet', ref: 'Nominal value of the commercial grade. Replace it with the certificate of your lot.' };

export function builtinLibrary(): Chemical[] {
  const t = '2026-01-01T00:00:00.000Z';
  return [...seeds, ...EXTRA_SEEDS].map((s) => {
    const mw = s.formula ? molarMassFromFormula(s.formula) : undefined;
    const sources = [s.formula ? SRC_FORMULA : undefined, s.densitySource ? undefined : s.density !== undefined && !s.source ? SRC_DENSITY : undefined, s.source].filter(Boolean);
    return {
      id: `builtin_${s.id}`,
      name: s.name,
      abbreviation: s.abbreviation,
      cas: s.cas,
      formula: s.formula,
      kind: s.kind ?? 'small_molecule',
      category: s.category,
      mw: s.mn ? undefined : mw,
      mn: s.mn,
      density: s.density,
      groups: s.groups ?? [],
      ahew: s.ahew,
      volatile: s.category === 'solvent' ? true : undefined,
      vocExempt: s.vocExempt,
      propertySource: sources.join(' ') || 'No molar mass or density is given: it depends on the grade. Enter them from the datasheet or certificate.',
      sources: {
        ...(s.mn ? { molarMass: GRADE } : mw !== undefined ? { molarMass: FORMULA } : {}),
        ...(s.density !== undefined ? { density: s.densitySource ?? TYPICAL } : {}),
        ...(s.ahew !== undefined ? { ahew: GRADE } : {}),
      },
      notes: s.notes,
      builtin: true,
      createdAt: t,
      updatedAt: t,
      revision: 1,
    };
  });
}
