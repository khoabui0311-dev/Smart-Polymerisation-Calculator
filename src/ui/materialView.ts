import type { Chemical } from '../engine/types';
import type { GroupDef } from '../engine/groups';
import { dataState, usableBottles } from '../engine/valueSources';
import { groupRegistry } from '../engine';

export interface Reacting {
  /** e.g. "4 N–H", "2 epoxide". */
  text: string;
  /** e.g. "N–H", "Epoxide". */
  label: string;
  /** Mass per mole of groups in g/eq; undefined when it cannot be known from this record. */
  ew?: number;
  /** Measured or entered as such, instead of molar mass divided by the number of groups. */
  given: boolean;
}

/**
 * What a material brings to a reaction, for reading in lists. N–H of primary and secondary amines is counted together, as in
 * an epoxy–amine recipe; a recipe itself always counts the sites of its own reaction.
 */
export function reactingGroups(c: Chemical, reg: Map<string, GroupDef> = groupRegistry()): Reacting[] {
  const M = c.mn ?? c.mw;
  const out: Reacting[] = [];
  const amines = c.groups.filter((g) => g.group === 'amine_primary' || g.group === 'amine_secondary');
  if (amines.length || c.ahew) {
    const known = amines.length > 0 && amines.every((g) => g.count !== undefined);
    const nh = known ? amines.reduce((s, g) => s + g.count! * (g.group === 'amine_primary' ? 2 : 1), 0) : undefined;
    out.push({ label: 'N–H', text: nh === undefined ? 'N–H' : `${+nh.toPrecision(3)} N–H`, ew: c.ahew ?? (nh && M ? M / nh : undefined), given: c.ahew !== undefined });
  }
  for (const g of c.groups) {
    if (amines.includes(g)) continue;
    const def = reg.get(g.group);
    const label = def?.name.replace(/\s*\(.*\)$/, '') ?? g.group;
    out.push({
      label,
      text: `${g.count === undefined ? '' : `${+g.count.toPrecision(3)} `}${label.toLowerCase()}`,
      ew: g.ew ?? (g.count && M ? M / g.count / (g.countKind === 'measured' ? 1 : (c.degreeOfFunctionalization ?? 100) / 100) : undefined),
      given: g.ew !== undefined,
    });
  }
  return out;
}

/** Lots and bottles of one material (all its records) in a few words. */
export function labStock(records: Chemical[]): string | undefined {
  const bottles = records.reduce((n, c) => n + usableBottles(c).length, 0);
  if (bottles) return `${bottles} bottle${bottles === 1 ? '' : 's'}`;
  const lots = records.filter((c) => c.lot).length;
  return lots ? `${lots} lot${lots === 1 ? '' : 's'}` : undefined;
}

/** The best known data state among the records of a material: a measured lot says more than the general entry. */
export function gradeState(records: Chemical[]) {
  const general = records.find((c) => !c.lot) ?? records[0];
  return records.map(dataState).find((s) => s.label === 'Lot measured') ?? dataState(general);
}
