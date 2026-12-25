/**
 * Weigh view (a tab of the formulation workspace). It writes lab records (ActualRecord) and never
 * changes the theoretical recipe. Each record keeps a snapshot of the recipe it was weighed from,
 * so later edits to the formulation do not reinterpret it. Completion ("weighed") and acceptance
 * ("within tolerance") are counted separately; a record with deviations outside the tolerance can
 * only be finalized after a review in which the deviations are explicitly kept. A record with a reading that
 * could not be saved (see readings.ts) cannot be finalized.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Circle, Lock, Plus, RotateCcw, XCircle } from 'lucide-react';
import type { ActualLineEntry, ActualRecord, Formulation } from '../../engine/types';
import { analyzeMasses, calculate, formatSig, fromBase, localDate, nowIso, toBase, uid, type CalculationResult } from '../../engine';
import { actualMasses, formulationWithActualStocks, recipeChangedSince, recipeSnapshot, recordBasis, removedMaterials, targetsNotFrozen, updateActualRecord, weighingSummary } from '../../engine/series';
import { pastUseBy, usableBottles } from '../../engine/valueSources';
import { useStore } from '../store';
import { canon } from '../chemicalDiff';
import { inputChecks } from '../friendly';
import { loadUnsaved, removedEntries, shownUnsaved, storable, storeUnsaved, toleranceProblem, withUnsaved, parseReading } from '../readings';
import { ActualTab } from './BottomTabs';
import { ReadingInput } from './ReadingInput';
import { TextField } from './ui';

export function WeighView({ f, res, save, onReviewInput }: { f: Formulation; res: CalculationResult; save: (g: Formulation) => void; onReviewInput: (lineId: string) => void }) {
  const { db, setSettings } = useStore();
  const [recId, setRecId] = useState<string | undefined>(() => [...f.actuals].reverse().find((a) => a.status !== 'final')?.id ?? f.actuals[f.actuals.length - 1]?.id);
  const [review, setReview] = useState(false);
  const [note, setNote] = useState('');
  const unit: 'mg' | 'g' | 'kg' = db.settings.massUnit === 'auto' ? 'g' : db.settings.massUnit;
  const dec = unit === 'mg' ? Math.max(db.settings.massDecimals - 3, 1) : unit === 'kg' ? db.settings.massDecimals + 3 : db.settings.massDecimals;
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  // One material at a time, or the whole record as a table. Both write the same entries.
  const [single, setSingle] = useState(() => { try { return sessionStorage.getItem('polylab.weigh.view') !== 'table'; } catch { return true; } });
  const showSingle = (on: boolean) => {
    setSingle(on);
    try { sessionStorage.setItem('polylab.weigh.view', on ? 'single' : 'table'); } catch { /* only a preference */ }
  };
  const [chosen, setChosen] = useState(0);
  const startedHere = useRef(false);
  const [typing, setTyping] = useState<string>();
  const [otherLot, setOtherLot] = useState<string>(); // line for which "Other lot" was picked, before a lot is typed
  const focusNext = useRef(false);
  const details = useRef<HTMLDetailsElement>(null);
  const toleranceInput = useRef<HTMLInputElement>(null);
  const [unsavedAll, setUnsavedAll] = useState(loadUnsaved);
  const unsavedRef = useRef(unsavedAll);
  const keepUnsaved = (u: typeof unsavedAll) => {
    unsavedRef.current = u;
    storeUnsaved(u); // at once: also when the window is closing
    setUnsavedAll(u);
  };

  const rec = f.actuals.find((a) => a.id === recId);
  const final = rec?.status === 'final';
  const tol = rec?.tolerancePct ?? db.settings.weighTolerancePct ?? 1;
  // Targets: the record's recipe snapshot, or the current recipe for a new record.
  const basisF = useMemo(() => (rec ? recordBasis(f, rec) : f), [f, rec]);
  const basisRes = useMemo(() => (basisF === f ? res : calculate(basisF)), [basisF, f, res]);
  const ready = !!basisRes.solve.masses && basisRes.solve.status === 'solved';
  const theo = (ready && basisRes.solve.masses) || basisF.lines.map(() => 0);
  // Loading a saved workspace can change the order of stored keys, and a target can be shown in another unit; neither is an edit of the recipe.
  const changed = useMemo(() => {
    const now = (x: Pick<Formulation, 'lines' | 'constraints' | 'reactions'>) => canon([x.lines, x.constraints.map((c) => ({ ...c, displayUnit: undefined })), x.reactions]);
    return !!rec?.recipe && recipeChangedSince(f, rec) && now(f) !== now(rec.recipe.snapshot);
  }, [f, rec]);
  const checks = useMemo(() => inputChecks(basisF, basisRes), [basisF, basisRes]);
  const newKey = `new:${f.id}`;
  const recKey = rec?.id ?? newKey;
  const unsaved = final ? {} : shownUnsaved(unsavedAll[recKey], basisF.lines);
  const setUnsaved = (input: string, text: string | undefined) => keepUnsaved(withUnsaved(unsavedRef.current, recKey, input, text));
  /** Materials with a reading that is on screen but not in the record. */
  const pending = basisF.lines.map((l) => Object.keys(unsaved).some((k) => k.slice(k.indexOf(':') + 1) === l.id));

  useEffect(() => {
    if (!final && !window.matchMedia('(max-width: 639px)').matches) inputs.current.find((el) => el && !el.value)?.focus();
    setReview(false);
    setNote(rec?.deviationNote ?? '');
    // A record that starts with the first reading keeps the material that is being weighed.
    if (!startedHere.current) setChosen(nextIdx < 0 ? 0 : nextIdx);
    startedHere.current = false;
    setTyping(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recId]);

  const newRecord = (): ActualRecord => {
    const n = f.actuals.length + 1;
    const r: ActualRecord = {
      id: uid('act'),
      sampleId: `${f.sampleId ?? 'S'}-${String(n).padStart(2, '0')}`,
      date: localDate(),
      entries: f.lines.map((l) => ({ lineId: l.id })),
      createdAt: nowIso(),
      status: 'draft',
      recipe: recipeSnapshot(f),
    };
    save({ ...f, actuals: [...f.actuals, r] });
    const { [newKey]: carried, ...others } = unsavedRef.current;
    if (carried) keepUnsaved({ ...others, [r.id]: carried });
    setRecId(r.id);
    return r;
  };
  const setRecord = (id: string, p: Partial<ActualRecord>) => save({ ...f, actuals: updateActualRecord(f.actuals, id, p) });
  const setEntry = (lineId: string, change: Pick<ActualLineEntry, 'mass' | 'lot' | 'bottle'>) => {
    if (final) return;
    if (!rec) startedHere.current = true;
    const r = rec ?? newRecord();
    const base = rec ? f : { ...f, actuals: [...f.actuals, r] };
    const entries = basisF.lines.map((l) => {
      const e = r.entries.find((x) => x.lineId === l.id) ?? { lineId: l.id };
      return l.id === lineId ? { ...e, ...change } : e;
    });
    save({ ...base, actuals: updateActualRecord(base.actuals, r.id, { entries: [...entries, ...removedEntries(r.entries, basisF.lines)] }) });
  };

  const am = rec && ready ? actualMasses(basisF, rec, theo) : undefined;
  const actual = basisF.lines.map((_, i) => am?.deviations[i]?.actual);
  const sum = weighingSummary(theo, actual, tol);
  // The next material to weigh: first one without an actual amount (bench focus).
  const nextIdx = actual.findIndex((a) => a === undefined);
  const focusedOnce = useRef(false);
  useEffect(() => {
    if (focusedOnce.current || final || nextIdx < 0 || window.matchMedia('(max-width: 639px)').matches) return;
    focusedOnce.current = true;
    inputs.current[nextIdx]?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const cur = Math.min(chosen, basisF.lines.length - 1);
  useEffect(() => {
    setTyping(undefined);
    if (!focusNext.current) return;
    focusNext.current = false;
    inputs.current[cur]?.focus();
  }, [cur]);
  const goTo = (i: number) => {
    focusNext.current = !final;
    setChosen(i);
    if (i === cur) inputs.current[i]?.focus();
  };
  if (!ready || !basisF.lines.length)
    return (
      <div className="msg msg-info mt-4" role="status">
        The recipe is not complete yet, so there is nothing to weigh. Finish it in the Recipe tab (every amount must be determined).
      </div>
    );
  const actualAnalysis = sum.complete && rec && am && !am.missing.length ? analyzeMasses(formulationWithActualStocks(basisF, rec), am.masses) : undefined;
  const totalActual = actual.reduce<number>((s, a) => s + (a ?? 0), 0);
  const totalTarget = theo.reduce((s, m) => s + m, 0);
  const lineName = (i: number) => basisF.lines[i].chemical.abbreviation || basisF.lines[i].chemical.name;

  const finalize = (withNote?: string) => {
    if (!rec || Object.keys(shownUnsaved(unsavedRef.current[rec.id], basisF.lines)).length) return;
    // A record from before recipe snapshots gets one now: later recipe edits must not reinterpret what was reviewed.
    setRecord(rec.id, { status: 'final', finalizedAt: nowIso(), tolerancePct: tol, deviationNote: withNote || undefined, recipe: rec.recipe ?? recipeSnapshot(f) });
    setReview(false);
  };

  const openDetails = (selector: string) => {
    if (details.current) details.current.open = true;
    details.current?.querySelector<HTMLElement>(selector)?.focus();
  };
  const tolerancePending = unsaved.tolerance !== undefined;
  const anyPending = pending.some(Boolean) || tolerancePending;
  const removed = (rec ? removedMaterials(f, rec) : []).map((e) => `${e.name ? `${e.name} ` : ''}${e.mass !== undefined ? `${fromBase(e.mass, unit).toFixed(dec)} ${unit}` : `${e.volume} mL`}`);
  /** Amounts saved by earlier versions can be too large to add up; that is said, not shown as "Infinity". */
  const fixed = (v: number, digits: number, sign = false) => (Number.isFinite(v) ? `${sign && v >= 0 ? '+' : ''}${v.toFixed(digits)}` : 'too large');

  return (
    <div className="weigh-view space-y-4 pt-3">
      <div className="weigh-record-controls flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
        <label className="flex items-center gap-1.5">
          Record
          <select className="field w-auto" value={recId ?? ''} onChange={(e) => (e.target.value === '+' ? newRecord() : setRecId(e.target.value || undefined))} aria-label="Lab record">
            {!rec && <option value="">new (starts on first entry)</option>}
            {f.actuals.map((a) => (
              <option key={a.id} value={a.id}>
                {a.sampleId} · {a.date}
                {a.status === 'final' ? ' · finalized' : ''}
              </option>
            ))}
            <option value="+">+ New record</option>
          </select>
        </label>
        {rec && (
          <label className="flex items-center gap-1.5">
            Sample
            <input className="field w-36" defaultValue={rec.sampleId} key={rec.id} disabled={final} onBlur={(e) => e.target.value.trim() && setRecord(rec.id, { sampleId: e.target.value.trim() })} aria-label="Sample ID of this record" />
          </label>
        )}
        <div className="flex flex-wrap items-center gap-1.5" title="A weighed amount counts as within tolerance when |actual − target| ≤ tolerance × target">
          Tolerance ±
          <ReadingInput
            ref={toleranceInput}
            key={recKey}
            className="field w-16 text-right"
            readOnly={final}
            ariaLabel="Tolerance in percent"
            unit="%"
            suffix="%"
            value={tol}
            problemWith={toleranceProblem}
            unsaved={unsaved.tolerance}
            onUnsaved={(t) => setUnsaved('tolerance', t)}
            onCommit={(v) => {
              setSettings({ weighTolerancePct: v });
              if (rec) setRecord(rec.id, { tolerancePct: v });
            }}
          />
        </div>
        {rec?.recipe && <span className="text-xs text-slate-500">Targets from the recipe as of {rec.recipe.capturedAt.slice(0, 16).replace('T', ' ')}</span>}
        {checks.length > 0 && (
          <span className="text-xs text-amber-900" role="note" data-weigh-assumptions>
            <AlertTriangle size={13} className="mr-1 inline" aria-hidden />
            {checks.map((c) => (c.unstated === 'purity' ? `Purity of ${c.lineIds.length === 1 ? '1 material' : `${c.lineIds.length} materials`} not stated, 100 % assumed.` : c.text)).join(' ')}{' '}
            {!final && (
              <button className="font-medium underline" onClick={() => onReviewInput(checks[0].lineIds[0])} title={rec ? 'This record keeps its targets; a change applies to a new record' : undefined}>
                Review
              </button>
            )}
          </span>
        )}
      </div>

      {changed && (
        <div className="msg msg-info" role="note">
          The recipe was edited after this record was started. This record keeps the targets and material properties it was weighed against.{' '}
          <button className="font-medium underline" onClick={newRecord}>
            Start a new record for the current recipe
          </button>
        </div>
      )}

      {rec && targetsNotFrozen(rec) && (
        <div className="msg msg-warn" role="note" data-targets-not-frozen>
          This record was finalized before recipes were kept with records. Its targets and deviations are calculated from the recipe as it is now, not as it was when weighed. The weighed amounts are unchanged.
        </div>
      )}

      {/* Summary: completion and acceptance are separate */}
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2" data-weigh-summary>
        <div className="min-w-[14rem] flex-1">
          <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={sum.total} aria-valuenow={sum.weighed} aria-label="Materials weighed">
            <div className="h-full bg-[var(--color-sage)] transition-all" style={{ width: `${(100 * sum.weighed) / Math.max(1, sum.total)}%` }} />
          </div>
        </div>
        <div className="text-sm">
          <span className="font-semibold text-slate-900">{sum.weighed}</span> of {sum.total} weighed
        </div>
        <div className={`text-sm ${sum.weighed && sum.within < sum.weighed ? 'text-amber-800' : 'text-slate-700'}`}>
          <span className="font-semibold">{sum.within}</span> of {sum.weighed} within ±{tol} %
        </div>
        {anyPending && (
          <div className="text-sm font-medium text-red-800">
            {pending.filter(Boolean).length + +tolerancePending} not saved
          </div>
        )}
        <div className="segmented" role="group" aria-label="Weighing layout">
          <button aria-pressed={single} onClick={() => showSingle(true)}>One at a time</button>
          <button aria-pressed={!single} onClick={() => showSingle(false)}>Whole table</button>
        </div>
        {final && (
          <span className="flex items-center gap-1 text-sm font-medium text-slate-700">
            <Lock size={14} /> Finalized {rec?.finalizedAt?.slice(0, 10)}
          </span>
        )}
      </div>

      {single && basisF.lines.length > 0 && (() => {
        const l = basisF.lines[cur];
        const c = l.chemical;
        const entry = rec?.entries.find((x) => x.lineId === l.id);
        const target = theo[cur];
        const show = (g: number) => fromBase(g, unit).toFixed(dec);
        const a = actual[cur];
        const draft = typing === undefined ? undefined : parseReading(typing);
        const reading = draft ? (draft.ok && draft.value !== undefined ? toBase(draft.value, unit) : undefined) : a;
        const verdict = reading === undefined || pending[cur] ? undefined : weighingSummary([target], [reading], tol).outOfTolerance.length === 0;
        const off = reading === undefined ? 0 : reading - target;
        const lib = db.library.find((x) => x.id === l.libraryId);
        const lot = c.lot ?? lib?.lot;
        const today = localDate();
        const bottles = lib ? usableBottles(lib) : [];
        const choices = bottles.length ? bottles.map((b) => ({ key: b.id, lot, bottle: b.label as string | undefined, text: `${lot ? `Lot ${lot}, ` : ''}${b.label}`, late: pastUseBy(b, today) ? b.useBy : undefined })) : lot ? [{ key: 'lot', lot, bottle: undefined as string | undefined, text: `Lot ${lot}`, late: undefined }] : [];
        const picked = choices.find((x) => entry?.lot === x.lot && entry?.bottle === x.bottle && (x.lot || x.bottle));
        const other = !choices.length || otherLot === l.id || (!!entry?.lot && !picked);
        const last = cur === basisF.lines.length - 1;
        return (
          <div className="weigh-one" data-weigh-one>
            <div className="weigh-focus">
              <p className="text-[15px] text-slate-600">Material {cur + 1} of {basisF.lines.length}{rec ? `. Record ${rec.sampleId}` : ''}, tolerance ±{tol} %</p>
              <h2>{c.abbreviation || c.name}</h2>
              {c.abbreviation && <p className="text-slate-600">{c.name}</p>}
              <div className="weigh-numbers">
                <div>
                  <div className="text-sm text-slate-600">Weigh</div>
                  <div className="weigh-target num" data-weigh-target>{show(target)} {unit}</div>
                  <div className="num text-sm text-slate-600">{show(target * (1 - tol / 100))} to {show(target * (1 + tol / 100))} {unit} is within tolerance</div>
                </div>
                <div>
                  <div className="mb-1 text-sm text-slate-600">Balance reads ({unit})</div>
                  <ReadingInput
                    ref={(el) => {
                      inputs.current[cur] = el;
                    }}
                    key={l.id}
                    className="weigh-reading field num"
                    readOnly={final}
                    ariaLabel={`Actual mass of ${c.name} in ${unit}`}
                    unit={unit}
                    value={a !== undefined ? fromBase(a, unit) : undefined}
                    problemWith={(v) => storable(v, (x) => toBase(x, unit))}
                    unsaved={unsaved[`table:${l.id}`]}
                    onUnsaved={(t) => setUnsaved(`table:${l.id}`, t)}
                    onText={setTyping}
                    onCommit={(v) => setEntry(l.id, { mass: v === undefined ? undefined : toBase(v, unit) })}
                    onNext={last ? undefined : () => goTo(cur + 1)}
                  />
                </div>
              </div>
              <p className={`weigh-verdict ${pending[cur] ? 'tag-warn' : verdict === undefined ? 'tag-none' : verdict ? 'tag-ok' : 'tag-warn'}`} role="status" data-weigh-verdict>
                {pending[cur] ? 'This reading is not saved' : verdict === undefined ? 'Waiting for a reading' : `${verdict ? 'Within tolerance' : 'Outside tolerance'}, ${off >= 0 ? '+' : ''}${fromBase(off, unit).toFixed(dec)} ${unit}${target > 0 && Number.isFinite(off) ? ` (${off >= 0 ? '+' : ''}${((100 * off) / target).toFixed(2)} %)` : ''}`}
              </p>
              <fieldset disabled={final} className="mt-5 min-w-0" data-bottle-choice>
                <legend className="mb-2 text-sm text-slate-600">Bottle in your hand{picked || entry?.lot ? '' : ' (not recorded yet)'}</legend>
                <div className="flex flex-wrap items-start gap-2.5">
                  {choices.map((x, i) => (
                    <label key={x.key} className="weigh-bottle">
                      <input type="radio" name={`bottle-${l.id}`} checked={picked === x && otherLot !== l.id} onChange={() => { setOtherLot(undefined); setEntry(l.id, { lot: x.lot, bottle: x.bottle }); }} />
                      <span>{x.text}{i === 0 && c.lot ? ' (planned)' : ''}{x.late && <small className="block text-[#7a4a0c]">Past its use-by date, {x.late}</small>}</span>
                    </label>
                  ))}
                  {choices.length > 0 && (
                    <label className="weigh-bottle">
                      <input type="radio" name={`bottle-${l.id}`} checked={other} onChange={() => setOtherLot(l.id)} /> Other lot
                    </label>
                  )}
                  {other && (
                    <label className="flex min-h-11 items-center gap-2 text-sm text-slate-600">
                      Lot used
                      <TextField className="field w-40" ariaLabel={`Lot used of ${c.name}`} placeholder="not recorded" value={picked ? undefined : entry?.lot} onCommit={(v) => { setEntry(l.id, { lot: v.trim() || undefined, bottle: undefined }); setOtherLot(undefined); }} />
                    </label>
                  )}
                </div>
                {entry?.lot && c.lot && entry.lot !== c.lot && <p className="mt-2 text-sm text-amber-900">Not the planned lot: purity and other values are still those of lot {c.lot}.</p>}
              </fieldset>
              <div className="mt-6 flex flex-wrap gap-3">
                {!final && <button type="button" className="btn-primary weigh-go" onClick={() => { if (unsavedRef.current[recKey]?.[`table:${l.id}`] === undefined) (last ? inputs.current[cur]?.blur() : goTo(cur + 1)); }}>{last ? 'Save' : `Save and go to ${lineName(cur + 1)}`}</button>}
                {final && !last && <button type="button" className="btn weigh-go" onClick={() => goTo(cur + 1)}>Next: {lineName(cur + 1)}</button>}
                {cur > 0 && <button type="button" className="btn weigh-go" onClick={() => goTo(cur - 1)}>Back to {lineName(cur - 1)}</button>}
              </div>
            </div>
            <div className="weigh-list" data-weigh-list>
              <h3>This record</h3>
              <ul>
                {basisF.lines.map((x, i) => {
                  const e = rec?.entries.find((y) => y.lineId === x.id);
                  const done = actual[i];
                  const state = pending[i] ? ['Not saved', 'warn'] : done === undefined ? (i === cur ? ['Now', 'info'] : ['To do', 'none']) : sum.outOfTolerance.includes(i) ? ['Outside', 'warn'] : ['Within', 'ok'];
                  return (
                    <li key={x.id}>
                      <button type="button" aria-current={i === cur ? 'step' : undefined} onClick={() => goTo(i)} data-weigh-step>
                        <span className="min-w-0 flex-1">
                          <b>{lineName(i)}</b>
                          <small>{e?.lot || e?.bottle ? [e.lot && `Lot ${e.lot}`, e.bottle].filter(Boolean).join(', ') : `Target ${show(theo[i])} ${unit}`}</small>
                        </span>
                        <span className="num font-semibold">{done === undefined ? '' : `${show(done)} ${unit}`}</span>
                        <span className={`tag tag-${state[1]}`}>{state[0]}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="num flex justify-between gap-3 px-4 py-3 text-sm"><span>Total weighed</span><b>{fixed(fromBase(totalActual, unit), dec)} of {fromBase(totalTarget, unit).toFixed(dec)} {unit}</b></p>
              {rec && <div className="px-4 pb-4"><button type="button" className="btn w-full justify-center" onClick={() => { openDetails('summary'); details.current?.scrollIntoView({ block: 'start' }); }}>Record details</button></div>}
            </div>
          </div>
        );
      })()}

      {!single && <div className="weigh-table-wrap relative overflow-x-auto">
        <table className="weigh-table w-full text-[16px]">
          <thead className="text-left text-xs font-medium text-slate-500">
            <tr>
              <th className="w-9 py-2">
                <span className="sr-only">Status</span>
              </th>
              <th className="py-2">Material</th>
              <th className="py-2 text-right">Target ({unit})</th>
              <th className="py-2 pl-6">Actual ({unit})</th>
              <th className="py-2 text-right">Deviation ({unit})</th>
              <th className="py-2 text-right">Deviation (%)</th>
              <th className="py-2 pl-4">Tolerance</th>
            </tr>
          </thead>
          <tbody>
            {basisF.lines.map((l, i) => {
              const d = am?.deviations[i];
              const a = d?.actual;
              const ok = a === undefined ? undefined : !sum.outOfTolerance.includes(i);
              const isNext = !final && i === nextIdx;
              const notSaved = pending[i];
              const c = l.chemical;
              const lotUsed = rec?.entries.find((x) => x.lineId === l.id)?.lot;
              const bottleUsed = rec?.entries.find((x) => x.lineId === l.id)?.bottle;
              return (
                <tr key={l.id} className={`border-t border-slate-100 transition-colors ${isNext ? 'bg-teal-50/70 shadow-[inset_3px_0_0_var(--color-primary)]' : ''}`} data-next={isNext ? '1' : undefined} aria-current={isNext ? 'step' : undefined}>
                  <td className="weigh-cell-status py-1.5">
                    {notSaved ? <XCircle size={20} className="text-red-700" aria-label="reading not saved" /> : a === undefined ? <Circle size={20} className="text-slate-300" aria-label="not weighed" /> : ok ? <CheckCircle2 size={20} className="text-emerald-600" aria-label="within tolerance" /> : <AlertTriangle size={20} className="text-amber-600" aria-label="outside tolerance" />}
                  </td>
                  <td className="weigh-cell-material py-1.5">
                    <div className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                      {l.chemical.abbreviation || l.chemical.name}
                      {isNext && <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">Next</span>}
                    </div>
                    {l.chemical.abbreviation && <div className="text-xs text-slate-500">{l.chemical.name}</div>}
                    {(isNext || c.lot || c.supplier) && (
                      <div className="text-xs text-slate-600" data-planned-lot>
                        Planned: {c.lot ? `lot ${c.lot}` : 'lot unknown'} · {c.supplier || 'supplier unknown'}
                      </div>
                    )}
                    {(isNext || lotUsed || bottleUsed) && (
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600" data-actual-lot>
                        {isNext ? (
                          <>
                            <label className="flex items-center gap-1">
                              Lot used
                              <TextField className="field-sm w-32" ariaLabel={`Lot used of ${c.name}`} placeholder="not recorded" value={lotUsed} onCommit={(v) => setEntry(l.id, { lot: v.trim() || undefined, bottle: undefined })} />
                            </label>
                            {c.lot && !lotUsed && (
                              <button type="button" className="text-teal-800 underline" onClick={() => setEntry(l.id, { lot: c.lot, bottle: undefined })}>
                                Same as planned
                              </button>
                            )}
                          </>
                        ) : (
                          <span className="break-all">Lot used: {[lotUsed, bottleUsed].filter(Boolean).join(', ')}</span>
                        )}
                        {lotUsed && c.lot && lotUsed !== c.lot && <span className="text-amber-900">Not the planned lot: purity and other values are still those of lot {c.lot}.</span>}
                      </div>
                    )}
                  </td>
                  <td data-mobile-label={`Target (${unit})`} className={`weigh-cell-target num py-1.5 text-right font-semibold ${isNext ? 'text-[20px] text-slate-900' : ''}`}>{fromBase(theo[i], unit).toFixed(dec)}</td>
                  <td data-mobile-label={`Actual (${unit})`} className="weigh-cell-actual py-1.5 pl-6">
                    <ReadingInput
                      ref={(el) => {
                        inputs.current[i] = el;
                      }}
                      key={l.id}
                      className="weigh-actual-input field num h-11 w-44 text-right text-[18px]"
                      readOnly={final}
                      ariaLabel={`Actual mass of ${l.chemical.name} in ${unit}`}
                      unit={unit}
                      value={a !== undefined ? fromBase(a, unit) : undefined}
                      problemWith={(v) => storable(v, (x) => toBase(x, unit))}
                      unsaved={unsaved[`table:${l.id}`]}
                      onUnsaved={(t) => setUnsaved(`table:${l.id}`, t)}
                      onCommit={(v) => setEntry(l.id, { mass: v === undefined ? undefined : toBase(v, unit) })}
                      onNext={inputs.current[i + 1] || i + 1 < basisF.lines.length ? () => inputs.current[i + 1]?.focus() : undefined}
                    />
                  </td>
                  <td data-mobile-label={`Deviation (${unit})`} className={`weigh-cell-abs num py-1.5 text-right ${ok === false ? 'text-amber-800' : 'text-slate-600'}`}>{!notSaved && d?.abs !== undefined ? `${d.abs >= 0 ? '+' : ''}${fromBase(d.abs, unit).toFixed(dec)}` : ''}</td>
                  <td data-mobile-label="Deviation (%)" className={`weigh-cell-rel num py-1.5 text-right ${ok === false ? 'font-semibold text-amber-800' : 'text-slate-600'}`}>{!notSaved && d?.rel !== undefined ? fixed(d.rel * 100, 2, true) : ''}</td>
                  <td className={`weigh-cell-tolerance py-1.5 pl-4 text-sm ${ok === false ? 'text-amber-800' : 'text-slate-600'}`}>{notSaved ? <span className="text-red-800">not saved</span> : ok === undefined ? '' : ok ? 'within' : 'outside'}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="weigh-total border-t-2 border-slate-200 font-semibold">
              <td />
              <td className="py-2">Total</td>
              <td data-mobile-label={`Target (${unit})`} className="num py-2 text-right">{fromBase(totalTarget, unit).toFixed(dec)}</td>
              <td data-mobile-label={`Actual (${unit})`} className="num py-2 pl-6">{sum.weighed ? fixed(fromBase(totalActual, unit), dec) : ''}</td>
              <td data-mobile-label={`Deviation (${unit})`} className="num py-2 text-right text-slate-600">{sum.complete && !anyPending ? fixed(fromBase(totalActual - totalTarget, unit), dec, true) : ''}</td>
              <td data-mobile-label="Deviation (%)" className="num py-2 text-right text-slate-600">{sum.complete && !anyPending && totalTarget > 0 ? fixed((100 * (totalActual - totalTarget)) / totalTarget, 2, true) : ''}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>}

      {removed.length > 0 && (
        <p className="text-sm text-slate-600" data-removed-readings>
          Also kept in this record, for material no longer in the recipe: <span className="num">{removed.join(', ')}</span>. Not included in the total.
        </p>
      )}

      {/* Actual ratios */}
      {actualAnalysis && !anyPending && (
        <div className="text-sm text-slate-700" data-actual-ratios>
          {basisF.reactions.map((r) => {
            const a = actualAnalysis.evaluation.reactions[r.id];
            const t = basisRes.evaluation?.reactions[r.id];
            if (a?.ratio === undefined) return null;
            return (
              <div key={r.id}>
                {basisF.reactions.length > 1 ? `${r.name}: ` : ''}
                {a.ratioName} from the actual amounts <b className="num">{formatSig(a.ratio, 5)}</b> (recipe {t?.ratio !== undefined ? formatSig(t.ratio, 5) : '—'})
              </div>
            );
          })}
        </div>
      )}

      {/* Completion / review / finalize */}
      {!final && !sum.complete && <p className="text-sm text-slate-500">Enter moves to the next material. Values are saved as you go{rec ? ` in record ${rec.sampleId}` : ''}.</p>}
      {anyPending && (
        <div className="msg msg-error flex flex-wrap items-center justify-between gap-3" role="status" data-unsaved-summary>
          <span>
            Not saved: {[...basisF.lines.map((_, i) => i).filter((i) => pending[i]).map(lineName), ...(tolerancePending ? ['tolerance'] : [])].join(', ')}. Correct what is marked or keep the saved value. The record cannot be finalized before that.
          </span>
          <button
            className="btn"
            onClick={() => {
              const i = basisF.lines.findIndex((l) => unsaved[`table:${l.id}`] !== undefined);
              if (i >= 0) single ? goTo(i) : inputs.current[i]?.focus();
              else if (!pending.some(Boolean)) toleranceInput.current?.focus();
              else openDetails('[aria-invalid="true"]');
            }}
          >
            Go to the reading
          </button>
        </div>
      )}
      {!final && !anyPending && sum.complete && sum.accepted && (
        <div className="msg msg-ok flex flex-wrap items-center justify-between gap-3" role="status">
          <span>All {sum.total} materials weighed, all within ±{tol} %.</span>
          <button className="btn-primary" onClick={() => finalize()}>
            Finalize record
          </button>
        </div>
      )}
      {!final && !anyPending && sum.complete && !sum.accepted && !review && (
        <div className="msg msg-warn flex flex-wrap items-center justify-between gap-3" role="status">
          <span>
            All {sum.total} materials weighed, but {sum.outOfTolerance.length} {sum.outOfTolerance.length > 1 ? 'are' : 'is'} outside ±{tol} %: {sum.outOfTolerance.map(lineName).join(', ')}. Correct the amounts, or review and keep the deviations.
          </span>
          <button className="btn" onClick={() => setReview(true)}>
            Review deviations…
          </button>
        </div>
      )}
      {!final && !anyPending && review && (
        <div className="panel space-y-3 p-4" role="group" aria-label="Review deviations before finalizing">
          <h2 className="section-title">Review before finalizing</h2>
          <ul className="space-y-1 text-sm">
            {sum.outOfTolerance.map((i) => {
              const d = am!.deviations[i];
              return (
                <li key={i} className="text-amber-900">
                  {lineName(i)}: target {fromBase(theo[i], unit).toFixed(dec)} {unit}, weighed {fromBase(d.actual!, unit).toFixed(dec)} {unit} ({d.rel !== undefined ? `${fixed(d.rel * 100, 2, true)} %` : '—'})
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-slate-600">Finalizing keeps the recorded amounts as weighed. The recipe is not changed. Results from the actual amounts are in Record details below.</p>
          <label className="label" htmlFor="dev-note">
            Reason (optional, e.g. intentional deviation, balance limit)
          </label>
          <input id="dev-note" className="field" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <button className="btn-primary" onClick={() => finalize(note.trim())}>
              Finalize with these deviations
            </button>
            <button className="btn" onClick={() => setReview(false)}>
              Back to weighing
            </button>
          </div>
        </div>
      )}
      {final && rec && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
          <span>
            Finalized with tolerance ±{rec.tolerancePct ?? tol} %{rec.deviationNote ? ` — note: ${rec.deviationNote}` : ''}.
          </span>
          <button className="btn-ghost" onClick={() => setRecord(rec.id, { status: 'draft', finalizedAt: undefined })}>
            <RotateCcw size={14} /> Reopen for correction
          </button>
          <button className="btn" onClick={newRecord}>
            <Plus size={14} /> New record
          </button>
        </div>
      )}

      {rec && (
        <details ref={details} className="border-t border-slate-200 pt-3">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">Record details and results from the actual amounts</summary>
          <div className="mt-3">
            <ActualTab f={f} res={res} set={(p) => save({ ...f, ...p })} recId={rec.id} embedded unsaved={unsaved} onUnsaved={setUnsaved} />
          </div>
        </details>
      )}
    </div>
  );
}
