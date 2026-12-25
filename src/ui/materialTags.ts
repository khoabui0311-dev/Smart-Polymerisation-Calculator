/** Short role and functional-group labels shown beside a material's name. Declared data only: nothing is inferred. */
import type { Chemical, Formulation, FormulationLine, Role } from '../engine/types';
import { getReactionModel, groupRegistry, type CalculationResult } from '../engine';

export const SHORT_ROLE: Record<Role, string> = {
  reactive: 'Reactive',
  catalyst: 'Catalyst',
  initiator: 'Initiator',
  control_agent: 'Control agent',
  polymer: 'Polymer',
  filler: 'Filler',
  additive: 'Additive',
  solvent: 'Solvent',
};

/** Groups that take part in the reactions this material belongs to. */
function reactingGroups(f: Formulation, line: FormulationLine): Set<string> {
  const member = line.reactionIds ?? [f.reactions[0]?.id];
  return new Set(
    f.reactions
      .filter((r) => member.includes(r.id))
      .flatMap((r) => {
        const m = getReactionModel(r.config);
        return [...(m.sideA?.sites ?? []), ...(m.sideB?.sites ?? []), ...(m.polymerizable ?? [])].map((s) => s.group).concat(m.controlGroup ?? []);
      }),
  );
}

/** e.g. "SH ×2", the groups that react in this recipe, else the declared ones; at most two are named, "+1" says there are more and the title names all. */
export function groupTag(f: Formulation, line: FormulationLine, reg = groupRegistry()): { text: string; title: string } | undefined {
  const c: Chemical = line.chemical;
  const reacting = reactingGroups(f, line);
  const label = (g: Chemical['groups'][number]) => `${reg.get(g.group)?.symbol ?? g.group}${g.count === undefined ? '' : ` ×${+g.count.toPrecision(3)}`}`;
  const all = [...c.groups].sort((a, b) => Number(reacting.has(b.group)) - Number(reacting.has(a.group)));
  if (!all.length) return c.ahew ? { text: 'N–H', title: `Functional groups: N–H, AHEW ${c.ahew} g/eq` } : undefined;
  const some = all.filter((g) => reacting.has(g.group));
  const named = (some.length ? some : all).slice(0, 2);
  return {
    text: named.map(label).join(', ') + (all.length > named.length ? ` +${all.length - named.length}` : ''),
    title: `Functional groups per molecule: ${all.map((g) => `${label(g)}${g.count === undefined ? ' (count not stated)' : ''}${reacting.has(g.group) ? ' (reacts here)' : ''}`).join(', ')}`,
  };
}

/** A group label inside a sentence: "Epoxide" becomes "epoxide", while "N–H" and "AcAc" stay. */
export const inSentence = (label: string) => (/^[A-Z][a-z]+( |$)/.test(label) ? label[0].toLowerCase() + label.slice(1) : label);

type Coefficients = CalculationResult['solve']['coefficients'][number] | undefined;

/** What the material is in this recipe: the side it reacts on with the group, else its role. */
export function materialPart(f: Formulation, line: FormulationLine, co: Coefficients, reg = groupRegistry()): { text: string; title: string; tone: 'a' | 'b' | 'none' | 'warn' } {
  const tag = groupTag(f, line, reg);
  const about = [tag?.title, `Role in this recipe: ${SHORT_ROLE[line.role].toLowerCase()}. Change it in the row menu.`].filter(Boolean).join('. ');
  if (line.role !== 'reactive' && line.role !== 'control_agent') return { text: SHORT_ROLE[line.role], title: about, tone: 'none' };
  const on: { side: 'A' | 'B'; label: string }[] = [];
  for (const r of f.reactions) {
    const rx = co?.rx[r.id];
    const m = getReactionModel(r.config);
    if (!rx) continue;
    if ((rx.eqA ?? 0) > 0 || (rx.eqPoly ?? 0) > 0) on.push({ side: 'A', label: m.sideA?.label ?? 'reactive' });
    if ((rx.eqB ?? 0) > 0) on.push({ side: 'B', label: m.sideB?.label ?? 'control' });
  }
  if (!on.length) {
    const chosen = f.reactions.some((r) => r.config.modelId !== 'none');
    if (chosen && !line.chemical.groups.length && !line.chemical.ahew && line.role === 'reactive') return { text: 'No group stated', title: 'No functional groups are stated for this material. Add them in its properties.', tone: 'warn' };
    return { text: SHORT_ROLE[line.role], title: about, tone: 'none' };
  }
  const labels = [...new Set(on.map((x) => `${x.side}: ${inSentence(x.label)}`))];
  return { text: labels.length > 1 ? labels.map((x) => x.replace(': ', ' ')).join(', ') : labels[0], title: about, tone: on[0].side === 'A' ? 'a' : 'b' };
}

/** Which kind of target a calculated amount follows from, in a few words. */
export function calculatedFrom(f: Formulation, co: Coefficients): string {
  const reacts = (id: string) => (co?.rx[id]?.eqA ?? 0) > 0 || (co?.rx[id]?.eqB ?? 0) > 0;
  const ratio = f.constraints.some((c) => !c.ownerLineId && c.type === 'ratio' && c.num.type === 'side' && c.den.type === 'side' && c.num.reactionId === c.den.reactionId && reacts(c.num.reactionId));
  const batch = f.constraints.some((c) => !c.ownerLineId && c.type === 'value' && c.target.type === 'basis');
  return ratio && batch ? 'from batch and ratio' : ratio ? 'from the ratio' : batch ? 'from the batch' : 'calculated';
}
