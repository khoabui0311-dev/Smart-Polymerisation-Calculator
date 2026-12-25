import type { Chemical } from './types';

/** A lot is its own record. Copy identity, not measurements from a different batch. */
export function newMaterialLot(source: Chemical, id: string, timestamp: string): Chemical {
  return {
    id, gradeId: source.gradeId ?? source.id,
    name: source.name, abbreviation: source.abbreviation, cas: source.cas,
    kind: source.kind, category: source.category, supplier: source.supplier,
    formula: source.formula,
    mw: source.kind === 'small_molecule' ? source.mw : undefined,
    sources: source.kind === 'small_molecule' && source.mw !== undefined && source.sources?.molarMass ? { molarMass: source.sources.molarMass } : undefined,
    volatile: source.volatile, vocExempt: source.vocExempt,
    groups: source.groups.map(g => ({
      group: g.group,
      ...(source.kind === 'small_molecule' && g.countKind !== 'measured'
        ? { count: g.count, countKind: g.countKind ?? 'nominal' } : {}),
    })),
    builtin: false, createdAt: timestamp, updatedAt: timestamp, revision: 1,
  };
}

export const materialGradeId = (c: Chemical): string => c.gradeId ?? c.id;
