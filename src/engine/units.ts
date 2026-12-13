/**
 * Laboratory unit handling.
 *
 * Internal base units (used everywhere inside the engine):
 *   mass   → g
 *   volume → mL
 *   amount → mol
 *   equivalents → eq (mol of reactive sites)
 *
 * Conversions are exact decimal factors; no rounding is applied here.
 */

export type Dimension = 'mass' | 'volume' | 'amount' | 'equivalents';

export const UNITS = {
  mass: { mg: 1e-3, g: 1, kg: 1e3 },
  volume: { 'µL': 1e-3, mL: 1, L: 1e3 },
  amount: { 'µmol': 1e-6, mmol: 1e-3, mol: 1 },
  equivalents: { 'µeq': 1e-6, meq: 1e-3, eq: 1 },
} as const;

export type MassUnit = keyof typeof UNITS.mass;
export type VolumeUnit = keyof typeof UNITS.volume;
export type AmountUnit = keyof typeof UNITS.amount;
export type EqUnit = keyof typeof UNITS.equivalents;
export type AnyUnit = MassUnit | VolumeUnit | AmountUnit | EqUnit;

export const BASE_UNIT: Record<Dimension, AnyUnit> = {
  mass: 'g',
  volume: 'mL',
  amount: 'mol',
  equivalents: 'eq',
};

export function dimensionOf(unit: string): Dimension | undefined {
  for (const dim of Object.keys(UNITS) as Dimension[]) {
    if (unit in UNITS[dim]) return dim;
  }
  return undefined;
}

/** Convert a value expressed in `unit` to the engine base unit of its dimension. */
export function toBase(value: number, unit: string): number {
  const dim = dimensionOf(unit);
  if (!dim) throw new Error(`Unknown unit "${unit}"`);
  return value * (UNITS[dim] as Record<string, number>)[unit];
}

/** Convert a value in base units to `unit`. */
export function fromBase(value: number, unit: string): number {
  const dim = dimensionOf(unit);
  if (!dim) throw new Error(`Unknown unit "${unit}"`);
  return value / (UNITS[dim] as Record<string, number>)[unit];
}

export function convert(value: number, from: string, to: string): number {
  const d1 = dimensionOf(from);
  const d2 = dimensionOf(to);
  if (!d1 || !d2) throw new Error(`Unknown unit "${!d1 ? from : to}"`);
  if (d1 !== d2) throw new Error(`Cannot convert ${d1} (${from}) to ${d2} (${to})`);
  return fromBase(toBase(value, from), to);
}

export function unitsFor(dim: Dimension): string[] {
  return Object.keys(UNITS[dim]);
}

/** Choose a readable unit for a base-unit value (e.g. 0.0123 g → mg). */
export function autoUnit(valueBase: number, dim: Dimension): AnyUnit {
  const abs = Math.abs(valueBase);
  switch (dim) {
    case 'mass':
      return abs !== 0 && abs < 0.1 ? 'mg' : abs >= 1000 ? 'kg' : 'g';
    case 'volume':
      return abs !== 0 && abs < 0.1 ? 'µL' : abs >= 1000 ? 'L' : 'mL';
    case 'amount':
      return abs !== 0 && abs < 1e-3 ? 'µmol' : abs < 1 ? 'mmol' : 'mol';
    case 'equivalents':
      return abs !== 0 && abs < 1e-3 ? 'µeq' : abs < 1 ? 'meq' : 'eq';
  }
}

/**
 * Format a number to a given number of significant figures without exponent
 * notation for typical laboratory magnitudes.
 */
export function formatSig(value: number | undefined | null, sig = 4): string {
  if (value === undefined || value === null || !Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e6 || abs < 1e-4) return value.toExponential(sig - 1);
  const digits = Math.max(0, sig - 1 - Math.floor(Math.log10(abs)));
  return value.toFixed(Math.min(digits, 8));
}

/** Fixed-decimal formatting (e.g. balances reading to 0.1 mg → 4 decimals in g). */
export function formatFixed(value: number | undefined | null, decimals: number): string {
  if (value === undefined || value === null || !Number.isFinite(value)) return '—';
  return value.toFixed(decimals);
}

export function formatQuantity(valueBase: number | undefined, dim: Dimension, sig = 4, unit?: string): string {
  if (valueBase === undefined || !Number.isFinite(valueBase)) return '—';
  const u = unit ?? autoUnit(valueBase, dim);
  return `${formatSig(fromBase(valueBase, u), sig)} ${u}`;
}
