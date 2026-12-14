import { it } from 'vitest';
import { REACTION_MODELS } from '../src/engine/reactions';
it('dump', () => {
  const s = (side: any) => side ? side.sites.map((x: any) => `${x.group}×${x.sites}${x.byproductPerSite ? `(bp${x.byproductPerSite})` : ''}`).join('+') + (side.useAhew ? '[AHEW]' : '') : '-';
  for (const m of REACTION_MODELS) console.log(`RX|${m.id}|${m.mechanism}|${m.status}|A=${s(m.sideA)}|B=${s(m.sideB)}|poly=${m.polymerizable?.map((x: any)=>x.group+'×'+x.sites).join('+') ?? ''}|bp=${m.byproduct ? m.byproduct.name + ' ' + m.byproduct.M : ''}|prod=${m.produces?.map(p=>p.group+'×'+p.perBond).join('+') ?? ''}|ctl=${m.controlGroup ?? ''}|stoichOnly=${m.stoichiometryOnly ? 'Y' : ''}|refs=${m.references.length}`);
});
