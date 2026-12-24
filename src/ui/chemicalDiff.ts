/** Which stored properties differ between the copy in a recipe and the library entry (presentation only). */
import type { Chemical, GroupEntry, StockSolution } from '../engine/types';
import { groupRegistry } from '../engine';

export interface PropertyChange {
  key: string;
  label: string;
  before: string;
  after: string;
  /** Read by the calculation; the others only document the material. */
  calc: boolean;
}

/** Record keeping, not a property of the material. */
const IGNORED = new Set(['id', 'createdAt', 'updatedAt', 'revision', 'builtin']);

const FIELDS: Record<string, { label: string; unit?: string; calc?: boolean }> = {
  purity: { label: 'Purity', unit: '%', calc: true },
  mw: { label: 'Molar mass', unit: 'g/mol', calc: true },
  mn: { label: 'Mn', unit: 'g/mol', calc: true },
  groups: { label: 'Functional groups', calc: true },
  ahew: { label: 'AHEW', unit: 'g/eq', calc: true },
  solidsContent: { label: 'Solids content', unit: 'wt%', calc: true },
  density: { label: 'Density', unit: 'g/mL', calc: true },
  degreeOfFunctionalization: { label: 'Degree of functionalization', unit: '%', calc: true },
  repeatUnitM: { label: 'Repeat unit molar mass', unit: 'g/mol', calc: true },
  volatile: { label: 'Volatile', calc: true },
  vocExempt: { label: 'VOC exempt', calc: true },
  latent: { label: 'Latent catalyst', calc: true },
  kind: { label: 'Kind', calc: true },
  category: { label: 'Type', calc: true },
  costPerKg: { label: 'Cost per kg', calc: true },
  lot: { label: 'Lot' },
  supplier: { label: 'Supplier' },
  name: { label: 'Name' },
  abbreviation: { label: 'Abbreviation' },
  cas: { label: 'CAS number' },
  formula: { label: 'Formula' },
  mwWeightAvg: { label: 'Mw (weight average)', unit: 'g/mol' },
  carrierName: { label: 'Carrier' },
  defaultStock: { label: 'Default stock solution (new rows only)' },
  gradeId: { label: 'Commercial grade record' },
  reference: { label: 'Reference' },
  propertySource: { label: 'Property source' },
  notes: { label: 'Notes' },
};
const ORDER = Object.keys(FIELDS);

const group = (g: GroupEntry, reg: ReturnType<typeof groupRegistry>) =>
  [
    `${g.count ?? '?'} × ${reg.get(g.group)?.name ?? g.group}`,
    g.countKind === 'measured' ? 'measured count' : '',
    g.ew !== undefined ? `EW ${g.ew} g/eq (${g.ewBasis === 'active' ? 'active basis' : 'as supplied'})` : '',
    g.ewSource ?? '',
  ]
    .filter(Boolean)
    .join(', ');
const stock = (s: StockSolution) => `${s.value} ${{ wt_percent: 'wt%', g_per_L: 'g/L', mol_per_L: 'mol/L' }[s.basis]}${s.solventName ? ` in ${s.solventName}` : ''}${s.solutionDensity !== undefined ? `, ${s.solutionDensity} g/mL` : ''}${s.solventVolatile === false ? ', solvent retained' : ''}`;

function show(key: string, v: unknown, reg: ReturnType<typeof groupRegistry>): string {
  if (v === undefined || v === null || v === '') return 'unknown';
  if (key === 'groups') return (v as GroupEntry[]).map((g) => group(g, reg)).join('; ') || 'none';
  if (key === 'defaultStock') return stock(v as StockSolution);
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'object') return JSON.stringify(v);
  const unit = FIELDS[key]?.unit;
  return unit ? `${v} ${unit}` : String(v).replace(/_/g, key === 'kind' || key === 'category' ? ' ' : '_');
}

/** Same content, whatever the key order; an absent and an undefined property are the same. */
export const canon = (v: unknown): string =>
  JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x)) ?? '';

/** Every differing property, calculation inputs first. A property this list does not know is shown by its stored name. */
export function chemicalChanges(before: Chemical, after: Chemical, reg = groupRegistry()): PropertyChange[] {
  const a = before as unknown as Record<string, unknown>;
  const b = after as unknown as Record<string, unknown>;
  const rank = (k: string) => (ORDER.indexOf(k) + 1 || ORDER.length + 1);
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((k) => !IGNORED.has(k) && canon(a[k]) !== canon(b[k]))
    .sort((x, y) => rank(x) - rank(y))
    .map((k) => ({ key: k, label: FIELDS[k]?.label ?? k, before: show(k, a[k], reg), after: show(k, b[k], reg), calc: FIELDS[k] ? !!FIELDS[k].calc : true }));
}
