import type { CustomGroupDef } from './types';

export interface GroupDef {
  id: string;
  name: string;
  /** Short label used in tables and ratio labels. */
  symbol: string;
  description?: string;
  /**
   * Factor converting an industrial titration value (mg KOH/g) to EW: EW = 56100 / value.
   * Listed here only for groups where that convention is standard.
   */
  kohTitration?: 'OH value' | 'acid value' | 'amine value';
  custom?: boolean;
  /** Bond/group that can undergo dynamic covalent exchange (vitrimers, CANs). */
  dynamic?: boolean;
  /** Formed by reaction (product group) rather than typically present in a raw material. */
  product?: boolean;
}

export const BUILTIN_GROUPS: GroupDef[] = [
  { id: 'epoxide', name: 'Epoxide (oxirane)', symbol: 'Epoxide' },
  { id: 'amine_primary', name: 'Primary amine', symbol: 'NH₂', kohTitration: 'amine value', description: 'Counts −NH₂ groups. Contains 2 N–H.' },
  { id: 'amine_secondary', name: 'Secondary amine', symbol: 'NH', kohTitration: 'amine value', description: 'Counts >NH groups. Contains 1 N–H.' },
  { id: 'amine_tertiary', name: 'Tertiary amine', symbol: 'NR₃', description: 'No N–H. Never counted as a reactive amine site; may act as a catalyst.' },
  { id: 'hydroxyl', name: 'Hydroxyl (alcohol)', symbol: 'OH', kohTitration: 'OH value' },
  { id: 'carboxylic_acid', name: 'Carboxylic acid', symbol: 'COOH', kohTitration: 'acid value' },
  { id: 'anhydride', name: 'Cyclic anhydride', symbol: 'Anhydride' },
  { id: 'isocyanate', name: 'Isocyanate', symbol: 'NCO', description: 'EW = 4202 / (%NCO)' },
  { id: 'thiol', name: 'Thiol', symbol: 'SH' },
  { id: 'acrylate', name: 'Acrylate', symbol: 'Acrylate' },
  { id: 'methacrylate', name: 'Methacrylate', symbol: 'Methacrylate' },
  { id: 'acrylamide', name: 'Acrylamide', symbol: 'Acrylamide' },
  { id: 'vinyl', name: 'Vinyl / styrenic C=C', symbol: 'Vinyl' },
  { id: 'allyl', name: 'Allyl (ether/ester/isocyanurate)', symbol: 'Allyl' },
  { id: 'vinyl_ether', name: 'Vinyl ether', symbol: 'Vinyl ether' },
  { id: 'norbornene', name: 'Norbornene', symbol: 'Norbornene' },
  { id: 'maleimide', name: 'Maleimide', symbol: 'Maleimide' },
  { id: 'alkyne', name: 'Alkyne', symbol: 'C≡C' },
  { id: 'organic_azide', name: 'Organic azide', symbol: 'N₃' },
  { id: 'furan_diene', name: 'Furan (Diels–Alder diene)', symbol: 'Furan' },
  { id: 'acetoacetate', name: 'Acetoacetate (β-ketoester)', symbol: 'AcAc' },
  { id: 'aldehyde', name: 'Aldehyde', symbol: 'CHO' },
  { id: 'ketone', name: 'Ketone (reactive carbonyl)', symbol: 'C=O' },
  { id: 'hydrazide', name: 'Terminal acyl hydrazide', symbol: 'CONHNH₂', description: 'One terminal hydrazide condensation site, not two N–H sites.' },
  { id: 'aminooxy', name: 'Aminooxy (O-alkyl hydroxylamine)', symbol: 'ONH₂' },
  { id: 'boronic_acid', name: 'Boronic acid', symbol: 'B(OH)₂' },
  { id: 'chelatable_diol', name: 'Chelatable diol motif (1,2 or 1,3)', symbol: 'Diol pair', description: 'Count independent non-overlapping diol motifs, not individual OH groups.' },
  { id: 'methyl_ester', name: 'Reactive methyl ester (transesterification)', symbol: 'COOMe' },
  { id: 'ethyl_ester', name: 'Reactive ethyl ester (transesterification)', symbol: 'COOEt' },
  { id: 'acyl_chloride', name: 'Acyl chloride', symbol: 'COCl' },
  { id: 'pyridyl_disulfide', name: 'Activated 2-pyridyl disulfide', symbol: 'S–S–Py' },
  { id: 'cyclic_carbonate', name: 'Cyclic carbonate (5-membered)', symbol: 'cCarbonate' },
  { id: 'phenol', name: 'Phenolic OH', symbol: 'ArOH' },
  { id: 'cyanate', name: 'Cyanate ester', symbol: 'OCN' },
  { id: 'silane_h', name: 'Silicon hydride (Si–H)', symbol: 'Si–H' },
  { id: 'benzoxazine', name: 'Benzoxazine ring', symbol: 'Bz' },
  { id: 'silanol', name: 'Silanol (Si–OH)', symbol: 'SiOH' },
  { id: 'alkoxysilane', name: 'Alkoxysilane (Si–OR)', symbol: 'SiOR' },
  { id: 'cyclic_ester', name: 'Cyclic ester / lactone / lactide ring', symbol: 'Lactone' },
  { id: 'cyclic_olefin', name: 'Strained cyclic olefin (ROMP)', symbol: 'c-Olefin' },
  { id: 'ester', name: 'Ester', symbol: 'Ester', dynamic: true, description: 'Exchangeable by transesterification when a suitable catalyst and free OH are present.' },
  { id: 'disulfide', name: 'Disulfide', symbol: 'S–S', dynamic: true },
  { id: 'boronic_ester', name: 'Boronic ester', symbol: 'B(OR)₂', dynamic: true },
  { id: 'raft_cta', name: 'RAFT agent (thiocarbonylthio)', symbol: 'C(=S)S' },
  { id: 'atrp_initiator', name: 'ATRP initiating site (C–X)', symbol: 'C–X' },
  { id: 'alkoxyamine', name: 'Alkoxyamine (NMP initiator)', symbol: 'C–ON' },
  // Product groups formed by reactions (used in the functional group ledger)
  { id: 'beta_hydroxy_amine', name: 'β-Hydroxy amine linkage', symbol: 'C–N(β-OH)', product: true },
  { id: 'beta_hydroxy_ester', name: 'β-Hydroxy ester linkage', symbol: 'β-OH ester', product: true, dynamic: true },
  { id: 'thioether', name: 'Thioether linkage', symbol: 'C–S–C', product: true },
  { id: 'urethane', name: 'Urethane', symbol: 'Urethane', product: true },
  { id: 'hydroxyurethane', name: 'Hydroxyurethane', symbol: 'HU', product: true },
  { id: 'urea', name: 'Urea', symbol: 'Urea', product: true },
  { id: 'thiourethane', name: 'Thiourethane', symbol: 'Thiourethane', product: true, dynamic: true },
  { id: 'amide', name: 'Amide', symbol: 'Amide', product: true },
  { id: 'vinylogous_urethane', name: 'Vinylogous urethane', symbol: 'VU', product: true, dynamic: true },
  { id: 'imine', name: 'Imine', symbol: 'C=N', product: true, dynamic: true },
  { id: 'acylhydrazone', name: 'Acylhydrazone linkage', symbol: 'CONHN=C', product: true, dynamic: true },
  { id: 'oxime', name: 'Oxime ether linkage', symbol: 'C=N–O', product: true, dynamic: true },
  { id: 'triazole', name: '1,2,3-Triazole linkage', symbol: 'Triazole', product: true },
  { id: 'furan_maleimide_adduct', name: 'Furan–maleimide cycloadduct', symbol: 'DA adduct', product: true, dynamic: true },
  { id: 'siloxane', name: 'Siloxane linkage', symbol: 'Si–O–Si', product: true },
  { id: 'carbosilane', name: 'Si–C linkage (hydrosilylation)', symbol: 'Si–C', product: true },
];

const builtinMap = new Map(BUILTIN_GROUPS.map((g) => [g.id, g]));

export function groupRegistry(custom: CustomGroupDef[] = []): Map<string, GroupDef> {
  const map = new Map(builtinMap);
  for (const c of custom) map.set(c.id, { ...c, custom: true });
  return map;
}

export function groupSymbol(id: string, custom: CustomGroupDef[] = []): string {
  return groupRegistry(custom).get(id)?.symbol ?? id;
}

/** Industrial conversions to equivalent weight (g/eq). */
export const industrial = {
  /** OH value, acid value or amine value in mg KOH/g → EW (g/eq). 56100 = 1000 × M(KOH)=56.1 g/mol. */
  ewFromKohValue: (mgKOHperg: number) => 56100 / mgKOHperg,
  kohValueFromEw: (ew: number) => 56100 / ew,
  /** %NCO (w/w) → EW. 4202 = 100 × M(NCO)=42.02 g/mol. */
  ewFromNcoPercent: (pct: number) => 4202 / pct,
  ncoPercentFromEw: (ew: number) => 4202 / ew,
  /** Functional group content in mmol/g → EW. */
  ewFromMmolPerGram: (mmolg: number) => 1000 / mmolg,
};
