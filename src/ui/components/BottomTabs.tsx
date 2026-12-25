import { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Plus, Trash2, Printer, RotateCcw } from 'lucide-react';
import type { CalculationResult } from '../../engine';
import { analyzeMasses, calculate, describeConstraint, formatSig } from '../../engine';
import { BASIS_LABEL as BASIS_LABEL_UI } from '../../engine/solver';
import type { ActualRecord, Formulation, Basis } from '../../engine/types';
import { actualMasses, formulationWithActualStocks, recordBasis, removedMaterials, updateActualRecord } from '../../engine/series';
import { restoreRevision } from '../../storage/db';
import { recipeHTML } from '../../io/export';
import { uid, localDate, nowIso } from '../../engine';
import { Empty, Hint, TextField } from './ui';
import { ReadingInput } from './ReadingInput';
import { parseMassColumn, removedEntries, storable } from '../readings';
import { ResultList } from './Results';
import type { groupRegistry } from '../../engine';
import { openPrint } from '../store';

type Tab = 'details' | 'ledger' | 'model' | 'gel' | 'actual' | 'history';

export function BottomTabs({
  f,
  res,
  set,
  commit,
  reg,
}: {
  f: Formulation;
  res: CalculationResult;
  set: (p: Partial<Formulation>) => void;
  commit: (f: Formulation, note?: string) => void;
  reg: ReturnType<typeof groupRegistry>;
}) {
  const [tab, setTab] = useState<Tab>('details');
  const tabs: [Tab, string][] = [
    ['details', 'Calculation details'],
    ['ledger', 'Functional groups'],
    ['model', 'Models & assumptions'],
    ['gel', 'Gel-point chart'],
    ['actual', `Lab records (${f.actuals.length})`],
    ['history', `History (${f.history.length})`],
  ];
  return (
    <div className="card">
      <div className="flex flex-wrap gap-1 border-b border-slate-200 px-2 pt-2" role="tablist">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={`rounded-t-md px-3 py-1.5 text-sm ${tab === id ? 'border border-b-white border-slate-200 bg-white font-semibold text-teal-800 -mb-px' : 'text-slate-600 hover:text-slate-900'}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="p-3">
        {tab === 'details' && <Details f={f} res={res} />}
        {tab === 'ledger' && <LedgerTab res={res} reg={reg} />}
        {tab === 'model' && <ModelTab res={res} f={f} />}
        {tab === 'gel' && <GelTab res={res} />}
        {tab === 'actual' && <ActualTab f={f} res={res} set={set} />}
        {tab === 'history' && <HistoryTab f={f} commit={commit} />}
      </div>
    </div>
  );
}

export function Details({ f, res }: { f: Formulation; res: CalculationResult }) {
  const ev = res.evaluation;
  const co = res.solve.coefficients;
  return (
    <div className="space-y-4 text-sm">
      <div>
        <h3 className="mb-1 font-semibold">Constraints (equations solved)</h3>
        {f.constraints.length === 0 ? (
          <p className="text-slate-500">No constraints.</p>
        ) : (
          <ol className="list-decimal space-y-0.5 pl-5">
            {f.constraints.map((c) => (
              <li key={c.id}>{describeConstraint(c, f)}</li>
            ))}
          </ol>
        )}
        <p className="mt-1 text-xs text-slate-500">
          Unknowns: {res.solve.degreesOfFreedom.unknowns} dispensed masses · constraints: {res.solve.degreesOfFreedom.constraints} · independent equations: {res.solve.degreesOfFreedom.independent} · remaining degrees of
          freedom: {res.solve.degreesOfFreedom.unknowns - res.solve.degreesOfFreedom.independent}
        </p>
      </div>
      <div className="relative overflow-x-auto">
        <h3 className="mb-1 font-semibold">Per-component properties used</h3>
        <table className="w-full text-xs">
          <thead className="bg-slate-50">
            <tr>
              <th className="th">Component</th>
              <th className="th text-right">Material fraction</th>
              <th className="th text-right">Solids</th>
              <th className="th text-right">Purity</th>
              <th className="th text-right">Active fraction</th>
              <th className="th text-right">M (g/mol)</th>
              <th className="th text-right">mmol/g</th>
              <th className="th text-right">meq/g (per reaction)</th>
              <th className="th">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {co.map((c) => (
              <tr key={c.lineId}>
                <td className="td">{c.name}</td>
                <td className="td num text-right">{formatSig(c.materialFraction, 4)}</td>
                <td className="td num text-right">{formatSig(c.solidsContent * 100, 4)} %</td>
                <td className="td num text-right">
                  {formatSig(c.purity * 100, 4)} %{c.purityAssumed ? ' (not specified → 100)' : ''}
                </td>
                <td className="td num text-right">{formatSig(c.activeFraction, 4)}</td>
                <td className="td num text-right">{c.molarMass !== undefined ? `${formatSig(c.molarMass, 5)}${c.molarMassInferred ? ' (f·EW)' : ''}` : 'unknown'}</td>
                <td className="td num text-right">{c.molPerGram !== undefined ? formatSig(c.molPerGram * 1000, 4) : '—'}</td>
                <td className="td num text-right">
                  {Object.entries(c.rx)
                    .map(([rid, r]) => {
                      const v = [r.eqA && `A ${formatSig(r.eqA * 1000, 4)}`, r.eqB && `B ${formatSig(r.eqB * 1000, 4)}`, r.eqPoly && `C=C ${formatSig(r.eqPoly * 1000, 4)}`, r.eqCta && `ctrl ${formatSig(r.eqCta * 1000, 4)}`].filter(Boolean);
                      return v.length ? `${f.reactions.length > 1 ? `${f.reactions.find((x) => x.id === rid)?.name}: ` : ''}${v.join(', ')}` : '';
                    })
                    .filter(Boolean)
                    .join(' | ') || '—'}
                </td>
                <td className="td text-slate-600">{[...c.issues, ...c.notes].join(' ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ev && (
        <div>
          <h3 className="mb-1 font-semibold">Mass balance (g)</h3>
          <div className="grid grid-cols-2 gap-x-6 gap-y-0.5 sm:grid-cols-3">
            {(Object.keys(BASIS_LABEL_UI) as Basis[]).map((b) => (
              <div key={b} className="flex justify-between border-b border-dotted border-slate-200">
                <span className="text-slate-600">{BASIS_LABEL_UI[b]}</span>
                <span className="num">{Number.isFinite(ev.totals[b]) ? ev.totals[b].toFixed(4) : 'undefined'}</span>
              </div>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Σ line masses = {ev.massBalance.sumLines.toFixed(6)} g; accounted mass (matrix + volatile + retained liquid + nonvolatile removed) = {ev.massBalance.accountedMass.toFixed(6)} g → {ev.massBalance.ok ? 'balanced' : 'NOT balanced'}. Retained dry mass subtracts condensation byproducts only when
            their fate is “removed” and an extent is stated.
          </p>
        </div>
      )}
    </div>
  );
}

export function LedgerTab({ res, reg }: { res: CalculationResult; reg: ReturnType<typeof groupRegistry> }) {
  const L = res.ledger;
  if (!L) return <Empty>Solve the formulation to see the functional-group ledger.</Empty>;
  return (
    <div className="space-y-3 text-sm">
      <table className="w-full text-xs">
        <thead className="bg-slate-50">
          <tr>
            <th className="th">Group</th>
            <th className="th text-right">Initial (mmol)</th>
            <th className="th text-right">Intact group fraction</th>
            <th className="th text-right">Remaining (mmol)</th>
            <th className="th text-right">Produced (mmol)</th>
            <th className="th">Type</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {L.rows.map((r) => (
            <tr key={r.group}>
              <td className="td">{reg.get(r.group)?.name ?? r.name}</td>
              <td className="td num text-right">{r.initial ? formatSig(r.initial * 1000, 4) : '—'}</td>
              <td className="td num text-right">{r.initial ? formatSig(r.remainingFraction, 4) : '—'}</td>
              <td className="td num text-right">{r.initial ? formatSig(r.initial * r.remainingFraction * 1000, 4) : '—'}</td>
              <td className="td num text-right">{r.produced ? formatSig(r.produced * 1000, 4) : '—'}</td>
              <td className="td">{r.dynamic ? 'dynamic / exchangeable' : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {L.byproducts.length > 0 && (
        <div>
          <h3 className="font-semibold">Byproducts</h3>
          <ul className="list-disc pl-5 text-xs">
            {L.byproducts.map((b, i) => (
              <li key={i}>
                Stage {b.stage}: {b.name} {formatSig(b.mol * 1000, 4)} mmol = {formatSig(b.mass, 4)} g ({b.fate})
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="text-xs text-slate-600">
        {L.stagesUsed.map((s, i) =>
          // Without a stated conversion, step-growth reactions use complete conversion of the limiting group
          // (explained in the notes below); other mechanisms are left unreacted.
          !s.conversionStated && s.bonds > 0 ? null : (
            <div key={i}>
              {s.reaction}: {s.conversionStated ? `stated conversion applied (${formatSig(s.bonds * 1000, 4)} mmol reaction events)` : 'no conversion stated → treated as unreacted in this ledger'}
            </div>
          ),
        )}
        {L.notes.map((n, i) => (
          <div key={`n${i}`}>{n}</div>
        ))}
      </div>
    </div>
  );
}

export function ModelTab({ res, f }: { res: CalculationResult; f: Formulation }) {
  return (
    <div className="space-y-4 text-sm">
      {f.reactions.map((r) => {
        const m = res.evaluation?.models[r.config.modelId] ?? res.solve.models?.[r.id];
        if (!m) return null;
        return (
          <div key={r.id}>
            <h3 className="font-semibold">
              {r.name}: {m.name} <span className="ml-1 rounded bg-slate-100 px-1.5 text-xs font-normal">{m.status}</span>
            </h3>
            <p className="text-slate-600">{m.description}</p>
            <div className="mt-1 grid gap-3 md:grid-cols-3">
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">Assumptions</div>
                <ul className="list-disc pl-5 text-xs">{m.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">Limitations</div>
                <ul className="list-disc pl-5 text-xs">{m.limitations.map((a, i) => <li key={i}>{a}</li>)}</ul>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">References</div>
                <ul className="list-disc pl-5 text-xs">{m.references.map((a, i) => <li key={i}>{a}</li>)}</ul>
              </div>
            </div>
          </div>
        );
      })}
      <Hint>Full equations and validation cases: see “Scientific methods” in the sidebar and SCIENTIFIC_METHODS.md.</Hint>
    </div>
  );
}

export function GelTab({ res }: { res: CalculationResult }) {
  const curves = (res.reactions ?? []).filter((r) => r.gelCurve && r.gelCurve.some((p) => p.pc !== null));
  if (!curves.length) return <Empty>No Flory–Stockmayer gel curve for this formulation (requires a step-growth network with f &gt; 2 on at least one side).</Empty>;
  return (
    <div className="space-y-4">
      {curves.map((r) => {
        const cur = res.evaluation?.reactions[r.reactionId];
        return (
          <div key={r.reactionId}>
            <h3 className="mb-1 text-sm font-semibold">
              {r.name}: critical conversion of the limiting groups vs. eq ratio {r.model.ratioName}
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={r.gelCurve!.map((p) => ({ ratio: p.ratio, pc: p.pc }))} margin={{ top: 8, right: 16, bottom: 20, left: 0 }}>
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                  <XAxis dataKey="ratio" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(v) => Number(v).toFixed(2)} label={{ value: r.model.ratioName ?? 'ratio', position: 'insideBottom', offset: -10, fontSize: 12 }} fontSize={11} />
                  <YAxis domain={[0, 1]} fontSize={11} label={{ value: 'p_c', angle: -90, position: 'insideLeft', fontSize: 12 }} />
                  <Tooltip formatter={(v) => (v === null ? 'no gel' : Number(v).toFixed(4))} labelFormatter={(v) => `ratio ${Number(v).toFixed(3)}`} />
                  <Line dataKey="pc" stroke="#0f766e" dot={false} strokeWidth={2} connectNulls={false} isAnimationActive={false} />
                  {cur?.ratio !== undefined && <ReferenceLine x={cur.ratio} stroke="#b45309" strokeDasharray="4 4" label={{ value: 'this formulation', fontSize: 11, fill: '#b45309' }} />}
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="text-xs text-slate-500">
              Ideal Flory–Stockmayer theory (no cyclization, equal reactivity). Measured gel points can lie on either side of this curve (cyclization, unequal reactivity, selectivity, phase separation). Gaps mean no gel is possible at that ratio, even at complete conversion of the limiting group. Gelation ≠ vitrification ≠ full cure.
            </p>
          </div>
        );
      })}
    </div>
  );
}

export function ActualTab({
  f,
  res,
  set,
  recId,
  embedded,
  unsaved = {},
  onUnsaved = () => undefined,
}: {
  f: Formulation;
  res: CalculationResult;
  set: (p: Partial<Formulation>) => void;
  recId?: string;
  embedded?: boolean;
  /** Readings that could not be saved, by input, and how to change them (kept by the Weigh view). */
  unsaved?: Record<string, string>;
  onUnsaved?: (input: string, text: string | undefined) => void;
}) {
  const [pasteResult, setPasteResult] = useState<{ ok: boolean; text: string }>();
  const [ownSel, setSel] = useState<string | undefined>(f.actuals[f.actuals.length - 1]?.id);
  const sel = embedded ? recId : ownSel;
  // The message is about the record that was pasted into.
  useEffect(() => setPasteResult(undefined), [sel]);
  const rec0 = f.actuals.find((a) => a.id === sel);
  // A record is evaluated against the recipe it was weighed from (its snapshot), never the edited recipe.
  const basisF = useMemo(() => (rec0 ? recordBasis(f, rec0) : f), [f, rec0]);
  const basisRes = useMemo(() => (basisF === f ? res : calculate(basisF)), [basisF, f, res]);
  const rec = rec0;
  const theo = basisRes.solve.masses;
  const setRec = (p: Partial<ActualRecord>) => rec && set({ actuals: updateActualRecord(f.actuals, rec.id, p) });
  const locked = rec?.status === 'final';
  const evalActual = useMemo(() => {
    if (!rec || !theo) return undefined;
    const am = actualMasses(basisF, rec, theo);
    if (am.missing.length) return { am };
    const fa = formulationWithActualStocks(basisF, rec);
    return { am, an: analyzeMasses(fa, am.masses) };
  }, [basisF, rec, theo]);

  const pasteColumn = async () => {
    if (!rec) return;
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      text = prompt('Paste the actual masses (one per line, in table order):') ?? '';
    }
    const column = parseMassColumn(text, basisF.lines.map((l) => l.chemical.abbreviation || l.chemical.name));
    if (!column.ok) return setPasteResult({ ok: false, text: `Nothing was pasted. ${column.reason}` });
    setRec({
      entries: [
        ...basisF.lines.map((l, i) => {
          const old = rec.entries.find((e) => e.lineId === l.id);
          return { ...old, lineId: l.id, mass: column.values[i] ?? old?.mass };
        }),
        ...removedEntries(rec.entries, basisF.lines),
      ],
    });
    const n = column.values.filter((v) => v !== undefined).length;
    setPasteResult({ ok: true, text: `Pasted ${n} mass${n === 1 ? '' : 'es'} (g).` });
  };

  if (!theo) return <Empty>The theoretical formulation must be solved before laboratory records can be compared with it.</Empty>;
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {!embedded && (<>
        <select className="field w-auto" value={sel ?? ''} onChange={(e) => setSel(e.target.value || undefined)} aria-label="Select record">
          <option value="">— select a record —</option>
          {f.actuals.map((a) => (
            <option key={a.id} value={a.id}>
              {a.sampleId} · {a.date}
            </option>
          ))}
        </select>
        <button
          className="btn"
          onClick={() => {
            const n = f.actuals.length + 1;
            const r: ActualRecord = {
              id: uid('act'),
              sampleId: `${f.sampleId ?? 'S'}-${String(n).padStart(2, '0')}`,
              date: localDate(),
              entries: f.lines.map((l) => ({ lineId: l.id })),
              createdAt: nowIso(),
            };
            set({ actuals: [...f.actuals, r] });
            setSel(r.id);
          }}
        >
          <Plus size={14} /> New lab record
        </button>
        </>)}
        {rec && (
          <>
            <button className="btn" disabled={locked} onClick={pasteColumn} title="Paste a column of masses (g) copied from a spreadsheet or balance log">
              Paste masses column
            </button>
            <button className="btn" onClick={() => openPrint(recipeHTML(basisF, basisRes, { actual: rec, removed: removedMaterials(f, rec) }))}>
              <Printer size={14} /> Print record
            </button>
            <button
              className="btn-danger"
              aria-label="Delete this laboratory record"
              onClick={() => {
                if (confirm(locked ? 'Delete this FINALIZED laboratory record? This cannot be undone.' : 'Delete this laboratory record?')) {
                  set({ actuals: f.actuals.filter((a) => a.id !== rec.id) });
                  setSel(undefined);
                }
              }}
            >
              <Trash2 size={14} />
            </button>
          </>
        )}
      </div>
      {pasteResult && (
        <div className={`msg ${pasteResult.ok ? 'msg-ok' : 'msg-error'}`} role="status" data-paste-result>
          {pasteResult.text}
        </div>
      )}
      {!rec ? (
        <Hint>Lab records (Weigh tab) store what was actually weighed, separately from the theoretical formulation. Deviations and the actual stoichiometry are recalculated from the recorded amounts.</Hint>
      ) : (
        <fieldset disabled={locked} className="min-w-0 space-y-3">
          {locked && <Hint>This record is finalized and read-only. “Reopen for correction” makes it editable.</Hint>}
          <div className="grid gap-2 sm:grid-cols-4">
            <div>
              <label className="label">Sample ID</label>
              <TextField ariaLabel="Sample ID" value={rec.sampleId} onCommit={(v) => setRec({ sampleId: v })} />
            </div>
            <div>
              <label className="label">Date</label>
              <input type="date" aria-label="Date" className="field" value={rec.date} onChange={(e) => setRec({ date: e.target.value })} />
            </div>
            <div>
              <label className="label">Operator</label>
              <TextField ariaLabel="Operator" value={rec.operator} onCommit={(v) => setRec({ operator: v || undefined })} />
            </div>
            <div>
              <label className="label">Conditions (cure, T, time…)</label>
              <TextField ariaLabel="Conditions" value={rec.conditions} onCommit={(v) => setRec({ conditions: v || undefined })} />
            </div>
          </div>
          <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50">
              <tr>
                <th className="th">Component</th>
                <th className="th min-w-32">Lot used</th>
                <th className="th text-right">Target (g)</th>
                <th className="th text-right">Actual mass (g)</th>
                <th className="th text-right">or volume (mL)</th>
                <th className="th text-right">Actual stock conc.</th>
                <th className="th text-right">Deviation (g)</th>
                <th className="th text-right">Deviation (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {basisF.lines.map((l, i) => {
                const e = rec.entries.find((x) => x.lineId === l.id) ?? { lineId: l.id };
                const d = evalActual?.am.deviations[i];
                const setE = (p: Partial<typeof e>) =>
                  setRec({ entries: [...rec.entries.filter((x) => x.lineId !== l.id), { ...e, ...p }] });
                const reading = (kind: string) => ({ placeholder: 'unknown', unsaved: unsaved[`${kind}:${l.id}`], onUnsaved: (t: string | undefined) => onUnsaved(`${kind}:${l.id}`, t) });
                const big = d?.rel !== undefined && Math.abs(d.rel) > 0.02;
                return (
                  <tr key={l.id}>
                    <td className="td">{l.chemical.abbreviation || l.chemical.name}</td>
                    <td className="td">
                      <TextField ariaLabel={`Lot used of ${l.chemical.name}`} value={e.lot} onCommit={(v) => setE({ lot: v.trim() || undefined })} />
                    </td>
                    <td className="td num text-right">{theo[i].toFixed(4)}</td>
                    <td className="td text-right">
                      <ReadingInput {...reading('mass')} className="field-sm num w-24 text-right" value={e.mass} unit="g" problemWith={storable} ariaLabel={`Actual mass ${l.chemical.name}`} onCommit={(v) => setE({ mass: v })} />
                    </td>
                    <td className="td text-right">
                      <ReadingInput {...reading('volume')} className="field-sm num w-20 text-right" value={e.volume} unit="mL" problemWith={(v) => storable(v, (x) => x * ((l.stock ? l.stock.solutionDensity : l.chemical.density) ?? 1))} ariaLabel={`Actual volume ${l.chemical.name}`} onCommit={(v) => setE({ volume: v })} />
                    </td>
                    <td className="td text-right">{l.stock ? <ReadingInput {...reading('stock')} className="field-sm num w-20 text-right" value={e.stockValue} unit="" ariaLabel={`Actual stock concentration ${l.chemical.name}`} placeholder={String(l.stock.value)} onCommit={(v) => setE({ stockValue: v })} /> : '—'}</td>
                    <td className={`td num text-right ${big ? 'font-semibold text-amber-700' : ''}`}>{d?.abs !== undefined ? (d.abs >= 0 ? '+' : '') + d.abs.toFixed(4) : '—'}</td>
                    <td className={`td num text-right ${big ? 'font-semibold text-amber-700' : ''}`}>{d?.rel !== undefined ? `${d.rel >= 0 ? '+' : ''}${(d.rel * 100).toFixed(2)}` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
          <div>
            <label className="label">Observations / notes</label>
            <textarea className="field" rows={2} data-record-notes aria-label="Observations / notes" value={rec.notes ?? ''} onChange={(e) => setRec({ notes: e.target.value || undefined })} />
          </div>
          {evalActual?.am.missing.length ? (
            <div className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
              Actual stoichiometry not recalculated — incomplete record: {evalActual.am.missing.join('; ')}.
            </div>
          ) : evalActual?.an ? (
            <div>
              <h3 className="mb-1 font-semibold">Results recalculated from the actual amounts</h3>
              <div className="mb-2 grid gap-1 text-xs sm:grid-cols-2">
                {basisF.reactions.map((r) => {
                  const a = evalActual.an.evaluation.reactions[r.id];
                  const t = basisRes.evaluation?.reactions[r.id];
                  if (a?.ratio === undefined) return null;
                  return (
                    <div key={r.id} className="rounded bg-slate-50 p-2">
                      {r.name}: {a.ratioName} actual <b>{formatSig(a.ratio, 5)}</b> vs target {t?.ratio !== undefined ? formatSig(t.ratio, 5) : '—'}
                    </div>
                  );
                })}
              </div>
              <ResultList sections={evalActual.an.reactions.flatMap((r) => r.sections.map((s) => ({ ...s, title: `${r.name}: ${s.title}` })))} />
            </div>
          ) : null}
        </fieldset>
      )}
    </div>
  );
}

export function HistoryTab({ f, commit }: { f: Formulation; commit: (f: Formulation, note?: string) => void }) {
  if (!f.history.length) return <Empty>No saved versions yet. Use “Save version” to snapshot the formulation (autosave keeps only the working copy).</Empty>;
  return (
    <table className="w-full text-sm">
      <thead className="bg-slate-50">
        <tr>
          <th className="th">Revision</th>
          <th className="th">Saved</th>
          <th className="th">Note</th>
          <th className="th">Components</th>
          <th className="th"><span className="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {[...f.history].reverse().map((h) => (
          <tr key={h.revision}>
            <td className="td">{h.revision}</td>
            <td className="td text-xs">{new Date(h.savedAt).toLocaleString()}</td>
            <td className="td">{h.note ?? ''}</td>
            <td className="td text-xs">{h.snapshot.lines.map((l) => l.chemical.abbreviation || l.chemical.name).join(', ')}</td>
            <td className="td text-right">
              <button
                className="btn"
                onClick={() => {
                  if (!confirm(`Restore revision ${h.revision}? The current state is saved as a new version first.`)) return;
                  const r = restoreRevision(f, h.revision);
                  if (r) commit(r, `Restored revision ${h.revision}`);
                }}
              >
                <RotateCcw size={14} /> Restore
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
