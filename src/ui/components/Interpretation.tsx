/**
 * Analysis "Interpretation" header: the chemistry a researcher reads first —
 * functional-group balance, limiting group, ideal gel conversion, composition and mass flow.
 * Pure presentation of engine results; no chemistry is computed here beyond ratios of displayed numbers.
 */
import type { Formulation, ReactionSystem } from '../../engine/types';
import { useState } from 'react';
import { useStore } from '../store';
import { NumberField } from './ui';
import { residualSummary, conversionForBasis } from '../../engine/residual';
import { networkSummary } from '../networkSummary';
import { formatSig, getReactionModel, groupRegistry, type CalculationResult, type Evaluation } from '../../engine';

const lineLabel = (f: Formulation, i: number) => f.lines[i].chemical.abbreviation || f.lines[i].chemical.name;

function Bar({ value, max, label, sub, tone = 'teal' }: { value: number; max: number; label: string; sub: string; tone?: 'teal' | 'sage' }) {
  const w = max > 0 ? Math.min(100, Math.max(0, (100 * value) / max)) : 0;
  return (
    <div className="grid grid-cols-[minmax(6rem,9rem)_1fr_auto] items-center gap-3 text-sm" title={`${label}: ${sub}`}>
      <span className="truncate text-slate-700">{label}</span>
      <span className="h-2.5 rounded-full bg-slate-100">
        <span className="block h-2.5 rounded-full" style={{ width: `${w}%`, background: tone === 'teal' ? 'var(--color-primary)' : 'var(--color-sage)' }} />
      </span>
      <span className="num whitespace-nowrap text-right text-slate-700">{sub}</span>
    </div>
  );
}

/** Ideal gel conversion of the limiting group, from the reaction sections (Flory–Stockmayer or the model's own criterion). */
function gelOf(ra: NonNullable<CalculationResult['reactions']>[number], limiting?: 'A' | 'B' | 'balanced') {
  const items = ra.sections.flatMap((s) => s.items);
  const key = limiting === 'B' ? 'pBc' : 'pAc';
  const it = items.find((x) => x.key === key && x.value !== undefined) ?? items.find((x) => x.key === 'gel' && x.value !== undefined);
  const none = items.find((x) => (x.key === 'fsGel' || x.key === 'gel') && x.value === undefined && x.text);
  return { value: it?.value, label: it?.label, text: none?.text ?? items.find(x => x.key === 'gel')?.note, model: it?.model ?? none?.model };
}

function ResidualHighlights({ summary, multi }: { summary: ReturnType<typeof residualSummary>; multi:boolean }) {
  const [unit,setUnit]=useState<'mmol'|'mol'>('mmol');
  const factor=unit==='mmol'?1000:1;
  const amount=(x:number)=>formatSig(x*factor,5);
  return <section className="mt-4 border-t border-slate-200 pt-3" aria-label="Residual functional groups" data-residual-highlights>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold text-slate-900">Residual functional groups <span className="text-xs font-normal text-slate-600">· Reactive-site balance</span></h3>
      <select className="field w-auto" aria-label="Residual amount unit" value={unit} onChange={e=>setUnit(e.target.value as 'mmol'|'mol')}><option value="mmol">mmol</option><option value="mol">mol</option></select>
    </div>
    {multi && <p className="mt-2 text-xs text-slate-700">Independent subsystem calculation using its initial feed; not the inventory remaining after previous stages. Do not sum shared groups across subsystems.</p>}
    {summary.state==='unavailable' ? <p className="mt-2 text-sm text-slate-700" data-residual-unavailable>{summary.reason}</p> : <>
      <p className="mt-2 text-xs text-slate-600" data-residual-state>{summary.state==='limit'?'Theoretical limit: complete conversion of limiting groups.':'At the selected conversion above.'}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {summary.populations.map(row=><div key={row.side} className="rounded border border-slate-200 p-3" data-residual-side={row.side}>
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <span className="text-sm font-medium text-slate-800">{row.label} sites</span>
            <strong className="num text-lg text-slate-900" data-residual-remaining>{amount(row.remainingMolSites)} {unit}</strong>
          </div>
          <div className="mt-1 h-2 rounded-full bg-slate-200" aria-hidden="true"><div className="h-2 rounded-full" style={{width:100*(1-row.conversion)+'%',background:row.side==='A'?'#23568f':'#397a65'}}/></div>
          <div className="mt-1 flex flex-wrap justify-between gap-x-2 text-xs text-slate-700">
            <span data-residual-conversion>{(100*row.conversion).toFixed(2)}% converted</span>
            <span>{(100*(1-row.conversion)).toFixed(2)}% remaining</span>
          </div>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 text-xs text-slate-700">
            <dt>Initial</dt><dd className="num">{amount(row.initialMolSites)} {unit}</dd>
            <dt>Consumed</dt><dd className="num">{amount(row.consumedMolSites)} {unit}</dd>
            {row.remainingMolPerGram!==undefined && <><dt>Remaining / initial reacting mass</dt><dd className="num">{formatSig(row.remainingMolPerGram*1000,4)} mmol/g</dd></>}
          </dl>
        </div>)}
      </div>
      {summary.products.length>0 && <div className="mt-2 text-sm text-slate-700"><span className="font-medium">Ideal linkages formed:</span>{summary.products.map(p=><div key={p.group} className="flex flex-wrap justify-between gap-x-2" data-residual-product={p.group}><span>{groupRegistry().get(p.group)?.name??p.group}</span><span className="num">{amount(p.mol)} {unit}</span></div>)}</div>}
      <p className="mt-2 text-xs text-slate-600">Amounts count reactive sites, not necessarily chemical group molecules. For epoxy–amine, remaining N–H sites do not identify the NH₂/NH/NR₃ distribution. Products assume the selected ideal reaction only.</p>
    </>}
  </section>;
}

function NetworkHighlights({ ra, r, ev, multi, onChange, onExplain }: { ra: NonNullable<CalculationResult['reactions']>[number]; r: ReactionSystem; ev:Evaluation; multi:boolean; onChange: (patch:Partial<ReactionSystem>)=>void; onExplain:(topic:string)=>void }) {
  const m=ra.model;
  const n=networkSummary(ra,r);
  const residual=residualSummary(ra,r,ev);
  const items=[
    {label:'Ideal elastically active strand density νₑ',item:n.strand,unit:'mmol/g'},
    {label:'Apparent molecular weight between crosslinks M꜀',item:n.mc,unit:'g/mol'},
    {label:'Ideal elastically effective junction density μₑ',item:n.junction,unit:'mmol/g'},
  ];
  return <section className="mt-4 border-t border-slate-200 pt-3" aria-label="Network properties at conversion" data-network-highlights>
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-slate-900">Network properties <span className="text-xs font-normal text-slate-600">· Ideal model</span></h3><button className="text-xs font-medium text-teal-800 hover:underline" onClick={()=>onExplain('macosko-miller')}>Explain network properties</button></div>
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-700">
      <span>Evaluate at conversion</span>
      <NumberField className="field w-24" value={r.conversion} onCommit={v=>onChange({conversion:v})} min={0} placeholder="none" ariaLabel="Stated conversion"/>
      {m.mechanism==='step' && <select className="field w-auto max-w-full" value={r.conversionOf??'limiting'} aria-label="Conversion of" onChange={e=>{const basis=e.target.value as 'A'|'B'|'limiting';const p=conversionForBasis(residual,basis);onChange({conversionOf:basis, ...(p!==undefined?{conversion:p}:{})})}}>
        <option value="limiting">of limiting groups</option><option value="A">of {m.sideA?.label??'A'} groups</option><option value="B">of {m.sideB?.label??'B'} groups</option>
      </select>}
      <span className="text-xs text-slate-600">(0–1)</span>
    </div>
    {m.mechanism==='step' && <p className="mt-1 text-xs text-slate-600">Switching basis preserves a valid evaluated reaction state.</p>}
    <p className="mt-2 text-sm font-medium text-slate-700" data-network-conversion>{n.conversionText}</p>
    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
      {items.map(({label,item,unit})=><div key={label} className="gel-key-card" data-network-metric={item?.key??label}>
        <span className="text-sm font-medium text-slate-700">{label}</span>
        <strong className="num text-2xl text-slate-900">{item?.value!==undefined ? formatSig(item.value,4)+' '+unit : '—'}</strong>
        <span className="text-xs text-slate-600">{item?.value!==undefined ? item.model??'Ideal model' : 'Not available'}</span>
      </div>)}
    </div>
    {(!n.strand || !n.mc || !n.junction) && <p className="mt-2 text-xs text-slate-600" data-network-unavailable>{n.reason}</p>}
    {n.sol?.value!==undefined && <p className="mt-2 text-sm text-slate-700">Ideal sol fraction: <strong className="num">{formatSig(n.sol.value*100,4)} wt%</strong>{m.byproduct?' (precursor-weighted estimate; no correction for sol-phase byproduct loss)':''}.</p>}
    <p className="mt-2 text-xs text-slate-600">νₑ counts active strands; μₑ counts effective junctions. Mass basis: reacting components after theoretical byproduct loss, including sol fraction; excludes added gel medium and fillers. M꜀ = 1000/νₑ (νₑ in mmol/g) is an apparent mass per active strand on that basis, not an experimentally measured gel-strand molecular weight or crosslink density.</p>
    {m.mechanism==='step' && <><ResidualHighlights summary={residual} multi={multi}/><button className="mt-1 text-xs font-medium text-teal-800 hover:underline" onClick={()=>onExplain('residual')}>Explain residual groups</button></>}
  </section>;
}

export function Interpretation({ f, res, onReactionChange }: { f: Formulation; res: CalculationResult; onReactionChange: (id:string, patch:Partial<ReactionSystem>)=>void }) {
  const {navigate}=useStore();
  const ev = res.evaluation!;
  const blocks = (res.reactions ?? []).filter((ra) => ra.model.mechanism !== 'none');
  const t = ev.totals;
  const lines = ev.lines.map((a, i) => ({ i, wt: a.wtPercentTotal, mass: a.mass })).sort((a, b) => b.wt - a.wt);
  const solvent = t.solvent;
  const byproductRemoved = t.solids + t.retainedLiquid - t.retained;
  return (
    <div className="space-y-6" data-interpretation>
      {blocks.map((ra) => {
        const r = f.reactions.find((x) => x.id === ra.reactionId);
        const m = getReactionModel(r!.config);
        const st = ev.reactions[ra.reactionId];
        const step = m.mechanism === 'step' && st?.eqA !== undefined && st?.eqB !== undefined;
        const explain=(topic:string)=>navigate({page:'methods',topic,formulationId:f.id,reactionId:ra.reactionId});
        const gel = gelOf(ra, st?.limiting);
        const scopeReason=ra.sections.flatMap(sec=>sec.items).find(x=>x.key==='network' && x.kind==='unknown')?.note;
        if (scopeReason && ra.sections.some(s=>s.title==='Staged model applicability')) return (
          <section key={ra.reactionId} className="analysis-reaction-summary p-4" data-interpret-reaction>
            <h3 className="text-sm font-semibold">{r!.name} — staged analysis unavailable</h3>
            <p className="mt-2 text-sm text-slate-700" role="status">{scopeReason}</p>
            <p className="mt-2 text-xs text-slate-600">Recipe quantities still refer to the initial weighed feed, not the available sites at this stage.</p>
          </section>
        );
        const labA = m.sideA?.label ?? 'A';
        const labB = m.sideB?.label ?? 'B';
        const excessPct = step && st.eqA! > 0 && st.eqB! > 0 ? (100 * Math.max(st.eqA!, st.eqB!)) / Math.min(st.eqA!, st.eqB!) - 100 : undefined;
        return (
          <div key={ra.reactionId} className="analysis-reaction-summary grid gap-4" data-interpret-reaction>
            <div className="analysis-group-balance">
              <h3 className="mb-2 text-sm font-semibold text-slate-900">
                {blocks.length > 1 ? `${r!.name} — ` : ''}Functional-group balance
              </h3>
              {step ? (
                <>
                  <details className="mb-1 text-sm"><summary className="cursor-pointer text-slate-600">View reactive equivalents (meq)</summary><div className="mt-2 space-y-1.5" role="list" aria-label="Reactive equivalents">
                    <div role="listitem">
                      <Bar value={st.eqA!} max={Math.max(st.eqA!, st.eqB!)} label={`${labA} groups`} sub={`${formatSig(st.eqA! * 1000, 4)} meq`} />
                    </div>
                    <div role="listitem">
                      <Bar value={st.eqB!} max={Math.max(st.eqA!, st.eqB!)} label={`${labB} groups`} sub={`${formatSig(st.eqB! * 1000, 4)} meq`} tone="sage" />
                    </div>
                  </div></details>
                  <p className="mt-1 text-sm text-slate-700" data-balance-text>
                    {st.ratioName ?? 'Ratio'} = <strong className="num">{st.ratio !== undefined ? formatSig(st.ratio, 4) : '—'}</strong>
                    {' · '}
                    {st.limiting === 'balanced' || (excessPct !== undefined && excessPct < 0.05) ? (
                      'groups are balanced'
                    ) : (
                      <>
                        <strong>{st.limiting === 'A' ? labA : labB}</strong> limiting, {st.limiting === 'A' ? labB : labA} in {formatSig(excessPct ?? 0, 3)} % excess
                      </>
                    )}
                    <span className="text-slate-500"> (exact arithmetic from the recipe)</span>
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-600">{m.mechanism === 'step' ? 'Both reactive groups are needed for a balance.' : `${m.name}: chain/addition mechanism — see the predictions below.`}</p>
              )}
            </div>
            <div className="analysis-primary-parameters">
              {blocks.length > 1 && <p className="mb-1 text-xs font-medium text-slate-600">{r!.name} · {m.name}</p>}
              <h3 className="mb-2 text-base font-semibold text-slate-900">{['living','chain','catalog'].includes(m.mechanism) ? 'Polymerization parameters' : 'Critical gel conversion'} <span className="ml-1 text-xs font-normal text-slate-600">{['living','chain','catalog'].includes(m.mechanism) ? 'Recipe & model' : 'Ideal theory'}</span></h3>
              {(() => {
                const items = ra.sections.flatMap(section => section.items);
                const car = items.find(x => x.key === 'carGel');
                const isFS = m.mechanism === 'step';
                if (m.mechanism === 'living' || m.mechanism === 'chain' || m.mechanism === 'catalog') {
                  const keys = m.mechanism === 'living' ? ['MtoC','MnFull','DP','Mn'] : ['ccEq','xlMol','xlCC','initRatio'];
                  return <div className="space-y-2"><div className="gel-key-grid">{items.filter(x => keys.includes(x.key) && x.value !== undefined && Number.isFinite(x.value)).map(x => <div key={x.key} className="gel-key-card"><span className="text-sm text-slate-700">{x.label}</span><strong className="num text-xl">{formatSig(x.value!,4)} {x.unit}</strong><span className="text-xs text-slate-600">{x.kind === 'theoretical' ? 'Ideal model' : 'Recipe arithmetic'}</span></div>)}</div><p className="text-xs text-slate-600" data-gel-text>{gel.text ?? 'No critical gel conversion is predicted by this model.'}</p></div>;
                }
                const limit = st?.limiting === 'B' ? labB : labA;
                const models = [
                  { name: isFS ? 'Flory–Stockmayer' : gel.model ?? 'Model prediction', value: gel.value, reason: gel.text },
                  ...(isFS ? [{ name: 'Carothers / Pinner', value: car?.value, reason: car?.text }] : []),
                ];
                return <>
                  {isFS && <p className="mb-2 text-xs text-slate-600">Basis: conversion of {st?.limiting === 'balanced' ? 'either balanced group population' : st?.limiting ? 'limiting ' + limit + ' sites' : 'limiting sites when defined'}.</p>}
                  <div className="gel-key-grid" data-gel-models>
                    {models.map(model => {
                      const valid = model.value !== undefined && Number.isFinite(model.value) && model.value >= 0 && model.value <= 1;
                      return <div key={model.name} className={`gel-key-card ${model.name.startsWith('Carothers') ? 'gel-carothers' : 'gel-flory'}`}>
                        <span className="text-sm font-medium text-slate-700">{model.name}</span>
                        <strong className="num text-2xl text-slate-900">{valid ? (100 * model.value!).toFixed(2) + '%' : '—'}</strong>
                        {valid ? <><div className="h-2 rounded-full bg-slate-200" aria-hidden="true"><div className="h-2 rounded-full" style={{width: (100 * model.value!) + '%', background: model.name.startsWith('Carothers') ? '#96521b' : '#23568f'}}/></div><span className="text-xs text-slate-600">{model.name.startsWith('Carothers') ? 'Number-average mean-field criterion' : model.name === 'Flory–Stockmayer' ? 'Statistical branching model' : 'Ideal model prediction'}</span></> : <p className="text-xs text-slate-600">{model.reason ?? scopeReason ?? 'Not available for this formulation.'}</p>}
                        {isFS && <button className="self-start text-xs font-medium text-teal-800 hover:underline" onClick={()=>explain(model.name.startsWith('Carothers')?'carothers-pinner':'flory-stockmayer')}>Explain {model.name}</button>}
                      </div>;
                    })}
                  </div>
                  <p className="mt-2 text-xs text-slate-600" data-gel-text>{gel.value !== undefined && gel.value <= 1 ? <>Gelation predicted at {formatSig(gel.value, 3)} conversion ({gel.model}). </> : null}Experimental gel points may differ in either direction from this ideal reference. Gelation is not vitrification or full cure.</p>
                  {isFS && <details className="mt-2 text-xs text-slate-600"><summary className="cursor-pointer">Side-specific conversions &amp; model assumptions</summary><div className="mt-2 space-y-1">
                    {items.filter(x => ['pAc','pBc','carGel','fsGel'].includes(x.key)).map(x => <p key={x.key}>{x.label}: {x.value !== undefined ? (x.value * 100).toFixed(2) + '%' : x.text ?? 'Unavailable'}</p>)}
                    <p>Flory–Stockmayer: ideal branching, equal reactivity and no cyclization. Carothers/Pinner: number-average mean-field criterion.</p>
                  </div></details>}
                </>;
              })()}
              {r && ['step','self'].includes(m.mechanism) && <NetworkHighlights ra={ra} r={r} ev={ev} multi={blocks.length>1} onExplain={explain} onChange={patch=>onReactionChange(r.id,patch)}/>}
            </div>
          </div>
        );
      })}

      <details className="analysis-detail" open={blocks.length !== 1}>
      <summary className="cursor-pointer font-semibold text-slate-900">Recipe composition &amp; mass flow</summary>
      <div className="mt-3 grid gap-5 lg:grid-cols-2">
        <div data-composition-bars>
          <h3 className="mb-0.5 text-sm font-semibold text-slate-900">Composition</h3>
          <p className="mb-2 text-xs text-slate-500">Basis: wt% of total mass as weighed (including solvent). Each bar uses a 0–100% scale.</p>
          <div className="space-y-1.5" role="list" aria-label="Composition, wt% of total">
            {lines.map((x) => (
              <div role="listitem" key={x.i}>
                <Bar value={x.wt} max={100} label={lineLabel(f, x.i)} sub={`${x.wt.toFixed(2)} wt%`} />
              </div>
            ))}
          </div>
        </div>
        <div data-mass-flow>
          <h3 className="mb-0.5 text-sm font-semibold text-slate-900">Theoretical mass balance</h3>
          <p className="mb-2 text-xs text-slate-500">From what you weigh to what is expected to remain (arithmetic; byproduct removal follows the reaction settings).</p>
          <ol className="space-y-1 text-sm">
            <li className="flex justify-between gap-3">
              <span>Weighed in total (precursors)</span>
              <span className="num font-medium">{t.total.toFixed(4)} g</span>
            </li>
            {t.reactive > 0 && Math.abs(t.reactive - t.total) > 1e-9 && (
              <li className="flex justify-between gap-3 pl-4 text-slate-600">
                <span>of which reactive components</span>
                <span className="num">{t.reactive.toFixed(4)} g</span>
              </li>
            )}
            {solvent > 1e-9 && (
              <li className="flex justify-between gap-3 text-slate-600">
                <span>− solvent / volatiles (evaporate)</span>
                <span className="num">{solvent.toFixed(4)} g</span>
              </li>
            )}
            {t.removedNonvolatile > 1e-9 && <li className="flex justify-between gap-3 text-slate-600"><span>− nonvolatile material removed</span><span className="num">{t.removedNonvolatile.toFixed(4)} g</span></li>}
            {t.retainedLiquid > 1e-9 && <li className="flex justify-between gap-3 pl-4 text-slate-600"><span>of which designated retained liquid</span><span className="num">{t.retainedLiquid.toFixed(4)} g</span></li>}
            {byproductRemoved > 1e-9 && (
              <li className="flex justify-between gap-3 text-slate-600">
                <span>− reaction byproduct removed</span>
                <span className="num">{byproductRemoved.toFixed(4)} g</span>
              </li>
            )}
            <li className="flex justify-between gap-3 border-t border-slate-200 pt-1">
              <span className="font-medium">{t.retainedLiquid > 0 ? 'Theoretical final material mass' : 'Theoretical retained dry mass'}</span>
              <span className="num font-semibold">{Number.isFinite(t.retained) ? t.retained.toFixed(4)+' g' : 'Unknown — set reaction extent'}</span>
            </li>
          </ol>
          <p className="mt-2 text-xs text-slate-500">These are predictions from the recipe; measured yields or masses belong in the Weigh records.</p>
        </div>
      </div></details>
    </div>
  );
}
