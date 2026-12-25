/**
 * Translation layer between the constraint engine and the researcher.
 * Turns constraints into named formulation targets and solver diagnostics into
 * actionable, scientific explanations. Contains no chemistry of its own.
 */
import type { Basis, Constraint, Formulation } from '../engine/types';
import { describeConstraint, formatSig, fromBase, getReactionModel, REACTION_MODELS, type CalculationResult } from '../engine';
import { detectSpec } from './specs';

export const lineName = (f: Formulation, id: string) => {
  const l = f.lines.find((x) => x.id === id);
  return l ? l.chemical.abbreviation || l.chemical.name : 'removed material';
};

export const BASIS_NOUN: Record<Basis, string> = {
  total: 'total formulation',
  reactive: 'reactive components',
  solids: 'dry solids',
  resin: 'resin / rubber',
  retained: 'retained dry mass',
  solvent: 'solvent',
};

const BATCH_LABEL: Record<Basis, string> = {
  total: 'Total batch mass',
  reactive: 'Reactive mass',
  solids: 'Dry solids mass',
  resin: 'Resin / rubber mass',
  retained: 'Retained dry mass',
  solvent: 'Solvent mass',
};

export type TargetKind = 'batch' | 'ratio' | 'solids' | 'share' | 'other';

export interface TargetInfo {
  kind: TargetKind;
  label: string;
  /** Value in display unit, for inline editing. */
  value?: number;
  unit?: string;
  basis?: Basis;
  /** Full sentence for lists and messages. */
  text: string;
}

function sideLabel(f: Formulation, reactionId: string, side: 'A' | 'B' | 'AB'): string {
  const r = f.reactions.find((x) => x.id === reactionId);
  if (!r) return side;
  const m = getReactionModel(r.config);
  if (side === 'AB') return `${m.sideA?.label ?? 'A'} + ${m.sideB?.label ?? 'B'}`;
  return (side === 'A' ? m.sideA?.label : m.sideB?.label) ?? side;
}

/** A formulation-level (not material-owned) constraint as a named target. */
export function targetInfo(c: Constraint, f: Formulation): TargetInfo {
  if (c.type === 'value' && c.target.type === 'basis' && c.quantity === 'mass') {
    const unit = c.displayUnit ?? 'g';
    const value = +fromBase(c.value, unit).toPrecision(10);
    const gel = f.lines.some(l=>l.processingFate==='retained_liquid');
    const label = gel && c.target.basis==='retained' ? 'Final material mass' : gel && c.target.basis==='solids' ? 'Matrix precursor mass' : BATCH_LABEL[c.target.basis];
    return { kind: 'batch', label, value, unit, basis: c.target.basis, text: `${label}: ${String(+value.toPrecision(6))} ${unit}` };
  }
  if (c.type === 'ratio' && c.num.type === 'side' && c.den.type === 'side' && c.numQuantity === 'eq' && c.denQuantity === 'eq') {
    const multi = f.reactions.length > 1 ? ` (${f.reactions.find((r) => r.id === (c.num as { reactionId: string }).reactionId)?.name ?? ''})` : '';
    const label = `${sideLabel(f, c.num.reactionId, c.num.side)} : ${sideLabel(f, c.den.reactionId, c.den.side)} ratio${multi}`;
    return { kind: 'ratio', label, value: c.value, text: `${label}: ${String(+c.value.toPrecision(6))}` };
  }
  if (
    c.type === 'ratio' &&
    c.scale === 'percent' &&
    c.num.type === 'basis' &&
    c.num.basis === 'solids' &&
    c.den.type === 'basis' &&
    c.den.basis === 'total' &&
    c.numQuantity === 'mass' &&
    c.denQuantity === 'mass'
  ) {
    const label=f.lines.some(l=>l.processingFate==='retained_liquid')?'Matrix precursor content':'Solids content';
    return { kind: 'solids', label, value: c.value, unit: 'wt%', text: `${label}: ${String(+c.value.toPrecision(6))} wt%` };
  }
  // Share of one network (IPN subsystem) in a basis, e.g. 80 wt% of the retained dry material
  if (c.type === 'ratio' && c.scale === 'percent' && c.num.type === 'reaction' && c.den.type === 'basis' && c.numQuantity === c.denQuantity && !c.label) {
    const r = f.reactions.find((x) => x.id === (c.num as { reactionId: string }).reactionId);
    const of = c.numQuantity === 'retainedMass' || c.den.basis === 'retained' ? (f.lines.some(l=>l.processingFate==='retained_liquid') ? 'final retained material' : 'final dry material') : c.numQuantity === 'solidsMass' ? 'dry solids' : BASIS_NOUN[c.den.basis];
    const label = `${r?.name ?? 'Network'} share of the ${of}`;
    return { kind: 'share', label, value: c.value, unit: 'wt%', text: `${label}: ${String(+c.value.toPrecision(6))} wt%` };
  }
  const text = describeConstraint(c, f);
  return { kind: 'other', label: text, text };
}

/** Short description of how a material's amount is determined (its own target). */
export function lineTargetText(f: Formulation, lineId: string): { text: string; isAmount: boolean } | undefined {
  const { kind, c, params: p } = detectSpec(f, lineId);
  if (!c) return undefined;
  const v = (x?: number) => (x === undefined ? '?' : String(+x.toPrecision(6)));
  const names = (ids?: string[]) => (ids ?? []).map((id) => lineName(f, id)).join(' + ');
  switch (kind) {
    case 'amount':
      return { text: `${v(p.value)} ${p.unit}`, isAmount: true };
    case 'wt':
      return { text: `${v(p.value)} wt% of ${BASIS_NOUN[p.basis ?? 'total']}`, isAmount: false };
    case 'retainedwt':
      return {text:`${v(p.value)} wt% of final retained material (retained fraction)`,isAmount:false};
    case 'phr':
      return { text: `${v(p.value)} phr${f.resinLineIds?.length && f.resinLineIds.length < 3 ? ` on ${names(f.resinLineIds)}` : ''}`, isAmount: false };
    case 'molratio':
      return { text: `${v(p.a)} : ${v(p.b)} mol to ${lineName(f, p.refLineId!)}`, isAmount: false };
    case 'molpct':
      return { text: `${v(p.value)} mol% of ${names(p.setLineIds)}`, isAmount: false };
    case 'molrel':
      return { text: `${v(p.value)} mol% relative to ${names(p.setLineIds)}`, isAmount: false };
    case 'eqpct':
      return { text: `${v(p.value)}% of ${sideLabel(f, p.reactionId!, p.side ?? 'B')} equivalents`, isAmount: false };
    case 'loading':
      return { text: `${v(p.value)} mol% per ${p.refGroup ? p.refGroup.replace(/_/g, ' ') + ' group' : sideLabel(f, p.reactionId!, p.side ?? 'A') + ' group'}`, isAmount: false };
    case 'volpct':
      return { text: `${v(p.value)} vol% of total`, isAmount: false };
    case 'conc':
      return { text: `${v(p.value)} mol/L`, isAmount: false };
    default:
      return { text: describeConstraint(c, f).replace(/^[^:]+:\s*/, ''), isAmount: false };
  }
}

/** Name any constraint in plain words (for messages). */
export function constraintName(f: Formulation, id: string): string {
  const c = f.constraints.find((x) => x.id === id);
  if (!c) return 'a removed target';
  if (c.ownerLineId) {
    const t = lineTargetText(f, c.ownerLineId);
    return `${lineName(f, c.ownerLineId)} = ${t?.text ?? describeConstraint(c, f)}`;
  }
  return targetInfo(c, f).text;
}

// -----------------------------------------------------------------------------------------
// Status

export type Tone = 'ok' | 'info' | 'warn' | 'error';
export interface StatusAction {
  label: string;
  kind: 'remove-constraint' | 'add-batch' | 'add-ratio' | 'focus-line' | 'phr-reference';
  id?: string;
}
export interface FriendlyStatus {
  tone: Tone;
  title: string;
  detail?: string;
  /** Why this matters (incomplete/error states), in plain words. */
  why?: string;
  /** Solved: the targets and entries that the calculated amounts satisfy. */
  satisfied?: string[];
  /** Lines needing input (amber) and lines/targets in conflict (red). */
  missingLineIds: string[];
  conflictLineIds: string[];
  conflictConstraintIds: string[];
  actions: StatusAction[];
  /** Secondary messages (redundancy, zero amounts). */
  notes: { tone: Tone; text: string; actions: StatusAction[] }[];
}

const hasStepRatio = (f: Formulation, rid: string) =>
  f.constraints.some((c) => c.type === 'ratio' && c.num.type === 'side' && c.num.reactionId === rid && c.den.type === 'side' && c.numQuantity === 'eq');

function lineIdsOf(f: Formulation, ids: string[]): string[] {
  return ids.map((id) => f.constraints.find((c) => c.id === id)?.ownerLineId).filter(Boolean) as string[];
}

const PHR_CODES = ['phr-basis-unconfirmed', 'phr-overlap'];

/** The status in plain words. A missing phr reference can be chosen from it, whichever problem is named first. */
export function friendlyStatus(f: Formulation, res: CalculationResult): FriendlyStatus {
  const out = statusOf(f, res);
  if (res.solve.status !== 'invalid') return out;
  for (const d of res.diagnostics.filter((x) => PHR_CODES.includes(x.code))) {
    const id = f.constraints.find((c) => c.id === d.constraintIds?.[0])?.ownerLineId;
    const text = id ? `Choose what the 100 parts of phr refer to for ${lineName(f, id)}.` : 'Choose what the 100 parts of phr refer to.';
    out.detail = out.detail?.replace(d.message, text);
    if (out.actions.some((a) => a.kind === 'phr-reference')) continue;
    if (!out.title.includes('phr') && !out.detail?.includes(text)) out.notes.push({ tone: 'warn', text, actions: [] });
    if (id) out.actions.unshift({ label: 'Choose the phr reference…', kind: 'phr-reference', id });
  }
  return out;
}

function statusOf(f: Formulation, res: CalculationResult): FriendlyStatus {
  const s = res.solve.status;
  const diags = res.diagnostics;
  const out: FriendlyStatus = { tone: 'ok', title: '', missingLineIds: [], conflictLineIds: [], conflictConstraintIds: [], actions: [], notes: [] };
  const removeActions = (ids: string[]) => ids.map((id) => ({ label: `Remove “${constraintName(f, id)}”`, kind: 'remove-constraint' as const, id }));

  // secondary notes, shown whatever the status
  for (const d of diags.filter((x) => x.code === 'redundant')) {
    const ids = d.constraintIds ?? [];
    out.notes.push({
      tone: 'warn',
      text: `${ids.map((id) => `“${constraintName(f, id)}”`).join(' and ')} describe the same thing. Keep one of them, otherwise changing a value later will create a conflict.`,
      actions: removeActions(ids),
    });
  }
  for (const d of diags.filter((x) => x.code === 'zero-amount')) out.notes.push({ tone: 'info', text: d.message, actions: [] });

  const stepRx = f.reactions.filter((r) => getReactionModel(r.config).mechanism === 'step');
  switch (s) {
    case 'empty':
      out.tone = 'info';
      out.title = 'Add the materials of your formulation.';
      out.detail = 'Type a name, abbreviation or CAS number in the row below the table, or paste rows from Excel. Then type the amounts you know, or set how much to prepare and a reaction ratio.';
      out.why = 'PolyLab calculates the amounts you do not enter from the amounts and targets you do.';
      return out;
    case 'solved':
      out.tone = 'ok';
      // The arithmetic is complete. Whether the material data behind it are good enough to weigh is a separate
      // question: see inputChecks().
      out.title = 'Amounts calculated.';
      out.detail = 'Every amount is determined, and all your targets and entered quantities are satisfied.';
      out.satisfied = f.constraints.filter((c) => !c.ownerLineId).map((c) => targetInfo(c, f).text);
      {
        const own = f.constraints.filter((c) => c.ownerLineId).length;
        if (own) out.satisfied.push(`${own} amount${own === 1 ? '' : 's'} or material target${own === 1 ? '' : 's'} in the table`);
      }
      return out;
    case 'underdetermined': {
      const d = diags.find((x) => x.code === 'underdetermined');
      const dof = res.solve.degreesOfFreedom;
      const missing = Math.max(1, dof.unknowns - dof.independent);
      out.tone = 'info';
      out.title = missing === 1 ? 'One more quantity or target is needed.' : `${missing} more quantities or targets are needed.`;
      out.missingLineIds = d?.lineIds ?? [];
      const noScale = !f.constraints.some((c) => c.type === 'value');
      const names = out.missingLineIds.map((id) => lineName(f, id));
      out.detail = noScale
        ? 'Nothing fixes the size of the batch yet. Set a batch size, or type the amount of one material.'
        : `Not yet determined: ${names.join(', ')}. Type an amount for one of them, or add a target that relates them.`;
      out.why = noScale
        ? 'Ratios and percentages describe proportions only; one quantity is needed to fix the actual amounts.'
        : 'Each material needs either an amount or a relation to the others (a ratio, wt%, phr, loading) before its mass can be calculated.';
      if (noScale) out.actions.push({ label: 'Set how much to prepare', kind: 'add-batch' });
      for (const r of stepRx) if (!hasStepRatio(f, r.id)) out.actions.push({ label: `Set ${getReactionModel(r.config).ratioName ?? 'reaction'} ratio`, kind: 'add-ratio', id: r.id });
      return out;
    }
    case 'contradictory': {
      const d = diags.find((x) => x.code === 'contradictory');
      const ids = d?.constraintIds ?? [];
      const ratio = ids.map((id) => f.constraints.find((c) => c.id === id)).find((c) => c && !c.ownerLineId && targetInfo(c, f).kind === 'ratio');
      out.tone = 'error';
      out.title = ratio ? `Your entered quantities cannot satisfy the target ${targetInfo(ratio, f).label}.` : 'These entries cannot all be true at the same time.';
      out.detail = `Conflicting: ${ids.map((id) => `“${constraintName(f, id)}”`).join(', ')}. Change or remove one of them — the calculation never changes your entries by itself.`;
      out.why = 'Each entry fixes one relation between the amounts; together these over-determine the recipe.';
      out.conflictConstraintIds = ids;
      out.conflictLineIds = lineIdsOf(f, ids);
      out.actions = removeActions(ids);
      return out;
    }
    case 'impossible': {
      const d = diags.find((x) => x.code === 'negative-amount');
      const names = (d?.lineIds ?? []).map((id) => lineName(f, id));
      out.tone = 'error';
      out.title = `This would need a negative amount of ${names.join(', ')}.`;
      out.detail = 'Usually the percentages add up to more than 100 % of their basis, or a fixed amount is larger than a total it belongs to.';
      out.conflictLineIds = d?.lineIds ?? [];
      return out;
    }
    default: {
      // invalid: missing data or malformed targets
      out.tone = 'error';
      const errs = diags.filter((x) => x.severity === 'error');
      const first = errs[0];
      const lineIssues = diags.filter((x) => x.code === 'line-issue');
      if (first?.code === 'no-scale') {
        out.title = 'Nothing fixes the size of the batch.';
        out.detail = 'All targets are ratios or percentages. Set how much to prepare, or type the amount of one material.';
        out.why = 'Ratios and percentages describe proportions only; one quantity is needed to fix the actual amounts.';
        out.actions.push({ label: 'Set how much to prepare', kind: 'add-batch' });
        return out;
      }
      if (first && (first.code === 'empty-target' || first.code === 'empty-reference') && errs.every((x) => x.code === 'empty-target' || x.code === 'empty-reference')) {
        // A target refers to groups or materials that are not in the table yet: ask for them.
        const ids = errs.flatMap((x) => x.constraintIds ?? []);
        const c = f.constraints.find((x) => x.id === ids[0]);
        out.tone = 'info';
        if (c && c.type === 'ratio' && c.num.type === 'side' && c.den.type === 'side') {
          const a = sideLabel(f, c.num.reactionId, c.num.side);
          const b = sideLabel(f, c.den.reactionId, c.den.side);
          out.title = `Add a material for the ${a} : ${b} ratio.`;
          out.detail = `The ratio needs at least one material carrying ${a} groups and one carrying ${b} groups. Add the missing one below — or check the functional groups in the material's properties.`;
        } else {
          out.title = 'A target refers to something not in the formulation yet.';
          out.detail = `${ids.map((id) => `“${constraintName(f, id)}”`).join(', ')} applies to no material at the moment. Add the material it refers to, or remove the target.`;
          out.actions = removeActions(ids);
        }
        out.conflictConstraintIds = ids;
        return out;
      }
      if (first && PHR_CODES.includes(first.code)) {
        const ids = first.constraintIds ?? [];
        const own = f.constraints.find((c) => c.id === ids[0])?.ownerLineId;
        out.title = first.code === 'phr-overlap' ? 'A material in phr cannot be part of its own reference.' : 'Choose what the 100 parts of phr refer to.';
        out.detail =
          first.code === 'phr-overlap'
            ? `“${ids.map((id) => constraintName(f, id)).join(', ')}” counts the material itself in the 100 parts. Change the reference, or use weight % for this material.`
            : `“${ids.map((id) => constraintName(f, id)).join(', ')}” needs a base resin or rubber. A recipe with reactive materials does not say which of them it is, and the hardener is not included by default.`;
        out.conflictConstraintIds = ids;
        out.conflictLineIds = lineIdsOf(f, ids);
        // Only a phr target of a material has the editor that asks for the reference.
        if (own) out.actions.push({ label: 'Choose the phr reference…', kind: 'phr-reference', id: own });
        out.actions.push(...removeActions(ids));
        return out;
      }
      if (first?.code === 'missing-property') {
        const id = first.constraintIds?.[0];
        const what = /: (.*) is unknown\.$/.exec(first.message)?.[1] ?? 'a property';
        out.title = 'Some material data are missing.';
        out.detail = `To use “${id ? constraintName(f, id) : 'this target'}”, the ${what} must be known. Add it in the material's properties, or use a different target.`;
        out.conflictConstraintIds = first.constraintIds ?? [];
        out.conflictLineIds = lineIdsOf(f, out.conflictConstraintIds);
        out.actions = removeActions(out.conflictConstraintIds);
        return out;
      }
      if (first?.code === 'fraction-over-100') {
        out.title = 'A percentage target is above 100 %.';
        out.detail = first.constraintIds?.map((id) => `“${constraintName(f, id)}”`).join(', ');
        out.conflictConstraintIds = first.constraintIds ?? [];
        out.conflictLineIds = lineIdsOf(f, out.conflictConstraintIds);
        return out;
      }
      if (lineIssues.length) {
        out.title = 'Some material data are missing.';
        out.detail = lineIssues.map((x) => x.message).join(' ');
        out.conflictLineIds = lineIssues.flatMap((x) => x.lineIds ?? []);
        return out;
      }
      out.title = 'This formulation cannot be calculated yet.';
      out.detail = errs.map((x) => x.message).join(' ');
      out.conflictConstraintIds = errs.flatMap((x) => x.constraintIds ?? []);
      out.actions = removeActions(out.conflictConstraintIds);
      return out;
    }
  }
}

// -----------------------------------------------------------------------------------------
// Assumptions that affect the displayed numbers (always visible, summarized)

export interface Assumption {
  text: string;
  lineIds: string[];
  /** A chemistry warning from the reaction analysis (shown first, highlighted). */
  warn?: boolean;
  /** A material value that is not stated and was filled in by the calculation. */
  unstated?: 'purity' | 'molar-mass' | 'other';
}

/**
 * What to check before weighing: values of materials in the recipe that nobody stated and the calculation had to
 * assume. Chemistry warnings and choices made on purpose (e.g. a processing fate) are not in this list.
 */
export const inputChecks = (f: Formulation, res: CalculationResult): Assumption[] => assumptions(f, res).filter((a) => a.unstated && a.lineIds.length > 0);

/** The materials concerned, each once. */
export const checkedLineIds = (checks: Assumption[]): string[] => [...new Set(checks.flatMap((c) => c.lineIds))];

export function assumptions(f: Formulation, res: CalculationResult): Assumption[] {
  const co = res.solve.coefficients;
  const out: Assumption[] = [];
  // Chemistry warnings from the reaction analysis: shown first, because the analysis panel is collapsed by default.
  for (const ra of res.reactions ?? []) {
    if (ra.model.mechanism === 'none') continue;
    const name = f.reactions.find((r) => r.id === ra.reactionId)?.name ?? ra.model.name;
    for (const w of ra.warnings) {
      // Routine notes stay in the analysis panel: no stated conversion, inert additives assigned to the reaction.
      if (/^No conversion stated|does not take part in this reaction/.test(w)) continue;
      out.push({ text: `${name}: ${w}`, lineIds: [], warn: true });
    }
  }
  // Purity matters only where moles, equivalents or the active mass are used.
  const usesMoles = f.reactions.some((r) => getReactionModel(r.config).mechanism !== 'none') || f.constraints.some((c) => JSON.stringify(c).match(/"(moles|eq|activeMass)"/));
  const pur = co.filter((c) => c.purityAssumed).map((c) => c.lineId);
  if (usesMoles && pur.length)
    out.push({
      text: `${pur.length === 1 ? `${lineName(f, pur[0])} has` : `${pur.length} materials have`} unspecified purity. Calculations currently assume 100 %.`,
      lineIds: pur,
      unstated: 'purity',
    });
  const inferred = co.filter((c) => c.molarMassInferred).map((c) => c.lineId);
  if (inferred.length) out.push({ text: `Molar mass of ${inferred.map((id) => lineName(f, id)).join(', ')} is inferred from functionality × equivalent weight.`, lineIds: inferred, unstated: 'molar-mass' });
  const other = res.diagnostics.filter((d) => d.code === 'line-note' && !/^Purity of/.test(d.message) && !/inferred from functionality/.test(d.message));
  for (const d of other) out.push({ text: d.message, lineIds: d.lineIds ?? [], unstated: /^Processing fate/.test(d.message) ? undefined : 'other' });
  for (const r of f.reactions) {
    const m = getReactionModel(r.config);
    if (m.byproduct && f.lines.length) {
      out.push({
        text: `${r.name}: ${m.byproduct.name} released by the reaction is ${r.byproductFate === 'retained' ? 'assumed to stay in the material' : 'assumed to be removed'}${r.byproductExtent === undefined ? '' : ` (extent ${formatSig(r.byproductExtent, 3)})`}.`,
        lineIds: [],
      });
    }
  }
  return out;
}

/** Reaction models that could apply to the groups present (suggestions only; never auto-selected). */
export function suggestReactions(f: Formulation): { id: string; name: string }[] {
  const groups = new Set(f.lines.flatMap((l) => l.chemical.groups.map((g) => g.group)));
  if (f.lines.some((l) => l.chemical.ahew)) groups.add('amine_primary');
  if (!groups.size) return [];
  const out: { id: string; name: string }[] = [];
  for (const m of REACTION_MODELS) {
    if (m.mechanism === 'step' && !m.custom && m.sideA && m.sideB) {
      const a = m.sideA.sites.some((s) => groups.has(s.group));
      const b = m.sideB.sites.some((s) => groups.has(s.group));
      if (a && b) out.push({ id: m.id, name: m.name });
    } else if ((m.mechanism === 'chain' || m.mechanism === 'living') && m.polymerizable?.some((s) => groups.has(s.group)) && m.id === 'radical') {
      out.push({ id: m.id, name: m.name });
    }
  }
  return out;
}
