import type {
  Basis,
  Chemical,
  Constraint,
  Formulation,
  FormulationLine,
  Quantity,
  RatioConstraint,
  ReactionSystem,
  Role,
  Selector,
  ValueConstraint,
} from './types';
import { withoutInventory } from './valueSources';
import { solveFormulation, type Diagnostic, type SolveResult } from './solver';
import { evaluateMasses, type Evaluation } from './evaluate';
import { analyzeReaction, formulationResults, groupLedger, type Ledger, type ReactionAnalysis, type ResultSection } from './analysis';

export * from './types';
export * from './units';
export * from './valueSources';
export { solveFormulation, type Diagnostic, type SolveResult } from './solver';
export { evaluateMasses, groupInventory, type Evaluation } from './evaluate';
export { describeConstraint, selectorLabel } from './describe';
export { REACTION_MODELS, getReactionModel, listReactionModels, isPredictive, type ReactionModel } from './reactions';
export { BUILTIN_GROUPS, groupRegistry, groupSymbol, industrial } from './groups';
export type { ResultItem, ResultKind, ResultSection, ReactionAnalysis, Ledger } from './analysis';

export interface CalculationResult {
  solve: SolveResult;
  evaluation?: Evaluation;
  composition?: ResultSection[];
  reactions?: ReactionAnalysis[];
  ledger?: Ledger;
  diagnostics: Diagnostic[];
}

/** Full calculation pipeline: solve constraints → exact evaluation → model analyses. */
export function calculate(f: Formulation): CalculationResult {
  const solve = solveFormulation(f);
  const diagnostics = [...solve.diagnostics];
  if (solve.status !== 'solved' || !solve.masses) return { solve, diagnostics };
  return { solve, diagnostics, ...analyzeMasses(f, solve.masses) };
}

/** Analyse given masses (e.g. actual weighed amounts) without solving. */
export function analyzeMasses(f: Formulation, masses: number[]) {
  const evaluation = evaluateMasses(f, masses);
  const composition = formulationResults(f, evaluation);
  const reactions = f.reactions.map((r) => analyzeReaction(f, evaluation, r));
  const ledger = groupLedger(f, evaluation);
  return { evaluation, composition, reactions, ledger };
}

// ---------------------------------------------------------------------------------------
// Builders

let counter = 0;
export function uid(prefix = 'id'): string {
  counter = (counter + 1) % 1e6;
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${rnd}`;
}

export const nowIso = () => new Date().toISOString();
/** The calendar date (YYYY-MM-DD) where the user is; the UTC date is another day for part of the day. */
export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function newReactionSystem(modelId = 'none', name?: string, stage = 1): ReactionSystem {
  return { id: uid('rx'), name: name ?? 'Reaction 1', config: { modelId }, stage };
}

export function newFormulation(name = 'Untitled formulation', modelId = 'none'): Formulation {
  const t = nowIso();
  return {
    id: uid('f'),
    name,
    reactions: [newReactionSystem(modelId, 'Main reaction')],
    lines: [],
    constraints: [],
    analysis: {},
    actuals: [],
    createdAt: t,
    updatedAt: t,
    revision: 0,
    history: [],
  };
}

export function defaultRoleFor(chem: Chemical): Role {
  switch (chem.category) {
    case 'catalyst':
    case 'ligand':
      return 'catalyst';
    case 'initiator':
    case 'photoinitiator':
      return 'initiator';
    case 'raft_agent':
    case 'atrp_initiator':
      return 'control_agent';
    case 'solvent':
      return 'solvent';
    case 'filler':
      return 'filler';
    case 'additive':
      return 'additive';
    case 'polymer':
      return chem.groups.length || (chem.ahew !== undefined && chem.ahew > 0) ? 'reactive' : 'polymer';
    default:
      return 'reactive';
  }
}

export function newLine(chem: Chemical, role?: Role): FormulationLine {
  return {
    id: uid('ln'),
    chemical: structuredClone(withoutInventory(chem)),
    libraryId: chem.id,
    role: role ?? defaultRoleFor(chem),
    stock: chem.defaultStock ? { ...chem.defaultStock } : undefined,
  };
}

export const C = {
  line: (lineId: string): Selector => ({ type: 'line', lineId }),
  lines: (lineIds: string[]): Selector => ({ type: 'lines', lineIds }),
  basis: (basis: Basis): Selector => ({ type: 'basis', basis }),
  side: (reactionId: string, side: 'A' | 'B' | 'AB'): Selector => ({ type: 'side', reactionId, side }),
  reaction: (reactionId: string): Selector => ({ type: 'reaction', reactionId }),
  group: (group: string, lineIds?: string[]): Selector => ({ type: 'group', group, lineIds }),

  value(target: Selector, quantity: Quantity, value: number, extra: Partial<ValueConstraint> = {}): ValueConstraint {
    return { id: uid('c'), type: 'value', target, quantity, value, ...extra };
  },
  ratio(
    num: Selector,
    numQuantity: Quantity,
    den: Selector,
    denQuantity: Quantity,
    value: number,
    scale: RatioConstraint['scale'] = 'ratio',
    extra: Partial<RatioConstraint> = {},
  ): RatioConstraint {
    return { id: uid('c'), type: 'ratio', num, numQuantity, den, denQuantity, value, scale, ...extra };
  },
  /** Total mass of a basis (batch size). */
  batch(basis: Basis, grams: number, unit = 'g'): ValueConstraint {
    return C.value(C.basis(basis), 'mass', grams, { displayUnit: unit });
  },
  /** Stoichiometric equivalent ratio between two sides: eq(num side) / eq(den side) = value. */
  stoich(reactionId: string, numSide: 'A' | 'B', value: number): RatioConstraint {
    return C.ratio(C.side(reactionId, numSide), 'eq', C.side(reactionId, numSide === 'A' ? 'B' : 'A'), 'eq', value);
  },
  /** Molar ratio n_line : n_ref = a : b. */
  molarRatio(lineId: string, refLineId: string, a: number, b: number): RatioConstraint {
    return C.ratio(C.line(lineId), 'moles', C.line(refLineId), 'moles', a / b, 'ratio', { ownerLineId: lineId, pair: [a, b] });
  },
  /** wt% of a basis (the line counted in the basis if it belongs to it). */
  wtPercent(lineId: string, basis: Basis, pct: number): RatioConstraint {
    return C.ratio(C.line(lineId), 'mass', C.basis(basis), 'mass', pct, 'percent', { ownerLineId: lineId });
  },
  phr(lineId: string, pct: number): RatioConstraint {
    return C.ratio(C.line(lineId), 'mass', C.basis('resin'), 'mass', pct, 'phr', { ownerLineId: lineId });
  },
  /** mol% of a line within a set of lines (the set should include the line). */
  molPercentOf(lineId: string, setLineIds: string[], pct: number): RatioConstraint {
    return C.ratio(C.line(lineId), 'moles', C.lines(setLineIds), 'moles', pct, 'percent', { ownerLineId: lineId });
  },
  fixedMass(lineId: string, grams: number, unit = 'g'): ValueConstraint {
    return C.value(C.line(lineId), 'mass', grams, { ownerLineId: lineId, displayUnit: unit });
  },
};

export type { Constraint };
