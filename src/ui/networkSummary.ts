import type { CalculationResult } from '../engine';
import type { ReactionSystem } from '../engine/types';

type RA = NonNullable<CalculationResult['reactions']>[number];
type Item = RA['sections'][number]['items'][number];

/** Select exactly one conversion state. Never substitute full-cure values for an invalid,
 * missing or pre-gel stated-conversion result. No scientific prediction is computed here. */
export function networkSummary(ra: RA, r: ReactionSystem) {
  const stated = r.conversion !== undefined;
  const step = ra.model.mechanism === 'step';
  const self = ra.model.mechanism === 'self';
  const items = ra.sections.flatMap(s=>s.items);
  const scope = items.find(x=>x.key==='network' && x.kind==='unknown');
  const prefix = step ? (stated ? 'p_' : 'full_') : '';
  const section = step
    ? ra.sections.find(s=>s.items.some(x=>x.key===prefix+'pA'))
    : self && stated ? ra.sections.find(s=>s.title.startsWith('At stated conversion')) : undefined;
  const get = (key:string):Item|undefined=>section?.items.find(x=>x.key===prefix+key);
  const finite = (key:string) => {
    const x=get(key);
    return x?.kind==='theoretical' && typeof x.value==='number' && Number.isFinite(x.value) && x.value>=0 ? x : undefined;
  };
  const strand = finite('nu'), junction = finite('mu'), mc = finite('Mc'), sol = finite('wsol');
  const conversionText = scope ? 'Model prediction unavailable' : section?.title ?? (stated ? 'At stated conversion — unavailable' : step ? 'Theoretical limit: complete conversion of limiting groups' : 'Set a conversion to evaluate network properties');
  const reason = scope?.note ?? (!section ? (stated ? 'No valid prediction at the stated conversion. Check conversion and model limitations.' : 'Set a conversion to evaluate network properties.') : get('nu')?.note ?? 'No effective network property is available at this conversion (pre-gel, no reachable gel, or insufficient model inputs).');
  return {stated, conversionText, strand, junction, mc, sol, reason, available: !!section && !scope};
}
