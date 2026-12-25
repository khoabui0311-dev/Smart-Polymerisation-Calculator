import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Basis, Constraint, Formulation, Quantity, RatioConstraint, Selector } from '../../engine/types';
import { C, calculate, formatSig, describeConstraint, dimensionOf, groupRegistry, getReactionModel, unitsFor, toBase } from '../../engine';
import { BASIS_OPTIONS, SPEC_OPTIONS, buildSpec, changeUnit, defaultUnit, detectSpec, showsAmount, type SpecKind, type SpecParams } from '../specs';
import { Modal, NumberField, Hint } from './ui';
import { useStore } from '../store';
import { friendlyStatus } from '../friendly';
import { PhrReference, phrChange, phrReference } from './PhrReference';

const lname = (f: Formulation, id: string) => {
  const l = f.lines.find((x) => x.id === id);
  return l ? l.chemical.abbreviation || l.chemical.name : '?';
};

function SidePicker({ f, reactionId, side, onChange, allowAB }: { f: Formulation; reactionId?: string; side?: 'A' | 'B' | 'AB'; onChange: (r: string, s: 'A' | 'B' | 'AB') => void; allowAB?: boolean }) {
  const opts = f.reactions.flatMap((r) => {
    const m = getReactionModel(r.config);
    const o: { r: string; s: 'A' | 'B' | 'AB'; label: string }[] = [];
    const sfx = f.reactions.length > 1 ? ` — ${r.name}` : '';
    if (m.sideA) o.push({ r: r.id, s: 'A', label: `${m.sideA.label} groups${sfx}` });
    else if (m.polymerizable) o.push({ r: r.id, s: 'A', label: `Monomer C=C / ring groups${sfx}` });
    if (m.sideB) o.push({ r: r.id, s: 'B', label: `${m.sideB.label} groups${sfx}` });
    else if (m.mechanism === 'living') o.push({ r: r.id, s: 'B', label: `Initiating / control sites${sfx}` });
    if (allowAB && m.sideA && m.sideB) o.push({ r: r.id, s: 'AB', label: `All reactive groups${sfx}` });
    return o;
  });
  if (!opts.length) return <p className="text-xs text-amber-700">Select a reaction model first (left panel).</p>;
  const cur = `${reactionId ?? ''}|${side ?? ''}`;
  return (
    <select className="field" value={cur} onChange={(e) => {
      const [r, s] = e.target.value.split('|');
      onChange(r, s as 'A' | 'B' | 'AB');
    }}>
      <option value="|">— choose —</option>
      {opts.map((o) => (
        <option key={`${o.r}|${o.s}`} value={`${o.r}|${o.s}`}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function LinesMulti({ f, selected, exclude, onChange }: { f: Formulation; selected: string[]; exclude?: string; onChange: (ids: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {f.lines
        .filter((l) => l.id !== exclude)
        .map((l) => (
          <label key={l.id} className={`flex cursor-pointer items-center gap-1 rounded border px-2 py-0.5 text-sm ${selected.includes(l.id) ? 'border-teal-600 bg-teal-50' : 'border-slate-300'}`}>
            <input type="checkbox" checked={selected.includes(l.id)} onChange={(e) => onChange(e.target.checked ? [...selected, l.id] : selected.filter((x) => x !== l.id))} />
            {l.chemical.abbreviation || l.chemical.name}
          </label>
        ))}
    </div>
  );
}

/** What a percentage can be a share of. The three read alike in a recipe but give different amounts, so the choice is always visible, with its result. */
export interface ShareChoice {
  id: string;
  label: string;
  help: string;
  kind: 'molpct' | 'eqpct';
  params: Pick<SpecParams, 'setLineIds' | 'reactionId' | 'side'>;
  /** The materials of this set can be chosen. */
  pick?: boolean;
}

export function shareChoices(f: Formulation, lineId: string, p: SpecParams): ShareChoice[] {
  const co = calculate(f).solve.coefficients;
  const eqOn = (id: string, r: string, side: 'A' | 'B') => {
    const rx = co.find((c) => c.lineId === id)?.rx[r];
    return ((side === 'A' ? rx?.eqA ?? rx?.eqPoly : rx?.eqB) ?? 0) > 0;
  };
  const sides = f.reactions.flatMap((r) => {
    const m = getReactionModel(r.config);
    return (['A', 'B'] as const)
      .filter((side) => eqOn(lineId, r.id, side))
      .map((side) => ({ r, side, label: (side === 'A' ? m.sideA?.label ?? 'reactive' : m.sideB?.label ?? 'initiating') + (f.reactions.length > 1 ? ` (${r.name})` : '') }));
  });
  // A share that is already set on another side stays selectable, so that opening it does not change it.
  if (p.reactionId && p.side && p.side !== 'AB' && detectSpec(f, lineId).kind === 'eqpct' && !sides.some((x) => x.r.id === p.reactionId && x.side === p.side)) {
    const r = f.reactions.find((x) => x.id === p.reactionId);
    const m = r && getReactionModel(r.config);
    if (r) sides.push({ r, side: p.side, label: (p.side === 'A' ? m?.sideA?.label : m?.sideB?.label) ?? p.side });
  }
  const reacting = f.lines.filter((l) => f.reactions.some((r) => eqOn(l.id, r.id, 'A') || eqOn(l.id, r.id, 'B'))).map((l) => l.id);
  const like = f.lines.filter((l) => l.id !== lineId && sides.some((x) => eqOn(l.id, x.r.id, x.side))).map((l) => l.id);
  const all: ShareChoice[] = [
    { id: 'some', label: 'the moles of these materials', help: `${lname(f, lineId)} and the ones you tick, counted in moles of molecules.`, kind: 'molpct', params: { setLineIds: like }, pick: true },
    ...sides.map((x): ShareChoice => ({ id: `side-${x.r.id}-${x.side}`, label: `all ${x.label} groups`, help: 'Counted in groups that react, so a molecule with more groups counts for more.', kind: 'eqpct', params: { reactionId: x.r.id, side: x.side } })),
  ];
  if (reacting.length > 1 && reacting.includes(lineId)) all.push({ id: 'all', label: 'the moles of all reacting materials', help: reacting.map((id) => lname(f, id)).join(', ') + ', counted in moles of molecules.', kind: 'molpct', params: { setLineIds: reacting } });
  return all;
}

function ShareFields({ f, lineId, kind, p, field, onChange }: { f: Formulation; lineId: string; kind: SpecKind; p: SpecParams; field: ReactNode; onChange: (kind: 'molpct' | 'eqpct', p: Partial<SpecParams>) => void }) {
  const choices = useMemo(() => shareChoices(f, lineId, p), [f, lineId, p]);
  const others = (ids?: string[]) => (ids ?? []).filter((x) => x !== lineId).sort().join();
  const all = choices.find((c) => c.id === 'all');
  const [mode, setMode] = useState(() => {
    if (kind === 'eqpct') return choices.find((c) => c.kind === 'eqpct' && c.params.reactionId === p.reactionId && c.params.side === p.side)?.id ?? 'some';
    // Two reacting materials on opposite sides: the set of all is the same as the ticked ones.
    return p.setLineIds && all && others(p.setLineIds) === others(all.params.setLineIds) && others(p.setLineIds) !== others(choices[0].params.setLineIds) ? 'all' : 'some';
  });
  const some = p.setLineIds && mode === 'some' ? p.setLineIds : undefined;
  const [ticked, setTicked] = useState<string[]>(() => (some ?? choices[0].params.setLineIds ?? []).filter((x) => x !== lineId));
  const paramsOf = (c: ShareChoice, ids = ticked) => (c.pick ? { setLineIds: ids } : c.params);
  useEffect(() => {
    // The set that is shown is the set that is applied, also before anything is ticked.
    if (kind === 'molpct' && !p.setLineIds) onChange('molpct', { setLineIds: ticked });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const result = (c: ShareChoice): { text: string; ok: boolean } => {
    if (p.value === undefined) return { text: '', ok: false };
    const r = buildSpec(c.kind, lineId, { ...p, ...paramsOf(c) });
    if (!r.c) return { text: 'Tick at least one other material.', ok: false };
    const g = { ...f, constraints: [...f.constraints.filter((x) => x.ownerLineId !== lineId), r.c] };
    const res = calculate(g);
    const i = f.lines.findIndex((l) => l.id === lineId);
    if (res.solve.status !== 'solved' || !res.solve.masses) return { text: friendlyStatus(g, res).title, ok: false };
    return { text: `${lname(f, lineId)} ${formatSig(res.solve.masses[i], 5)} g, whole batch ${formatSig(res.evaluation!.totals.total, 5)} g`, ok: true };
  };
  return (
    <div>
      <div className="flex items-center gap-2">{field}<span className="text-sm font-medium">% of …</span></div>
      <div className="mt-2 space-y-1.5" role="radiogroup" aria-label="What the percentage is a share of" data-share-basis>
        {choices.map((c) => {
          const r = result(c);
          const on = mode === c.id;
          return (
            <div key={c.id} className={`rounded-lg border bg-white px-3 py-2 ${on ? 'border-teal-700 ring-1 ring-teal-700' : 'border-slate-200'}`} data-share={c.id}>
              <label className="flex cursor-pointer gap-2.5">
                <input type="radio" name="share-of" className="mt-1" checked={on} onChange={() => { setMode(c.id); onChange(c.kind, paramsOf(c)); }} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-900">{c.label}</span>
                  <span className="block text-[13px] text-slate-600">{c.help}</span>
                  {r.text && <span className={`num mt-0.5 block text-[13px] font-medium ${r.ok ? 'text-teal-800' : 'text-slate-600'}`} data-share-result>{r.text}</span>}
                </span>
              </label>
              {c.pick && on && <div className="mt-2 pl-6"><LinesMulti f={f} selected={ticked} exclude={lineId} onChange={(ids) => { setTicked(ids); onChange('molpct', { setLineIds: ids }); }} /></div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LineSpecEditor({ f, lineId, onApply, onClose, initialKind }: { f: Formulation; lineId: string; onApply: (c: Constraint | null, resinLineIds?: string[]) => void; onClose: () => void; initialKind?: SpecKind }) {
  const { db } = useStore();
  const det = useMemo(() => detectSpec(f, lineId), [f, lineId]);
  const [kind, setKind] = useState<SpecKind>(initialKind === 'molpct' && det.kind === 'eqpct' ? 'eqpct' : initialKind ?? (det.kind === 'custom' ? 'free' : det.kind));
  const [p, setP] = useState<SpecParams>({ unit: 'g', basis: 'total', a: 1, b: 1, side: 'A', reactionId: f.reactions[0]?.id, ...det.params });
  // Until a number is entered, a new unit only shows the amount that is set differently. All kinds share `p.value`, so a
  // number entered for any of them counts. What is applied is always the number shown.
  const [typed, setTyped] = useState(false);
  const setAmount = det.kind === 'amount' && det.c?.type === 'value' ? det.c : undefined;
  const alike = (unit = 'g') => (setAmount && dimensionOf(unit) === dimensionOf(defaultUnit(setAmount.quantity)) ? setAmount : undefined);
  const shown = alike(p.unit);
  const sameAmount = shown && showsAmount(p.value, p.unit ?? 'g', shown) ? shown : undefined;
  const [resin, setResin] = useState<string[]>(() => phrReference(f) ?? []);
  const [error, setError] = useState<string>();
  const [showAll, setShowAll] = useState(false);
  const hasReaction = f.reactions.some((r) => r.config.modelId !== 'none');
  const relevant = (k: SpecKind) =>
    k === 'free' || k === 'amount' || k === 'wt' || k === 'retainedwt' || k === 'molratio' || k === 'molpct' || k === 'molrel' || (k === 'loading' && hasReaction);
  const isKind = (k: SpecKind) => kind === k || (k === 'molpct' && kind === 'eqpct'); // one entry, "share in %"
  const set = (x: Partial<SpecParams>) => setP((o) => ({ ...o, ...x }));
  // Also while typing: what is shown next to Apply does not move when a click on it leaves the field, and text that is not a
  // number leaves no number to apply.
  const enter = (key: 'value' | 'a' | 'b') => {
    const change = (v: number | undefined) => (key === 'value' && setTyped(true), set({ [key]: v }));
    return { value: p[key], onCommit: change, onDraft: change };
  };
  const reg = groupRegistry(db.customGroups);
  const presentGroups = [...new Set(f.lines.flatMap((l) => l.chemical.groups.map((g) => g.group)))];
  const apply = () => {
    if (kind === 'free') return onApply(null);
    const r = buildSpec(kind, lineId, p);
    if (r.error) return setError(r.error);
    const ref = kind === 'phr' ? phrChange(f, lineId, resin) : {};
    if (ref.error) return setError(ref.error);
    const same = kind === 'amount' ? sameAmount : undefined;
    onApply(same ? { ...r.c!, value: same.value } : r.c!, ref.resinLineIds); // exactly the amount that was set, not its rounded display
  };
  return (
    <Modal
      title={`How is the amount of ${lname(f, lineId)} set?`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={apply}>
            Apply
          </button>
        </>
      }
    >
      {det.kind === 'custom' && det.c && (
        <div className="mb-2 rounded bg-amber-50 p-2 text-xs text-amber-800">Current: {describeConstraint(det.c, f)} (advanced constraint). Choosing an option below replaces it.</div>
      )}
      <div className="space-y-1">
        {SPEC_OPTIONS.filter((o) => o.kind !== 'eqpct' && (showAll || o.kind === kind || relevant(o.kind))).map((o) => (
          <label key={o.kind} className={`flex cursor-pointer gap-2 rounded px-2 py-1 ${isKind(o.kind) ? 'bg-teal-50' : 'hover:bg-slate-50'}`}>
            <input type="radio" name="spec" checked={isKind(o.kind)} onChange={() => (setKind(o.kind), setError(undefined))} className="mt-1" />
            <span>
              <span className="text-sm font-medium">{o.label}</span>
              <span className="block text-xs text-slate-500">{o.help}</span>
            </span>
          </label>
        ))}
        {!showAll && (
          <button className="btn-ghost ml-6 text-xs text-teal-800" onClick={() => setShowAll(true)}>
            More options (phr, loading, volume %, concentration)…
          </button>
        )}
      </div>
      <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3">
        {kind === 'free' && <p className="text-sm text-slate-600">No target for this material: its amount follows from the other entries and targets.</p>}
        {kind === 'amount' && (
          <div className="flex flex-wrap items-center gap-2">
            <NumberField className="field min-w-0 flex-1" {...enter('value')} min={0} autoFocus ariaLabel="Amount" />
            <select className="field w-28" value={p.unit} onChange={(e) => set({ unit: e.target.value, value: changeUnit(p.value, e.target.value, !typed || sameAmount ? alike(e.target.value) : undefined) })} aria-label="Unit">
              {(['mass', 'volume', 'amount', 'equivalents'] as const).map((d) => (
                <optgroup key={d} label={d}>
                  {unitsFor(d).map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            {setAmount && (typed || p.unit !== det.params.unit) && (
              <p className="basis-full text-xs text-slate-600" role="status">
                {sameAmount ? `The amount does not change; it is shown in ${p.unit}. Type a number to set another amount.` : `${det.params.value} ${det.params.unit} → ${p.value ?? '?'} ${p.unit}`}
              </p>
            )}
          </div>
        )}
        {kind === 'wt' && (
          <div className="flex items-center gap-2">
            <NumberField {...enter('value')} min={0} autoFocus ariaLabel="Weight percent" />
            <span className="text-sm">wt% of</span>
            <select className="field" value={p.basis} onChange={(e) => set({ basis: e.target.value as Basis })}>
              {BASIS_OPTIONS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
        )}
        {kind === 'retainedwt' && <div className="space-y-2"><div className="flex items-center gap-2"><NumberField {...enter('value')} min={0} autoFocus ariaLabel="Weight percent of final retained material"/><span className="text-sm">wt% of final retained material</span></div><Hint>Uses the retained mass of the dispensed line, including any retained carrier, not the as-weighed mass or pure-solute mass. Requires stated byproduct extent where relevant.</Hint></div>}
        {kind === 'phr' && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <NumberField {...enter('value')} min={0} autoFocus ariaLabel="phr" />
              <span className="text-sm">phr</span>
            </div>
<PhrReference f={f} lineId={lineId} value={p.value} selected={resin} onChange={(ids) => (setResin(ids), setError(undefined))} />
          </div>
        )}
        {kind === 'molratio' && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">n({lname(f, lineId)}) : n(</span>
            <select className="field w-40" value={p.refLineId ?? ''} onChange={(e) => set({ refLineId: e.target.value })}>
              <option value="">— component —</option>
              {f.lines
                .filter((l) => l.id !== lineId)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.chemical.abbreviation || l.chemical.name}
                  </option>
                ))}
            </select>
            <span className="text-sm">) =</span>
            <NumberField className="field w-20" {...enter('a')} ariaLabel="Ratio numerator" />
            <span>:</span>
            <NumberField className="field w-20" {...enter('b')} ariaLabel="Ratio denominator" />
          </div>
        )}
        {(kind === 'molpct' || kind === 'eqpct') && (
          <ShareFields f={f} lineId={lineId} kind={kind} p={p} field={<NumberField className="field w-28" {...enter('value')} min={0} autoFocus ariaLabel="Share in percent" />} onChange={(k, x) => (setKind(k), setError(undefined), set(x))} />
        )}
        {kind === 'molrel' && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <NumberField {...enter('value')} min={0} autoFocus ariaLabel="mol percent" />
              <span className="text-sm">mol % relative to the selected component(s)</span>
            </div>
            <LinesMulti f={f} selected={(p.setLineIds ?? []).filter((x) => x !== lineId)} exclude={lineId} onChange={(ids) => set({ setLineIds: ids })} />
          </div>
        )}
        {kind === 'loading' && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <NumberField {...enter('value')} min={0} autoFocus ariaLabel="mol percent loading" />
              <span className="whitespace-nowrap text-sm">mol per 100 mol of</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="label">a reaction side…</label>
                <SidePicker f={f} reactionId={p.refGroup ? undefined : p.reactionId} side={p.refGroup ? undefined : p.side} allowAB onChange={(r, s) => set({ reactionId: r, side: s, refGroup: '' })} />
              </div>
              <div>
                <label className="label">…or any functional group present</label>
                <select className="field" value={p.refGroup ?? ''} onChange={(e) => set({ refGroup: e.target.value })}>
                  <option value="">—</option>
                  {presentGroups.map((g) => (
                    <option key={g} value={g}>
                      {reg.get(g)?.name ?? g}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <Hint>Group loading counts 1 eq per group (reaction-independent), e.g. catalyst per ester group for transesterification.</Hint>
          </div>
        )}
        {kind === 'volpct' && (
          <div className="flex items-center gap-2">
            <NumberField {...enter('value')} min={0} autoFocus ariaLabel="Volume percent" />
            <span className="text-sm">vol % of total (additive volumes)</span>
          </div>
        )}
        {kind === 'conc' && (
          <div className="flex items-center gap-2">
            <NumberField {...enter('value')} min={0} autoFocus ariaLabel="Concentration" />
            <span className="text-sm">mol/L of total volume</span>
          </div>
        )}
        {error && <p className="mt-2 text-sm text-red-700" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------
// Generic constraint builder (advanced) — exposes the full selector/quantity algebra

const QUANTITIES: { id: Quantity; label: string }[] = [
  { id: 'mass', label: 'mass' },
  { id: 'volume', label: 'volume' },
  { id: 'moles', label: 'moles' },
  { id: 'eq', label: 'equivalents' },
  { id: 'activeMass', label: 'active mass' },
  { id: 'solidsMass', label: 'solids mass' },
  { id: 'retainedMass', label: 'retained dry mass' },
];

type SelKind = 'basis' | 'lines' | 'side' | 'reaction' | 'group';

function SelectorEditor({ f, sel, onChange }: { f: Formulation; sel: Selector; onChange: (s: Selector) => void }) {
  const { db } = useStore();
  const reg = groupRegistry(db.customGroups);
  const kind: SelKind = sel.type === 'line' ? 'lines' : sel.type;
  const presentGroups = [...new Set(f.lines.flatMap((l) => l.chemical.groups.map((g) => g.group)))];
  return (
    <div className="space-y-1.5">
      <select
        className="field"
        value={kind}
        onChange={(e) => {
          const k = e.target.value as SelKind;
          if (k === 'basis') onChange(C.basis('total'));
          else if (k === 'lines') onChange(C.lines([]));
          else if (k === 'side') onChange(C.side(f.reactions[0]?.id ?? '', 'A'));
          else if (k === 'reaction') onChange(C.reaction(f.reactions[0]?.id ?? ''));
          else onChange(C.group(presentGroups[0] ?? 'hydroxyl'));
        }}
      >
        <option value="basis">Calculation basis</option>
        <option value="lines">Component(s)</option>
        <option value="side">Reaction side</option>
        <option value="reaction">Reaction subsystem (network)</option>
        <option value="group">Functional group</option>
      </select>
      {sel.type === 'basis' && (
        <select className="field" value={sel.basis} onChange={(e) => onChange(C.basis(e.target.value as Basis))}>
          {BASIS_OPTIONS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
      )}
      {(sel.type === 'lines' || sel.type === 'line') && (
        <LinesMulti f={f} selected={sel.type === 'line' ? [sel.lineId] : sel.lineIds} onChange={(ids) => onChange(ids.length === 1 ? C.line(ids[0]) : C.lines(ids))} />
      )}
      {sel.type === 'side' && <SidePicker f={f} reactionId={sel.reactionId} side={sel.side} allowAB onChange={(r, s) => onChange(C.side(r, s))} />}
      {sel.type === 'reaction' && (
        <select className="field" value={sel.reactionId} onChange={(e) => onChange(C.reaction(e.target.value))}>
          {f.reactions.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      )}
      {sel.type === 'group' && (
        <select className="field" value={sel.group} onChange={(e) => onChange(C.group(e.target.value))}>
          {presentGroups.map((g) => (
            <option key={g} value={g}>
              {reg.get(g)?.name ?? g}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

export function AdvancedConstraintEditor({ f, initial, onApply, onClose }: { f: Formulation; initial?: Constraint; onApply: (c: Constraint) => void; onClose: () => void }) {
  const [mode, setMode] = useState<'value' | 'ratio'>(initial?.type ?? 'ratio');
  const [target, setTarget] = useState<Selector>(initial?.type === 'value' ? initial.target : C.basis('total'));
  const [qty, setQty] = useState<Quantity>(initial?.type === 'value' ? initial.quantity : 'mass');
  const [unit, setUnit] = useState<string>(initial?.type === 'value' ? initial.displayUnit ?? defaultUnit(initial.quantity) : 'g');
  const [val, setVal] = useState<number | undefined>(initial?.type === 'value' ? changeUnit(undefined, unit, initial) : initial?.value);
  const [typed, setTyped] = useState(false);
  // As in the material dialog: a new unit only shows the amount that is set differently, until a number is entered in either
  // mode; what is applied is always the number shown.
  const alike = (q: Quantity) => (initial?.type === 'value' && q === initial.quantity ? initial : undefined);
  const shown = mode === 'value' ? alike(qty) : undefined;
  const sameAmount = shown && showsAmount(val, unit, shown) ? shown : undefined;
  const kept = (q: Quantity) => (!typed || sameAmount ? alike(q) : undefined);
  const enter = (v: number | undefined) => (setTyped(true), setVal(v));
  const [num, setNum] = useState<Selector>(initial?.type === 'ratio' ? initial.num : C.basis('solids'));
  const [numQ, setNumQ] = useState<Quantity>(initial?.type === 'ratio' ? initial.numQuantity : 'mass');
  const [den, setDen] = useState<Selector>(initial?.type === 'ratio' ? initial.den : C.basis('total'));
  const [denQ, setDenQ] = useState<Quantity>(initial?.type === 'ratio' ? initial.denQuantity : 'mass');
  const [scale, setScale] = useState<RatioConstraint['scale']>(initial?.type === 'ratio' ? initial.scale : 'percent');
  const [err, setErr] = useState<string>();
  const dimFor: Record<Quantity, 'mass' | 'volume' | 'amount' | 'equivalents'> = { mass: 'mass', activeMass: 'mass', solidsMass: 'mass', retainedMass: 'mass', volume: 'volume', moles: 'amount', eq: 'equivalents' };
  const preview: Constraint | undefined =
    val === undefined
      ? undefined
      : mode === 'value'
        ? C.value(target, qty, sameAmount ? sameAmount.value : toBase(val, unit), { displayUnit: unit, id: initial?.id })
        : C.ratio(num, numQ, den, denQ, val, scale, { id: initial?.id });
  return (
    <Modal
      wide
      title={initial ? 'Edit constraint' : 'Add constraint'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn-primary"
            onClick={() => {
              if (!preview) return setErr('Enter a value.');
              if (!Number.isFinite(preview.value)) return setErr('This value is too large.');
              if ((preview.type === 'value' && preview.target.type === 'lines' && preview.target.lineIds.length === 0) || (preview.type === 'ratio' && ((num.type === 'lines' && !num.lineIds.length) || (den.type === 'lines' && !den.lineIds.length))))
                return setErr('Select at least one component.');
              onApply({ ...preview, ownerLineId: initial?.ownerLineId });
            }}
          >
            Apply
          </button>
        </>
      }
    >
      <div className="mb-3 flex gap-2">
        <label className="flex items-center gap-1 text-sm">
          <input type="radio" checked={mode === 'value'} onChange={() => setMode('value')} /> Fixed value (Σ quantity = value)
        </label>
        <label className="flex items-center gap-1 text-sm">
          <input type="radio" checked={mode === 'ratio'} onChange={() => setMode('ratio')} /> Ratio (Σ numerator = k × Σ denominator)
        </label>
      </div>
      {mode === 'value' ? (
        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label className="label">Of</label>
            <SelectorEditor f={f} sel={target} onChange={setTarget} />
          </div>
          <div>
            <label className="label">Quantity</label>
            <select className="field" value={qty} onChange={(e) => {
              const q = e.target.value as Quantity;
              setQty(q);
              const u = unitsFor(dimFor[q])[1] ?? unitsFor(dimFor[q])[0];
              setUnit(u);
              setVal(changeUnit(val, u, kept(q)));
            }}>
              {QUANTITIES.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Value</label>
            <div className="flex gap-1">
              <NumberField value={val} onCommit={enter} onDraft={enter} min={0} />
              <select className="field w-24" value={unit} aria-label="Unit" onChange={(e) => (setUnit(e.target.value), setVal(changeUnit(val, e.target.value, kept(qty))))}>
                {unitsFor(dimFor[qty]).map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded border border-slate-200 p-2">
            <label className="label">Numerator</label>
            <SelectorEditor f={f} sel={num} onChange={setNum} />
            <select className="field mt-1.5" value={numQ} onChange={(e) => setNumQ(e.target.value as Quantity)}>
              {QUANTITIES.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label}
                </option>
              ))}
            </select>
          </div>
          <div className="rounded border border-slate-200 p-2">
            <label className="label">Denominator</label>
            <SelectorEditor f={f} sel={den} onChange={setDen} />
            <select className="field mt-1.5" value={denQ} onChange={(e) => setDenQ(e.target.value as Quantity)}>
              {QUANTITIES.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2 md:col-span-2">
            <label className="label mb-0">Value</label>
            <NumberField className="field w-32" value={val} onCommit={enter} onDraft={enter} min={0} />
            <select className="field w-56" value={scale} onChange={(e) => setScale(e.target.value as RatioConstraint['scale'])}>
              <option value="percent">% (k = value/100)</option>
              <option value="ratio">ratio (k = value)</option>
              <option value="phr">phr (per 100)</option>
              <option value="per_L">mol/L (moles per volume)</option>
            </select>
          </div>
        </div>
      )}
      {preview && <p className="mt-3 rounded bg-slate-100 p-2 text-sm">Constraint: <b>{describeConstraint(preview, f)}</b></p>}
      {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
      <Hint>
        Equivalents of a component count the reactive sites in the selected reaction(s). Retained dry mass needs a stated reaction extent on condensation subsystems. Volumes assume additive mixing.
      </Hint>
    </Modal>
  );
}
