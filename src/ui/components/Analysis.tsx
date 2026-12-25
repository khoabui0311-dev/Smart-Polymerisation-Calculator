/**
 * Analysis: every calculation of the recipe. The numbers read first are in a strip at the top; below, each result stands
 * beside the arithmetic or the model it comes from. Presentation of engine results only.
 */
import { useState, type ReactNode } from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import type { Formulation, ReactionSystem } from '../../engine/types';
import { describeConstraint, formatSig, getReactionModel, groupRegistry, isPredictive, type CalculationResult, type ResultItem } from '../../engine';
import { conversionForBasis, residualSummary } from '../../engine/residual';
import { useStore } from '../store';
import { lineName } from '../friendly';
import { groupBalance, reactionNumbers, stagedReason, type KeyNumber } from '../keyNumbers';
import { networkSummary } from '../networkSummary';
import { batchWorkings, reactionWorkings, type Workings } from '../workings';
import { Details, GelTab, LedgerTab, ModelTab } from './BottomTabs';
import { FormulationSettings } from './WorkspaceParts';
import { NumberField } from './ui';

type RA = NonNullable<CalculationResult['reactions']>[number];
type Assumed = { text: string; lineIds: string[]; warn?: boolean };

/** Quantities that only a measurement gives, as opposed to those that wait for an input. */
const MEASURED = /(^|_)(vitrification|real|D|mn|xld|seq)$/;
const typeOf = (it: ResultItem) =>
  it.kind === 'exact' ? { text: 'Exact', tone: 'ok' } : it.kind === 'theoretical' ? { text: 'Ideal model', tone: 'info' } : it.kind === 'empirical' ? { text: 'Your parameters', tone: 'warn' } : MEASURED.test(it.key) ? { text: 'Needs experiment', tone: 'none' } : { text: 'Not available', tone: 'none' };

const shown = (it: ResultItem, sig: number) => {
  if (it.text) return it.text;
  if (it.value === undefined || !Number.isFinite(it.value)) return it.kind === 'unknown' ? 'Unknown' : it.value === Infinity ? '∞' : '—';
  return `${formatSig(it.value, sig)}${it.unit ? ` ${it.unit}` : ''}`;
};

function Card({ title, aside, children, className = '', ...rest }: { title: string; aside?: ReactNode; children: ReactNode; className?: string } & Record<`data-${string}`, unknown>) {
  return (
    <section className={`calc-card ${className}`} aria-label={title} {...rest}>
      <div className="calc-head">
        <h3>{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** "f_n", "μ_e" and "p_N–H,c" with a real subscript. */
function Sym({ children }: { children: string }) {
  return <>{children.split(/_([\p{L}₂–=]+(?:,c)?)/u).map((x, i) => (i % 2 ? <sub key={i}>{x}</sub> : x))}</>;
}

/** Result, value, how it was calculated, and what kind of statement it is. */
function Rows({ items, workings, sig }: { items: ResultItem[]; workings: Workings; sig: number }) {
  if (!items.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="calc-table">
        <thead>
          <tr>
            <th scope="col">Result</th>
            <th scope="col">Value</th>
            <th scope="col">Calculation</th>
            <th scope="col">Type</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => {
            const type = typeOf(it);
            const how = workings.get(it.key)?.text;
            const note = it.note && it.note !== how ? it.note : undefined;
            return (
              <tr key={it.key} data-result={it.key}>
                <th scope="row"><Sym>{it.label.replace(/^p_(.+)$/, 'Conversion of $1')}</Sym></th>
                <td className={it.text || it.kind === 'unknown' ? '' : 'num font-semibold'} data-result-value>{shown(it, sig)}</td>
                <td>
                  {how && <span className="num"><Sym>{how}</Sym></span>}
                  {it.model && (!how || it.kind !== 'exact') && <span className={how ? 'calc-note' : ''}>{it.model}</span>}
                  {note && <span className="calc-note"><Sym>{note}</Sym></span>}
                </td>
                <td><span className={`tag tag-${type.tone}`}>{type.text}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Strip({ items, label }: { items: KeyNumber[]; label: string }) {
  return (
    <dl className="calc-strip" aria-label={label} data-key-strip>
      {items.map((k) => (
        <div key={k.key} data-key-result={k.key}>
          <dt>{k.label}</dt>
          <dd className="num">{k.value}</dd>
          {k.sub && <dd className="calc-strip-sub">{k.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** The six or so numbers of one reaction that decide whether the recipe is right. */
function stripNumbers(f: Formulation, res: CalculationResult, ra: RA): KeyNumber[] {
  const all = reactionNumbers(f, res, ra);
  const b = groupBalance(f, res, ra.reactionId);
  if (!b) return all.slice(0, 6);
  const get = (key: string) => all.filter((k) => k.key === key);
  const out: KeyNumber[] = get('ratio').map((k) => ({ ...k, sub: !b.both ? 'One side is missing' : b.balanced ? 'Balanced' : `${b.limiting} is limiting` }));
  if (b.both && !b.balanced) out.push({ key: 'excessPct', label: `${b.other} excess`, value: `${formatSig(b.excess!, 3)} %`, sub: `${formatSig(1000 * Math.abs(b.eqA - b.eqB), 4)} meq` });
  const limits = b.balanced || !b.both ? '' : `, of ${b.limiting}`;
  out.push(...all.filter((k) => ['pAc', 'pBc', 'fsGel'].includes(k.key)).map((k) => ({ ...k, sub: `${k.sub}${limits}` })));
  out.push(...get('mc'), ...get('sol'));
  return out;
}

function Residual({ f, res, ra, r }: { f: Formulation; res: CalculationResult; ra: RA; r: ReactionSystem }) {
  const { db } = useStore();
  const [unit, setUnit] = useState<'mmol' | 'mol'>('mmol');
  const s = residualSummary(ra, r, res.evaluation!);
  const reg = groupRegistry(db.customGroups);
  const amount = (x: number) => formatSig(x * (unit === 'mmol' ? 1000 : 1), 5);
  return (
    <Card
      title="Groups left after reaction"
      data-residual-highlights
      aside={
        <span className="flex flex-wrap items-center gap-3">
          <Explain topic="residual" label="Explain residual groups" f={f} reactionId={r.id} />
          <select className="field w-auto" aria-label="Residual amount unit" value={unit} onChange={(e) => setUnit(e.target.value as 'mmol' | 'mol')}>
            <option value="mmol">mmol</option>
            <option value="mol">mol</option>
          </select>
        </span>
      }
    >
      {s.state === 'unavailable' ? (
        <p className="calc-text" data-residual-unavailable>{s.reason}</p>
      ) : (
        <>
          <p className="calc-text" data-residual-state>{s.state === 'limit' ? 'If the limiting groups react completely, ideal.' : `At conversion ${r.conversion}, ideal.`}</p>
          <div className="overflow-x-auto">
            <table className="calc-table calc-numbers">
              <thead>
                <tr>
                  <th scope="col">Group</th>
                  <th scope="col">Start ({unit})</th>
                  <th scope="col">Used ({unit})</th>
                  <th scope="col">Left ({unit})</th>
                  <th scope="col">Left (mmol/g)</th>
                  <th scope="col">Converted</th>
                </tr>
              </thead>
              <tbody>
                {s.populations.map((p) => (
                  <tr key={p.side} data-residual-side={p.side}>
                    <th scope="row">{p.label}</th>
                    <td className="num">{amount(p.initialMolSites)}</td>
                    <td className="num">{amount(p.consumedMolSites)}</td>
                    <td className="num font-semibold" data-residual-remaining>{amount(p.remainingMolSites)}</td>
                    <td className="num">{p.remainingMolPerGram === undefined ? '—' : formatSig(p.remainingMolPerGram * 1000, 4)}</td>
                    <td className="num" data-residual-conversion>{(100 * p.conversion).toFixed(2)} %</td>
                  </tr>
                ))}
                {s.products.map((p) => (
                  <tr key={p.group} data-residual-product={p.group}>
                    <th scope="row">{reg.get(p.group)?.name ?? p.group}, formed</th>
                    <td className="num">0</td>
                    <td className="num">—</td>
                    <td className="num font-semibold">{amount(p.mol)}</td>
                    <td className="num">—</td>
                    <td className="num">—</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="calc-text text-[13px]">Reactive sites are counted. For an epoxy–amine recipe, the N–H sites left do not say how many are NH₂, NH or tertiary amine.</p>
        </>
      )}
    </Card>
  );
}

function Explain({ topic, label, f, reactionId }: { topic: string; label: string; f: Formulation; reactionId: string }) {
  const { navigate } = useStore();
  return (
    <button className="text-[13px] font-medium text-teal-800 hover:underline" onClick={() => navigate({ page: 'methods', topic, formulationId: f.id, reactionId })}>
      {label}
    </button>
  );
}

/** Conversion at which the ideal results are evaluated. A change of basis keeps the same physical state. */
function ConversionInput({ f, res, ra, r, onChange }: { f: Formulation; res: CalculationResult; ra: RA; r: ReactionSystem; onChange: (p: Partial<ReactionSystem>) => void }) {
  const m = getReactionModel(r.config);
  void f;
  return (
    <span className="flex flex-wrap items-center gap-2 text-[13px] text-slate-600">
      <label className="flex items-center gap-2">
        Conversion (0 to 1)
        <NumberField className="field w-24" value={r.conversion} onCommit={(v) => onChange({ conversion: v })} min={0} placeholder="complete" ariaLabel="Stated conversion" />
      </label>
      {m.mechanism === 'step' && (
        <select
          className="field w-auto max-w-full"
          value={r.conversionOf ?? 'limiting'}
          aria-label="Conversion of"
          onChange={(e) => {
            const basis = e.target.value as 'A' | 'B' | 'limiting';
            const p = conversionForBasis(residualSummary(ra, r, res.evaluation!), basis);
            onChange({ conversionOf: basis, ...(p !== undefined ? { conversion: p } : {}) });
          }}
        >
          <option value="limiting">of the limiting groups</option>
          <option value="A">of {m.sideA?.label ?? 'A'}</option>
          <option value="B">of {m.sideB?.label ?? 'B'}</option>
        </select>
      )}
    </span>
  );
}

/** Titles of the engine's sections that have a place of their own on this page. */
const TITLES: Record<string, string> = {
  'Functional group balance': 'Stoichiometry',
  'Functionality (reaction-specific)': 'Functionality',
  'Gelation (ideal theories)': 'Gel point',
};

function Reaction({ f, res, ra, sig, several, onChange, onSettings }: { f: Formulation; res: CalculationResult; ra: RA; sig: number; several: boolean; onChange: (p: Partial<ReactionSystem>) => void; onSettings: (p: Partial<Formulation['analysis']>) => void }) {
  const r = f.reactions.find((x) => x.id === ra.reactionId)!;
  const m = ra.model;
  const w = reactionWorkings(f, res, r.id);
  const staged = stagedReason(ra);
  const n = networkSummary(ra, r);
  const isNet = (s: RA['sections'][number]) => s.items.some((x) => /^(p_|full_)pA$/.test(x.key));
  const nets = m.mechanism === 'step' ? ra.sections.filter(isNet) : ra.sections.filter((s) => s.title.startsWith('At stated conversion'));
  const now = nets[0];
  const limit = nets[1];
  const plain = ra.sections.filter((s) => !nets.includes(s) && s.items.length > 0);
  const gel = plain.find((s) => s.title === 'Gelation (ideal theories)');
  const conversionHere = isPredictive(m) && !staged;
  const conversion = conversionHere ? <ConversionInput f={f} res={res} ra={ra} r={r} onChange={onChange} /> : undefined;
  const network = m.mechanism === 'step' || m.mechanism === 'self';
  const b = groupBalance(f, res, r.id);
  return (
    <div className="space-y-4" data-interpret-reaction>
      {several && (
        <h2 className="pt-2 text-lg font-semibold tracking-tight text-slate-900">
          {r.name} <span className="text-sm font-normal text-slate-600">{m.name}</span>
        </h2>
      )}
      {staged && (
        <div className="analysis-warning text-sm" role="status">
          <b>Staged analysis unavailable.</b> {staged} Recipe quantities still refer to the weighed feed, not to the groups left at this stage.
        </div>
      )}
      <div className="calc-columns">
        <div>
          {plain.map((s) => (
            <Card
              key={s.title}
              title={TITLES[s.title] ?? s.title}
              {...(s === gel ? { 'data-gel-models': '' } : {})}
              aside={
                s === gel ? (
                  <span className="flex flex-wrap gap-x-4">
                    <Explain topic="flory-stockmayer" label="Explain Flory–Stockmayer" f={f} reactionId={r.id} />
                    <Explain topic="carothers-pinner" label="Explain Carothers / Pinner" f={f} reactionId={r.id} />
                  </span>
                ) : !network && s === plain[0] ? conversion : undefined
              }
            >
              {s.title === 'Functional group balance' && b?.both && (
                <p className="calc-text" data-balance-text>
                  {b.ratioName ?? 'Ratio'} = <b className="num">{b.ratio === undefined ? '—' : formatSig(b.ratio, 4)}</b>. {b.balanced ? 'The groups are balanced.' : <><b>{b.limiting}</b> limiting, {b.other} in {formatSig(b.excess!, 3)} % excess.</>}
                </p>
              )}
              <Rows items={s.items} workings={w} sig={sig} />
              {s === gel && (
                <>
                  <p className="calc-text text-[13px]" data-gel-text>
                    Conversions refer to the group named in each line. Experimental gel points may differ in either direction from these ideal values. Gelation is not vitrification or full cure.
                  </p>
                  {ra.gelCurve?.some((p) => p.pc !== null) && (
                    <div className="px-4 pb-3" data-gel-curve>
                      <GelTab res={{ ...res, reactions: [ra] }} />
                    </div>
                  )}
                </>
              )}
            </Card>
          ))}
        </div>
        <div>
          {network && !staged && (now || conversionHere) && (
            <Card title={m.mechanism === 'step' ? 'Network' : 'Network at a stated conversion'} data-network-highlights aside={<Explain topic="macosko-miller" label="Explain network properties" f={f} reactionId={r.id} />}>
              <div className="calc-text space-y-2">
                {conversion}
                <p className="font-medium text-slate-800" data-network-conversion>{n.conversionText}</p>
              </div>
              {now && <Rows items={now.items} workings={w} sig={sig} />}
              {(!n.strand || !n.mc || !n.junction) && <p className="calc-text text-[13px]" data-network-unavailable>{n.reason}</p>}
              <p className="calc-text text-[13px]">
                Per g of reacting material after any by-product has left, sol included; added gel medium and fillers are not counted. Mc is an apparent mass per active strand, not a measured one{m.byproduct && n.sol ? '; the sol fraction is not corrected for by-product lost from the sol' : ''}.
              </p>
              {limit && (
                <details className="calc-more">
                  <summary>At complete conversion of the limiting group</summary>
                  <Rows items={limit.items} workings={w} sig={sig} />
                </details>
              )}
              <div className="calc-inputs">
                <span>With a network density and a temperature, the ideal rubbery modulus is added (unfilled, isotropic, rubbery networks only).</span>
                <label>Network density (g/mL)<NumberField className="field w-24" value={f.analysis.networkDensity} onCommit={(v) => onSettings({ networkDensity: v })} ariaLabel="Network density (g/mL)" /></label>
                <label>Temperature (K)<NumberField className="field w-24" value={f.analysis.temperatureK} onCommit={(v) => onSettings({ temperatureK: v })} ariaLabel="Temperature (K)" /></label>
              </div>
            </Card>
          )}
          {!network && nets.map((s) => <Card key={s.title} title={s.title}><Rows items={s.items} workings={w} sig={sig} /></Card>)}
          {m.mechanism === 'step' && !staged && <Residual f={f} res={res} ra={ra} r={r} />}
          {m.byproduct && (
            <div className="calc-inputs calc-card">
              <span>{m.byproduct.name} leaves the material as the reaction proceeds. State how far, to get the final mass.</span>
              <label>Extent (0 to 1)<NumberField className="field w-24" value={r.byproductExtent} onCommit={(v) => onChange({ byproductExtent: v })} placeholder="none" ariaLabel="Byproduct extent" /></label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Bars({ f, res }: { f: Formulation; res: CalculationResult }) {
  const rows = res.evaluation!.lines.map((a, i) => ({ i, wt: a.wtPercentTotal })).sort((a, b) => b.wt - a.wt);
  return (
    <div className="px-4 pb-3" data-composition-bars>
      <div className="wt-bars" role="list" aria-label="Composition, wt% of total">
        {rows.map((x) => (
          <div role="listitem" key={x.i}>
            <span>{lineName(f, f.lines[x.i].id)}</span>
            <span className="balance-track" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.max(0, x.wt))}%`, background: 'var(--color-primary)' }} /></span>
            <span className="num text-right">{x.wt.toFixed(2)} wt%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** What is weighed, what leaves, and what remains. */
function MassFlow({ res }: { res: CalculationResult }) {
  const t = res.evaluation!.totals;
  const g = (v: number) => `${v.toFixed(4)} g`;
  const by = t.solids + t.retainedLiquid - t.retained;
  const rows: [string, string][] = [
    ['Weighed in total', g(t.total)],
    ...(t.solvent > 1e-9 ? [['Solvent and volatiles that evaporate', `− ${g(t.solvent)}`] as [string, string]] : []),
    ...(t.removedNonvolatile > 1e-9 ? [['Nonvolatile material removed', `− ${g(t.removedNonvolatile)}`] as [string, string]] : []),
    ...(by > 1e-9 ? [['Reaction by-product removed', `− ${g(by)}`] as [string, string]] : []),
  ];
  return (
    <div className="px-4 pb-3 text-sm" data-mass-flow>
      <ol>
        {rows.map(([a, b]) => <li key={a} className="flex justify-between gap-3 py-1"><span>{a}</span><span className="num">{b}</span></li>)}
        {t.retainedLiquid > 1e-9 && <li className="flex justify-between gap-3 py-1 pl-4 text-slate-600"><span>of which liquid that stays</span><span className="num">{g(t.retainedLiquid)}</span></li>}
        <li className="flex justify-between gap-3 border-t border-slate-200 py-1 font-semibold"><span>Theoretical final material mass</span><span className="num">{Number.isFinite(t.retained) ? g(t.retained) : 'Unknown, set the reaction extent'}</span></li>
      </ol>
    </div>
  );
}

export function AnalysisView({ f, res, apply, sig, assum, onEdit }: { f: Formulation; res: CalculationResult; apply: (f: Formulation) => void; sig: number; assum: Assumed[]; onEdit: (lineId: string) => void }) {
  const { db, navigate } = useStore();
  const setR = (id: string, p: Partial<ReactionSystem>) => apply({ ...f, reactions: f.reactions.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  const setA = (p: Partial<Formulation['analysis']>) => apply({ ...f, analysis: { ...f.analysis, ...p } });
  const ev = res.evaluation;
  if (!ev)
    return (
      <div className="msg msg-warn mt-4" role="status">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
        No analysis is shown while the recipe is not solved — results would not correspond to a real formulation. Complete the recipe in the Recipe tab.
      </div>
    );
  const reg = groupRegistry(db.customGroups);
  const blocks = (res.reactions ?? []).filter((ra) => ra.model.mechanism !== 'none');
  const w = batchWorkings(f, res);
  const composition = res.composition ?? [];
  const d = res.solve.degreesOfFreedom;
  const batch: KeyNumber = { key: 'batch', label: 'Batch', value: `${ev.totals.total.toFixed(4)} g`, sub: ev.totals.volume !== undefined && ev.totals.volumeComplete ? `${formatSig(ev.totals.volume, 4)} mL, volumes added` : 'volume not known' };
  const warnings = [...blocks.flatMap((ra) => ra.warnings.filter((x) => x !== stagedReason(ra) && !x.startsWith('No conversion stated')).map((x) => `${blocks.length > 1 ? `${ra.name}: ` : ''}${x}`)), ...assum.filter((a) => a.warn).map((a) => a.text)];
  return (
    <div className="space-y-4 pt-4" data-analysis>
      <h2 className="sr-only">All calculations</h2>
      <div data-interpretation className="space-y-4">
        {blocks.map((ra, i) => <Strip key={ra.reactionId} label={`Key numbers${blocks.length > 1 ? ` of ${ra.name}` : ''}`} items={[...stripNumbers(f, res, ra).map((k) => (blocks.length > 1 && k.key === 'ratio' ? { ...k, label: `${ra.name}: ${k.label}` } : k)), ...(i === blocks.length - 1 ? [batch] : [])]} />)}
        {!blocks.length && <Strip label="Key numbers" items={[batch]} />}
        {warnings.length > 0 && (
          <div className="analysis-warning text-sm" data-model-warnings>
            {warnings.map((x, i) => <p key={i} className={i ? 'mt-1' : ''}>{x}</p>)}
          </div>
        )}
        {blocks.map((ra) => <Reaction key={ra.reactionId} f={f} res={res} ra={ra} sig={sig} several={blocks.length > 1} onChange={(p) => setR(ra.reactionId, p)} onSettings={setA} />)}
      </div>

      <div className="calc-columns">
        <div>
          {composition.slice(0, 1).map((s) => (
            <Card key={s.title} title={s.title}>
              <Rows items={s.items} workings={w} sig={sig} />
              {(ev.totals.solvent > 1e-9 || ev.totals.retainedLiquid > 1e-9 || Math.abs(ev.totals.retained - ev.totals.total) > 1e-9 || !Number.isFinite(ev.totals.retained)) && <MassFlow res={res} />}
              <p className="calc-text text-[13px]">
                Check: materials add up to {ev.massBalance.sumLines.toFixed(6)} g; matrix, removed solvent and retained liquid add up to {ev.massBalance.accountedMass.toFixed(6)} g ({ev.massBalance.ok ? 'closed' : 'NOT closed'}).
              </p>
            </Card>
          ))}
        </div>
        <div>
          <Card title="Share of each material"><Bars f={f} res={res} /></Card>
          {composition.slice(1).map((s) => <Card key={s.title} title={s.title}><Rows items={s.items} workings={w} sig={sig} /></Card>)}
          <div className="calc-inputs calc-card">
            <span>With a wet film thickness, the dry film thickness is added. It needs the density of every material.</span>
            <label>Wet film (µm)<NumberField className="field w-24" value={f.analysis.wetFilmThickness} onCommit={(v) => setA({ wetFilmThickness: v })} ariaLabel="Wet film thickness (µm)" /></label>
          </div>
        </div>
      </div>

      <Card title="Material data used" data-material-data><div className="px-4 pb-4"><Details f={f} res={res} /></div></Card>

      <Card title="Equations solved" data-equations aside={<button className="text-[13px] font-medium text-teal-800 hover:underline" onClick={() => navigate({ page: 'methods' })}>Help and theory</button>}>
        <div className="space-y-3 px-4 pb-4 text-sm">
          <ol className="grid list-inside list-decimal gap-x-8 gap-y-1 md:grid-cols-2">
            {f.constraints.map((c) => <li key={c.id}>{describeConstraint(c, f)}</li>)}
          </ol>
          <p className="text-slate-600">
            Unknown masses: {d.unknowns}. Equations: {d.constraints}, independent: {d.independent}. Left open: {d.unknowns - d.independent}. Solver: {res.solve.status}.
          </p>
          {res.diagnostics.length > 0 && (
            <ul className="space-y-1">
              {res.diagnostics.map((x, i) => <li key={i}><span className="mr-2 font-mono text-xs text-slate-500">{x.severity}/{x.code}</span>{x.message}</li>)}
            </ul>
          )}
        </div>
      </Card>

      <details className="calc-card calc-fold" data-assumptions>
        <summary>Assumptions about the materials ({assum.length})</summary>
        <ul className="space-y-1.5 px-4 pb-4 text-sm text-slate-700">
          {!assum.length && <li>No special assumptions beyond those stated with each result.</li>}
          {assum.map((a, i) => (
            <li key={i} className={`flex gap-2 ${a.warn ? 'text-amber-800' : ''}`}>
              {a.warn ? <AlertTriangle size={15} className="mt-0.5 shrink-0" /> : <Info size={15} className="mt-0.5 shrink-0 text-slate-500" />}
              <span>
                {a.text}
                {a.lineIds.map((id) => (
                  <button key={id} className="ml-1.5 rounded border border-slate-200 px-1.5 text-xs text-teal-800 hover:bg-slate-50" onClick={() => onEdit(id)}>
                    edit {lineName(f, id)}
                  </button>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </details>
      {blocks.length > 0 && (
        <>
          <details className="calc-card calc-fold" data-ledger>
            <summary>Functional-group ledger, stage by stage</summary>
            <p className="calc-text text-[13px]">Every functional group of the recipe through the cure stages, at the stated or complete conversion. Intact groups are withheld when the selectivity is not known; the reuse of generated groups is not modelled.</p>
            <div className="overflow-x-auto px-4 pb-4"><LedgerTab res={res} reg={reg} /></div>
          </details>
          <details className="calc-card calc-fold" data-models>
            <summary>Models, limits and references</summary>
            <div className="px-4 pb-4"><ModelTab res={res} f={f} /></div>
          </details>
        </>
      )}
      <details className="calc-card calc-fold" data-analysis-settings>
        <summary>Settings of this analysis and notes</summary>
        <div className="px-4 pb-4"><FormulationSettings f={f} set={(p) => apply({ ...f, ...p })} /></div>
      </details>
    </div>
  );
}
