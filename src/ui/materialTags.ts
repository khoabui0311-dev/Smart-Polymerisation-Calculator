/** Short role and functional-group labels shown beside a material's name. Declared data only: nothing is inferred. */
import type { Chemical, Formulation, FormulationLine, Role } from '../engine/types';
import { getReactionModel, groupRegistry } from '../engine';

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
