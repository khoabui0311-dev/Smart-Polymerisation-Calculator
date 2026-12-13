import type { Chemical, GroupEntry, Formulation, Role } from '../src/engine';
import { newFormulation, newLine, newReactionSystem } from '../src/engine';

let n = 0;
export function chem(name: string, props: Partial<Chemical> & { groups?: GroupEntry[] } = {}): Chemical {
  n++;
  return {
    id: `test_${n}`,
    name,
    kind: 'small_molecule',
    category: 'monomer',
    groups: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    revision: 1,
    ...props,
  };
}

export function form(modelId = 'none'): Formulation {
  return newFormulation('test', modelId);
}

export function add(f: Formulation, c: Chemical, role?: Role) {
  const l = newLine(c, role);
  f.lines.push(l);
  return l;
}

export function addReaction(f: Formulation, modelId: string, name: string, stage = 1) {
  const r = newReactionSystem(modelId, name, stage);
  f.reactions.push(r);
  return r;
}

/** Relative closeness helper for numeric expectations. */
export function close(actual: number | undefined, expected: number, rel = 1e-9) {
  expect(actual).toBeDefined();
  const tol = Math.max(Math.abs(expected) * rel, 1e-12);
  expect(Math.abs((actual as number) - expected)).toBeLessThanOrEqual(tol);
}
