import type { Bottle, Chemical, SourcedValue, ValueSource } from './types';
import { tryMolarMass } from './formula';

/** The number a source describes. */
export function sourcedValue(c: Chemical, v: SourcedValue): number | undefined {
  return v === 'molarMass' ? c.mn ?? c.mw : c[v];
}

/**
 * Source of a value as it can be shown: 'missing' without a value, 'unstated' when nobody said where it comes from.
 * A molar mass equal to the one of the formula needs no statement: it can be checked here.
 */
export function valueSource(c: Chemical, v: SourcedValue): ValueSource | { kind: 'missing' } | { kind: 'unstated' } {
  const x = sourcedValue(c, v);
  if (x === undefined) return { kind: 'missing' };
  const s = c.sources?.[v];
  if (s) return s;
  if (v === 'molarMass' && c.mn === undefined) {
    const m = tryMolarMass(c.formula);
    if (m !== undefined && Math.abs(m - x) < 0.02) return { kind: 'calculated' };
  }
  return { kind: 'unstated' };
}

export const SOURCE_LABEL: Record<ReturnType<typeof valueSource>['kind'], string> = {
  calculated: 'Calculated',
  published: 'Published',
  datasheet: 'Datasheet',
  typical: 'Typical value',
  measured: 'Lot measured',
  entered: 'Entered by you',
  unstated: 'Not stated',
  missing: 'Missing',
};

const SOURCED: SourcedValue[] = ['molarMass', 'density', 'purity', 'ahew', 'solidsContent'];

/**
 * A changed number must not keep the citation of the old one. Where the value changed and its source did not, the source
 * becomes "entered by you"; where the value was cleared, the source goes with it.
 */
export function reconcileSources(prev: Chemical | undefined, next: Chemical): Chemical {
  const sources = { ...next.sources };
  for (const v of SOURCED) {
    const now = sourcedValue(next, v);
    if (now === undefined) delete sources[v];
    else if (!prev ? !sources[v] : sourcedValue(prev, v) !== now && same(prev.sources?.[v], sources[v])) {
      const m = v === 'molarMass' && next.mn === undefined ? tryMolarMass(next.formula) : undefined;
      sources[v] = m !== undefined && Math.abs(m - now) < 0.02 ? { kind: 'calculated', ref: 'From the molecular formula (IUPAC abridged atomic weights)' } : { kind: 'entered' };
    }
  }
  return { ...next, sources: Object.keys(sources).length ? sources : undefined };
}
const same = (a?: ValueSource, b?: ValueSource) => a?.kind === b?.kind && a?.ref === b?.ref && a?.url === b?.url;

/** Data state of a material in one word, for lists: what was measured, what is missing, or the weakest source used. */
export function dataState(c: Chemical): { label: string; tone: 'ok' | 'info' | 'warn' } {
  if (sourcedValue(c, 'molarMass') === undefined && !c.groups.some((g) => g.ew) && c.ahew === undefined && !['filler', 'additive', 'polymer'].includes(c.category))
    return { label: c.groups.length ? 'No equivalent weight' : 'No molar mass', tone: 'warn' };
  if (c.lot && (c.groups.some((g) => g.ew) || SOURCED.some((v) => valueSource(c, v).kind === 'measured'))) return { label: 'Lot measured', tone: 'ok' };
  if (c.density === undefined) return { label: 'No density', tone: 'warn' };
  const kinds = SOURCED.map((v) => valueSource(c, v).kind).filter((k) => k !== 'missing');
  for (const k of ['unstated', 'entered', 'datasheet', 'typical', 'published'] as const)
    if (kinds.includes(k)) return { label: SOURCE_LABEL[k], tone: k === 'unstated' ? 'warn' : k === 'published' ? 'ok' : 'info' };
  return { label: SOURCE_LABEL.calculated, tone: 'ok' };
}

/** Bottles that can still be weighed from. */
export const usableBottles = (c: Chemical): Bottle[] => (c.bottles ?? []).filter((b) => !b.emptiedOn);
export const pastUseBy = (b: Bottle, today: string): boolean => !!b.useBy && b.useBy < today;

/** What a recipe keeps of a material: its values, not the inventory of the lab. */
export function withoutInventory(c: Chemical): Chemical {
  const { bottles: _b, ...rest } = c;
  void _b;
  return rest;
}
