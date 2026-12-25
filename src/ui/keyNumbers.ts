/** The few numbers shown first on the Recipe and Analysis pages. They are read from the engine's results, never computed anew. */
import type { Formulation } from '../engine/types';
import { formatSig, getReactionModel, groupInventory, groupRegistry, type CalculationResult } from '../engine';
import type { GroupDef } from '../engine/groups';
import { inSentence } from './materialTags';
import { networkSummary } from './networkSummary';

export interface KeyNumber {
  key: string;
  label: string;
  value: string;
  /** Model or basis, in a few words. */
  sub?: string;
}

type RA = NonNullable<CalculationResult['reactions']>[number];
const pct = (v: number) => `${(100 * v).toFixed(2)} %`;

/** Why a reaction has no network prediction in this recipe (a later stage that starts from partly used groups). */
export function stagedReason(ra: RA): string | undefined {
  if (!ra.sections.some((s) => s.title === 'Staged model applicability')) return undefined;
  return ra.sections.flatMap((s) => s.items).find((x) => x.key === 'network' && x.kind === 'unknown')?.note;
}

/** The side that runs out first, and how far the other one is in excess (percent of the limiting side). */
export function groupBalance(f: Formulation, res: CalculationResult, reactionId: string) {
  const r = f.reactions.find((x) => x.id === reactionId);
  const t = res.evaluation?.reactions[reactionId];
  if (!r || !t) return undefined;
  const m = getReactionModel(r.config);
  if (m.mechanism !== 'step' || t.eqA === undefined || t.eqB === undefined || !m.sideA || !m.sideB) return undefined;
  const labels = { A: m.sideA.label, B: m.sideB.label };
  const both = t.eqA > 0 && t.eqB > 0;
  const excess = both ? 100 * (Math.max(t.eqA, t.eqB) / Math.min(t.eqA, t.eqB) - 1) : undefined;
  const balanced = both && (t.limiting === 'balanced' || excess! < 0.05);
  const limiting = t.limiting === 'B' ? 'B' : 'A';
  return { eqA: t.eqA, eqB: t.eqB, ratio: t.ratio, ratioName: t.ratioName, labels, both, balanced, excess, limiting: labels[limiting], other: labels[limiting === 'A' ? 'B' : 'A'] } as const;
}

export function reactionNumbers(f: Formulation, res: CalculationResult, ra: RA): KeyNumber[] {
  const r = f.reactions.find((x) => x.id === ra.reactionId);
  if (!r) return [];
  const items = ra.sections.flatMap((s) => s.items);
  const get = (key: string) => items.find((x) => x.key === key);
  const show = (key: string, label: string, sub?: string, sig = 4): KeyNumber[] => {
    const it = get(key);
    return it?.value !== undefined && Number.isFinite(it.value) ? [{ key, label, value: `${formatSig(it.value, sig)}${it.unit ? ` ${it.unit}` : ''}`, sub }] : [];
  };
  if (ra.model.mechanism !== 'step' && ra.model.mechanism !== 'self') {
    return items
      .filter((x) => ['MtoC', 'MnFull', 'DP', 'Mn', 'ccEq', 'xlMol', 'xlCC', 'initRatio'].includes(x.key) && x.value !== undefined && Number.isFinite(x.value))
      .map((x) => ({ key: x.key, label: x.label, value: `${formatSig(x.value!, 4)}${x.unit ? ` ${x.unit}` : ''}`, sub: x.kind === 'theoretical' ? 'ideal model' : undefined }));
  }
  const b = groupBalance(f, res, ra.reactionId);
  const out: KeyNumber[] = [];
  if (b) {
    if (b.ratio !== undefined) out.push({ key: 'ratio', label: b.ratioName ?? 'Ratio', value: formatSig(b.ratio, 4) });
    out.push({ key: 'limiting', label: 'Limiting group', value: !b.both ? 'One side is missing' : b.balanced ? 'None, balanced' : b.limiting });
    out.push(...show('excess', b.balanced ? 'Excess' : `Excess ${inSentence(b.other)}`, 'per g reactive'));
  }
  out.push(...show('fnAll', 'Average functionality'));
  if (stagedReason(ra)) return out;
  const gel = (key: string, label: string, sub: string) => {
    const it = get(key);
    if (!it) return;
    const real = it.value !== undefined && it.value >= 0 && it.value <= 1;
    out.push({ key, label, value: real ? pct(it.value!) : 'No gel', sub });
  };
  const limB = res.evaluation?.reactions[ra.reactionId]?.limiting === 'B';
  const fs = get(limB ? 'pBc' : 'pAc') ? (limB ? 'pBc' : 'pAc') : get('gel')?.value !== undefined ? 'gel' : get('fsGel') ? 'fsGel' : undefined;
  if (fs) gel(fs, 'Gel point', get(fs)?.model ?? 'Flory–Stockmayer');
  gel('carGel', 'Gel point', 'Carothers');
  const n = networkSummary(ra, r);
  if (n.available || n.stated) {
    const at = n.stated ? `at conversion ${r.conversion}` : 'at full conversion';
    const net = (it: { value?: number; unit?: string } | undefined, unit: string) => (it?.value === undefined ? 'No network' : `${formatSig(it.value, 4)} ${unit}`);
    out.push({ key: 'mc', label: `Mc ${at}`, value: net(n.mc, 'g/mol'), sub: 'ideal' });
    out.push({ key: 'nu', label: `νₑ ${at}`, value: net(n.strand, 'mmol/g'), sub: 'ideal' });
    if (n.sol?.value !== undefined) out.push({ key: 'sol', label: `Sol fraction ${at}`, value: `${formatSig(100 * n.sol.value, 4)} wt%`, sub: 'ideal' });
  }
  return out;
}

/** What the batch contains, for recipes without a chosen reaction and for a line of its own next to the reactions. */
export function batchNumbers(f: Formulation, res: CalculationResult, reg: Map<string, GroupDef> = groupRegistry()): KeyNumber[] {
  const ev = res.evaluation;
  if (!ev) return [];
  const t = ev.totals;
  const out: KeyNumber[] = [];
  if (t.solvent > 1e-12) out.push({ key: 'solids', label: t.retainedLiquid > 0 ? 'Matrix precursor fraction' : 'Dry solids', value: `${((100 * t.solids) / t.total).toFixed(2)} wt%` });
  if (t.retainedLiquid > 0 && Number.isFinite(t.retained) && t.retained > 0) out.push({ key: 'liquid', label: 'Designated liquid in final material', value: `${((100 * t.retainedLiquid) / t.retained).toFixed(2)} wt%` });
  if (f.reactions.every((r) => r.config.modelId === 'none')) {
    for (const g of [...new Set(f.lines.flatMap((l) => l.chemical.groups.map((x) => x.group)))].slice(0, 6)) {
      const v = groupInventory(f, ev, g);
      if (v !== undefined && v > 0) out.push({ key: `group-${g}`, label: `${reg.get(g)?.name ?? g} groups`, value: `${formatSig(v * 1000, 4)} mmol`, sub: 'present, no reaction chosen' });
    }
  }
  return out;
}
