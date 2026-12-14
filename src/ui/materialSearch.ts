import type { Chemical } from '../engine/types';
import type { GroupDef } from '../engine/groups';
import { materialGradeId } from '../engine/materialLots';

/** Search across actual metadata; all terms must match the same record. */
export function materialMatches(c: Chemical, query: string, registry: Map<string,GroupDef>, categoryLabel: string, groups: string[] = []): boolean {
  if (!groups.every(id=>c.groups.some(g=>g.group===id))) return false;
  const normalize = (s:string) => s.normalize('NFKC').toLowerCase();
  const hay = normalize([c.name,c.abbreviation,c.cas,c.formula,c.category,categoryLabel,c.supplier,c.lot,
    ...c.groups.flatMap(g=>[g.group,registry.get(g.group)?.name,registry.get(g.group)?.symbol]),
    c.ahew !== undefined ? 'AHEW amine hydrogen equivalent weight' : undefined,
  ].filter(Boolean).join(' '));
  return normalize(query).trim().split(/\s+/).filter(Boolean).every(term=>hay.includes(term));
}

/** Group only explicitly linked lots, never records with merely similar names/CAS. */
export function groupMaterialGrades(records: Chemical[]): { id:string; records:Chemical[] }[] {
  const grades = new Map<string,Chemical[]>();
  for (const c of records) {
    const id=materialGradeId(c);
    const group=grades.get(id);
    if(group) group.push(c); else grades.set(id,[c]);
  }
  return [...grades].map(([id,records])=>({id,records}));
}
