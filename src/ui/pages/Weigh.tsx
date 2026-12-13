/**
 * Weighing mode: a simplified bench view of one formulation. It writes into the formulation's
 * lab records (ActualRecord) — the same data the "Lab records" section shows — so nothing new is
 * stored and the theoretical recipe is never changed.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, AlertTriangle, Circle, Plus } from 'lucide-react';
import type { ActualRecord, Formulation } from '../../engine/types';
import { analyzeMasses, calculate, formatSig, fromBase, nowIso, toBase, uid } from '../../engine';
import { actualMasses, formulationWithActualStocks } from '../../engine/series';
import { useStore } from '../store';
import { Empty } from '../components/ui';

export function WeighPage({ id }: { id: string }) {
  const { getFormulation, updateFormulation, navigate, db, setSettings } = useStore();
  const f = getFormulation(id);
  const res = useMemo(() => (f ? calculate(f) : undefined), [f]);
  const [recId, setRecId] = useState<string | undefined>(() => f?.actuals[f.actuals.length - 1]?.id);
  const tol = db.settings.weighTolerancePct ?? 1;
  const unit: 'mg' | 'g' | 'kg' = db.settings.massUnit === 'auto' ? 'g' : db.settings.massUnit;
  const dec = unit === 'mg' ? Math.max(db.settings.massDecimals - 3, 1) : unit === 'kg' ? db.settings.massDecimals + 3 : db.settings.massDecimals;
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => inputs.current.find((el) => el && !el.value)?.focus(), [recId]);

  if (!f || !res) return <Empty>This formulation does not exist.</Empty>;
  const theo = res.solve.masses;
  const back = () => navigate({ page: 'workspace', id: f.id });
  if (!theo || res.solve.status !== 'solved')
    return (
      <div className="mx-auto max-w-3xl px-4 pt-10">
        <Empty>
          The formulation is not ready to weigh yet.{' '}
          <button className="underline" onClick={back}>
            Back to the formulation
          </button>
        </Empty>
      </div>
    );

  const rec = f.actuals.find((a) => a.id === recId);
  const save = (g: Formulation) => updateFormulation(g);
  const newRecord = (): ActualRecord => {
    const n = f.actuals.length + 1;
    const r: ActualRecord = { id: uid('act'), sampleId: `${f.sampleId ?? 'S'}-${String(n).padStart(2, '0')}`, date: nowIso().slice(0, 10), entries: f.lines.map((l) => ({ lineId: l.id })), createdAt: nowIso() };
    save({ ...f, actuals: [...f.actuals, r] });
    setRecId(r.id);
    return r;
  };
  const setActual = (lineId: string, grams: number | undefined) => {
    const r = rec ?? newRecord();
    const base = rec ? f : { ...f, actuals: [...f.actuals, r] };
    const entries = f.lines.map((l) => {
      const e = r.entries.find((x) => x.lineId === l.id) ?? { lineId: l.id };
      return l.id === lineId ? { ...e, mass: grams } : e;
    });
    save({ ...base, actuals: base.actuals.map((a) => (a.id === r.id ? { ...a, entries } : a)) });
  };

  const am = rec ? actualMasses(f, rec, theo) : undefined;
  const done = am ? am.deviations.filter((d) => d.actual !== undefined).length : 0;
  const allDone = done === f.lines.length;
  const actualAnalysis = allDone && rec ? analyzeMasses(formulationWithActualStocks(f, rec), am!.masses) : undefined;
  const totalActual = am?.deviations.reduce((s, d) => s + (d.actual ?? 0), 0) ?? 0;
  const totalTarget = theo.reduce((s, m) => s + m, 0);

  return (
    <div className="mx-auto max-w-[1100px] px-4 pb-20 pt-6 sm:px-8">
      <button className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900" onClick={back}>
        <ArrowLeft size={15} /> {f.name}
      </button>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Weighing</h1>
          <p className="text-sm text-slate-500">Type what the balance shows. Targets come from the formulation and are not changed.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
          <label className="flex items-center gap-1.5">
            Record
            <select className="field w-auto" value={recId ?? ''} onChange={(e) => (e.target.value === '+' ? newRecord() : setRecId(e.target.value || undefined))} aria-label="Lab record">
              {!rec && <option value="">new (on first entry)</option>}
              {f.actuals.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.sampleId} · {a.date}
                </option>
              ))}
              <option value="+">+ New record</option>
            </select>
          </label>
          {rec && (
            <label className="flex items-center gap-1.5">
              Sample
              <input className="field w-32" defaultValue={rec.sampleId} key={rec.id} onBlur={(e) => e.target.value.trim() && save({ ...f, actuals: f.actuals.map((a) => (a.id === rec.id ? { ...a, sampleId: e.target.value.trim() } : a)) })} aria-label="Sample ID of this record" />
            </label>
          )}
          <label className="flex items-center gap-1.5">
            On target within ±
            <input className="field w-16 text-right" type="number" min={0} step={0.1} defaultValue={tol} onBlur={(e) => setSettings({ weighTolerancePct: Math.max(0, Number(e.target.value) || 0) })} aria-label="Tolerance in percent" />%
          </label>
        </div>
      </div>

      <div className="mt-6 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={f.lines.length} aria-valuenow={done} aria-label="Materials weighed">
        <div className="h-full bg-teal-600 transition-all" style={{ width: `${(100 * done) / Math.max(1, f.lines.length)}%` }} />
      </div>
      <p className="mt-1 text-sm text-slate-600">
        {done} of {f.lines.length} weighed
      </p>

      <table className="mt-4 w-full text-[17px]">
        <thead className="text-left text-xs font-medium uppercase tracking-wide text-slate-500">
          <tr>
            <th className="w-10 py-2"><span className="sr-only">Status</span></th>
            <th className="py-2">Material</th>
            <th className="py-2 text-right">Target ({unit})</th>
            <th className="py-2 pl-6">Actual ({unit})</th>
            <th className="py-2 text-right">Deviation</th>
          </tr>
        </thead>
        <tbody>
          {f.lines.map((l, i) => {
            const d = am?.deviations[i];
            const actual = d?.actual;
            const ok = d?.rel !== undefined ? Math.abs(d.rel) * 100 <= tol + 1e-9 : undefined;
            return (
              <tr key={l.id} className="border-t border-slate-100">
                <td className="py-2">
                  {actual === undefined ? <Circle size={20} className="text-slate-300" aria-label="not weighed" /> : ok ? <CheckCircle2 size={20} className="text-emerald-600" aria-label="on target" /> : <AlertTriangle size={20} className="text-amber-600" aria-label="outside tolerance" />}
                </td>
                <td className="py-2">
                  <div className="font-medium text-slate-900">{l.chemical.abbreviation || l.chemical.name}</div>
                  {l.chemical.abbreviation && <div className="text-xs text-slate-500">{l.chemical.name}</div>}
                </td>
                <td className="num py-2 text-right font-semibold">{fromBase(theo[i], unit).toFixed(dec)}</td>
                <td className="py-2 pl-6">
                  <input
                    ref={(el) => {
                      inputs.current[i] = el;
                    }}
                    className="field num w-40 text-right text-[17px]"
                    inputMode="decimal"
                    aria-label={`Actual mass of ${l.chemical.name} in ${unit}`}
                    defaultValue={actual !== undefined ? String(+fromBase(actual, unit).toPrecision(10)) : ''}
                    key={`${rec?.id}-${l.id}-${actual}`}
                    onBlur={(e) => {
                      const t = e.target.value.trim().replace(',', '.');
                      const v = t === '' ? undefined : Number(t);
                      if (v !== undefined && (!Number.isFinite(v) || v < 0)) return;
                      const g = v === undefined ? undefined : toBase(v, unit);
                      if (g !== actual) setActual(l.id, g);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        (inputs.current[i + 1] ?? e.currentTarget).focus();
                        if (!inputs.current[i + 1]) e.currentTarget.blur();
                      }
                    }}
                  />
                </td>
                <td className={`num py-2 text-right ${ok === false ? 'text-amber-700' : 'text-slate-600'}`}>
                  {d?.abs !== undefined ? `${d.abs >= 0 ? '+' : ''}${fromBase(d.abs, unit).toFixed(dec)} (${d.rel !== undefined ? `${d.rel >= 0 ? '+' : ''}${(d.rel * 100).toFixed(2)} %` : '—'})` : ''}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-slate-200 font-semibold">
            <td></td>
            <td className="py-2">Total</td>
            <td className="num py-2 text-right">{fromBase(totalTarget, unit).toFixed(dec)}</td>
            <td className="num py-2 pl-6">{done ? fromBase(totalActual, unit).toFixed(dec) : ''}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>

      <div className="mt-6 text-sm">
        {allDone && actualAnalysis ? (
          <div className="rounded-lg bg-slate-50 p-4">
            <div className="font-medium text-slate-900">All materials weighed.</div>
            {f.reactions.map((r) => {
              const a = actualAnalysis.evaluation.reactions[r.id];
              const t = res.evaluation?.reactions[r.id];
              if (a?.ratio === undefined) return null;
              return (
                <div key={r.id} className="mt-1 text-slate-700">
                  {f.reactions.length > 1 ? `${r.name}: ` : ''}
                  {a.ratioName} actual <b>{formatSig(a.ratio, 5)}</b> (target {t?.ratio !== undefined ? formatSig(t.ratio, 5) : '—'})
                </div>
              );
            })}
            <div className="mt-2 text-slate-500">Full results from the actual amounts: Lab records in the formulation.</div>
          </div>
        ) : (
          <p className="text-slate-500">Enter moves to the next material. Values are saved as you go{rec ? ` in record ${rec.sampleId}` : ''}.</p>
        )}
        {!rec && f.actuals.length > 0 && (
          <button className="btn mt-3" onClick={newRecord}>
            <Plus size={14} /> Start a new record
          </button>
        )}
      </div>
    </div>
  );
}
