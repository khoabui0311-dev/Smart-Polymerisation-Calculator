/**
 * "How much do you want to prepare?" — the one place in the recipe settings for the size of the batch.
 *
 * A batch size is a mass on a stated basis. The two common ones are different quantities and stay separate targets:
 *  - total: everything that is weighed, solvent, catalysts and additives included;
 *  - reactive components: only the materials with a reactive role; everything else comes on top.
 * One, both or neither can be set. With neither, the size follows from the entered amounts and a new value scales them.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { Basis, Formulation } from '../../engine/types';
import { C, calculate, fromBase, toBase, type CalculationResult } from '../../engine';
import { useStore } from '../store';
import { targetInfo } from '../friendly';
import { isBatchTarget, rescaleNotice, rescaleTo } from '../rescale';
import { NumberField } from './ui';

export const BATCH_BASES: { id: Basis; label: string; title: string }[] = [
  { id: 'total', label: 'in total (whole batch)', title: 'Total batch mass: everything weighed, solvent, catalysts and additives included' },
  { id: 'reactive', label: 'of reactive components', title: 'Reactive mass: materials taking part in a reaction (monomers, crosslinkers, hardeners). Solvent, catalysts and additives come on top' },
  { id: 'solids', label: 'of dry solids', title: 'Dry matrix / other retained precursor mass: excludes removed solvent and explicitly designated retained liquid' },
  { id: 'resin', label: 'of resin / rubber', title: 'Resin / rubber mass: the phr basis' },
  { id: 'retained', label: 'of final dry material', title: 'Retained dry mass: solids after removal of reaction byproducts (e.g. water, alcohol)' },
];
const SOLVENT = { id: 'solvent' as Basis, label: 'of solvent', title: 'Solvent and other volatiles' };
const UNITS = ['mg', 'g', 'kg'];

export const basisLabel = (f: Formulation, b: Basis) => {
  const gel = f.lines.some((l) => l.processingFate === 'retained_liquid');
  if (gel && b === 'retained') return 'of final material (including retained liquid)';
  if (gel && b === 'solids') return 'of matrix precursors (excluding retained liquid)';
  return [...BATCH_BASES, SOLVENT].find((x) => x.id === b)!.label;
};

/** Ask the section for an input on this basis (n makes each request new). */
export interface BatchRequest {
  basis: Basis;
  n: number;
}

export function BatchTargets({ f, res, apply, conflictIds, onNotice, request }: { f: Formulation; res: CalculationResult; apply: (f: Formulation) => void; conflictIds: string[]; onNotice: (s: string) => void; request?: BatchRequest }) {
  const { db } = useStore();
  const massUnit = db.settings.massUnit === 'auto' ? 'g' : db.settings.massUnit;
  const dec = massUnit === 'mg' ? Math.max(db.settings.massDecimals - 3, 1) : massUnit === 'kg' ? db.settings.massDecimals + 3 : db.settings.massDecimals;
  const targets = f.constraints.filter(isBatchTarget);
  const solved = res.solve.status === 'solved';
  const on = (b: Basis) => {
    const v = solved ? res.evaluation?.totals[b] : undefined;
    return v !== undefined && Number.isFinite(v) ? v : undefined;
  };
  const show = (g: number) => `${fromBase(g, massUnit).toFixed(dec)} ${massUnit}`;
  const [basis, setBasis] = useState<Basis>('total'); // of the input shown when no batch target is set
  const [draft, setDraft] = useState<Basis>(); // an additional target, stored only once a mass is typed
  const [change, setChange] = useState<{ id: string; basis: Basis }>(); // a new basis for a set target: ask what stays
  const box = useRef<HTMLDivElement>(null);
  const isSet = (b: Basis) => targets.some((c) => c.target.basis === b);
  const target = change && targets.find((c) => c.id === change.id);

  useEffect(() => {
    if (!request) return;
    if (!targets.length) setBasis(request.basis);
    else if (!isSet(request.basis)) setDraft(request.basis);
    const t = setTimeout(() => {
      const el = box.current?.querySelector<HTMLInputElement>(`[data-batch-input="${request.basis}"] input`);
      el?.scrollIntoView({ block: 'nearest' });
      el?.focus();
    }, 30);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);
  // Undo or another edit can set or remove the target a question is about.
  useEffect(() => {
    if (draft && (isSet(draft) || !targets.length)) setDraft(undefined);
    if (change && !target) setChange(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f]);

  const replace = (id: string, p: { value?: number; displayUnit?: string; target?: { type: 'basis'; basis: Basis } }) => apply({ ...f, constraints: f.constraints.map((x) => (x.id === id ? { ...x, ...p } as typeof x : x)) });
  const remove = (id: string) => apply({ ...f, constraints: f.constraints.filter((x) => x.id !== id) });
  const setMass = (b: Basis, v: number | undefined, unit: string) => {
    if (v === undefined) return;
    if (targets.length) {
      if (!(v > 0)) return onNotice('Enter a batch size greater than zero.');
      apply({ ...f, constraints: [...f.constraints, C.batch(b, toBase(v, unit), unit)] });
      return;
    }
    const r = rescaleTo(f, b, toBase(v, unit), unit);
    if (!r.ok) return onNotice(r.reason);
    apply(r.f);
    onNotice(rescaleNotice(r, `${v} ${unit} ${basisLabel(f, b)}`));
  };
  const options = (current: Basis) => [...BATCH_BASES, ...(current === 'solvent' ? [SOLVENT] : [])].map((b) => (
    <option key={b.id} value={b.id} title={b.title} disabled={b.id !== current && isSet(b.id)}>
      {basisLabel(f, b.id)}{b.id !== current && isSet(b.id) ? ' (already set)' : ''}
    </option>
  ));
  const chooseBasis = (id: string, b: Basis) => {
    const c = targets.find((x) => x.id === id)!;
    if (b === c.target.basis) return setChange(undefined);
    const now = on(b);
    // Without amounts, or when both masses are the same, there is nothing to choose between.
    if (now === undefined || !(now > 0) || Math.abs(now - c.value) <= 1e-9 * Math.max(now, c.value)) {
      setChange(undefined);
      return replace(id, { target: { type: 'basis', basis: b } });
    }
    setChange({ id, basis: b });
  };

  const selectClass = 'min-w-0 max-w-full rounded-md border-0 bg-transparent py-1 text-sm text-slate-700 hover:bg-slate-100';
  const row = 'group flex min-h-9 min-w-0 flex-wrap items-center gap-x-2';
  const others = (['total', 'reactive'] as const).filter((b) => (targets.length ? !isSet(b) : b !== basis) && (on(b) ?? 0) > 0);

  return (
    <div ref={box} className="space-y-1" data-batch-targets>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        {targets.map((c) => {
          const t = targetInfo(c, f);
          const unit = t.unit ?? 'g';
          const b = change?.id === c.id ? change.basis : c.target.basis;
          return (
            <div key={c.id} data-target-row data-batch-input={c.target.basis} className={`${row} ${conflictIds.includes(c.id) ? 'rounded-md bg-red-50 px-2' : ''}`}>
              <span className="text-sm font-medium text-slate-700">Prepare</span>
              <NumberField className="field w-24 text-right" value={t.value} min={0} ariaLabel={t.label} onCommit={(v) => v !== undefined && replace(c.id, { value: toBase(v, unit) })} />
              <select className={selectClass} value={unit} aria-label="Unit" onChange={(e) => replace(c.id, { value: toBase(t.value ?? 0, e.target.value), displayUnit: e.target.value })}>
                {UNITS.map((u) => <option key={u}>{u}</option>)}
              </select>
              <select className={selectClass} value={b} aria-label="Basis of the batch target" title={BATCH_BASES.find((x) => x.id === b)?.title} onChange={(e) => chooseBasis(c.id, e.target.value as Basis)}>
                {options(c.target.basis)}
              </select>
              <button className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-red-700" onClick={() => remove(c.id)} aria-label={`Remove ${t.label}`} title="Remove target">
                <X size={15} />
              </button>
            </div>
          );
        })}
        {!targets.length && (
          <div className={row} data-batch-input={basis}>
            <span className="text-sm font-medium text-slate-700">Prepare</span>
            <NumberField className="field w-24 text-right" ariaLabel={`Batch mass (${massUnit})`} value={on(basis) === undefined ? undefined : fromBase(on(basis)!, massUnit)} displayDecimals={dec} min={0} placeholder="mass" onCommit={(v) => setMass(basis, v, massUnit)} />
            <span className="text-sm text-slate-600">{massUnit}</span>
            <select className={selectClass} value={basis} aria-label="Basis of the batch mass" title={BATCH_BASES.find((x) => x.id === basis)?.title} onChange={(e) => setBasis(e.target.value as Basis)}>
              {options(basis)}
            </select>
          </div>
        )}
        {draft && targets.length > 0 && !isSet(draft) && (
          <div className={row} data-batch-input={draft} data-batch-draft>
            <span className="text-sm font-medium text-slate-700">Prepare</span>
            <NumberField className="field w-24 text-right" ariaLabel={`Batch mass ${basisLabel(f, draft)}`} value={undefined} min={0} placeholder="mass" onCommit={(v) => setMass(draft, v, massUnit)} />
            <span className="text-sm text-slate-700">{massUnit} {basisLabel(f, draft)}</span>
            <button className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={() => setDraft(undefined)} aria-label="Do not add this batch target" title="Do not add">
              <X size={15} />
            </button>
          </div>
        )}
        {solved && (
          <span className="text-xs text-slate-600" data-batch-derived>
            {others.map((b) => (b === 'total' ? `Total to weigh ${show(on(b)!)} (everything, solvent included)` : `Reactive components ${show(on(b)!)}`)).join(' · ')}
            {!targets.length && `${others.length ? ' · ' : ''}Set by the amounts you entered; a new value scales them`}
          </span>
        )}
      </div>
      {change && target && (
        <div className="msg msg-info flex-wrap items-center" role="group" aria-label="Change what the batch mass refers to" data-batch-change>
          <span>{targetInfo(target, f).text}. What should stay the same?</span>
          <button className="btn !py-0.5" onClick={() => (setChange(undefined), replace(target.id, { value: on(change.basis)!, target: { type: 'basis', basis: change.basis } }))}>
            The recipe: {show(on(change.basis)!)} {basisLabel(f, change.basis)}
          </button>
          <button className="btn !py-0.5" onClick={() => (setChange(undefined), replace(target.id, { target: { type: 'basis', basis: change.basis } }))}>
            The number: {show(target.value)} {basisLabel(f, change.basis)} (now {show(on(change.basis)!)})
          </button>
          <button className="btn-ghost" onClick={() => setChange(undefined)}>Cancel</button>
        </div>
      )}
      <BatchConflict f={f} res={res} apply={apply} conflictIds={conflictIds} show={show} />
    </div>
  );
}

/** Two batch sizes that cannot both hold: why, and what each way out gives. Nothing is removed without a click. */
function BatchConflict({ f, res, apply, conflictIds, show }: { f: Formulation; res: CalculationResult; apply: (f: Formulation) => void; conflictIds: string[]; show: (g: number) => string }) {
  const status = res.solve.status;
  const ways = useMemo(() => {
    if (status !== 'contradictory' && status !== 'impossible') return [];
    const both = f.constraints.filter(isBatchTarget).filter((c) => status === 'impossible' || conflictIds.includes(c.id));
    if (both.length < 2) return [];
    return both.map((keep) => {
      const drop = both.filter((c) => c.id !== keep.id);
      const g = { ...f, constraints: f.constraints.filter((c) => !drop.some((d) => d.id === c.id)) };
      const r = calculate(g);
      const after = drop.map((d) => ({ basis: d.target.basis, mass: r.solve.status === 'solved' ? r.evaluation?.totals[d.target.basis] : undefined }));
      return { keep, drop, g, after, solved: r.solve.status === 'solved' };
    });
  }, [f, status, conflictIds]);
  if (!ways.length || (status === 'impossible' && !ways.some((w) => w.solved))) return null;
  return (
    <div className="msg msg-warn" role="group" aria-label="Batch sizes in conflict" data-batch-conflict>
      <AlertTriangle size={16} className="mt-0.5 shrink-0" />
      <div className="space-y-1.5">
        <p>
          {ways.map((w) => `“${targetInfo(w.keep, f).text}”`).join(' and ')} are separate quantities, and the other entries already fix how one follows from the other. Both are kept as you set them, but no recipe satisfies both. Keep one, or release another entry (for example the amount of solvent).
        </p>
        <div className="flex flex-wrap gap-1.5">
          {ways.map((w) => (
            <button key={w.keep.id} className="btn !px-2 !py-0.5 text-xs" onClick={() => apply(w.g)}>
              Keep {show(w.keep.value)} {basisLabel(f, w.keep.target.basis)}
              {w.after.map((a) => (a.mass !== undefined && Number.isFinite(a.mass) ? ` → ${show(a.mass)} ${basisLabel(f, a.basis)}` : '')).join('')}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
