import { useState } from 'react';
import { Plus, X, Pencil } from 'lucide-react';
import type { Basis, Constraint, Formulation } from '../../engine/types';
import { C, describeConstraint, getReactionModel, toBase } from '../../engine';
import { detectSpec, type SpecKind } from '../specs';
import { readCompositionRatio } from '../compositionRatio';
import { CompositionRatioEditor } from './CompositionRatioEditor';
import { lineName, targetInfo } from '../friendly';
import { MenuItem, NumberField, Popover } from './ui';

/** "How much do you want to prepare?" — the basis in plain words; the expert term stays in the tooltip. */
const BATCH_BASES: { id: Basis; label: string; title: string }[] = [
  { id: 'total', label: 'in total (whole batch)', title: 'Batch size: total mass of everything weighed, solvent included' },
  { id: 'reactive', label: 'of reactive components', title: 'Reactive mass: materials taking part in a reaction (monomers, crosslinkers, hardeners)' },
  { id: 'solids', label: 'of dry solids', title: 'Dry matrix / other retained precursor mass: excludes removed solvent and explicitly designated retained liquid' },
  { id: 'resin', label: 'of resin / rubber', title: 'Resin / rubber mass: the phr basis' },
  { id: 'retained', label: 'of final dry material', title: 'Retained dry mass: solids after removal of reaction byproducts (e.g. water, alcohol)' },
];

/** Optional slider for a ratio target. Typing stays the precise way; the slider commits once, on release. */
function RatioSlider({ value, label, onCommit }: { value: number; label: string; onCommit: (v: number) => void }) {
  const [drag, setDrag] = useState<number | null>(null);
  const lo = value >= 0.5 && value <= 1.5 ? 0.5 : Math.max(0, +(value / 2).toPrecision(2));
  const hi = value >= 0.5 && value <= 1.5 ? 1.5 : +(value * 1.5).toPrecision(2);
  const step = (hi - lo) / 100;
  const commit = () => {
    if (drag !== null && drag !== value) onCommit(+drag.toPrecision(4));
    setDrag(null);
  };
  return (
    <span className="hidden items-center gap-1.5 md:flex" title="Drag to explore; release to apply (one undo step). Type in the field for an exact value.">
      <input
        type="range"
        className="h-1 w-24 cursor-pointer accent-[var(--color-primary)]"
        min={lo}
        max={hi}
        step={step}
        value={drag ?? value}
        aria-label={`${label} (slider)`}
        aria-valuetext={String(+(drag ?? value).toPrecision(4))}
        onChange={(e) => setDrag(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      {drag !== null && <span className="num w-10 text-xs text-slate-600">{+drag.toPrecision(3)}</span>}
    </span>
  );
}

const LINE_TARGETS: { kind: SpecKind; label: string; needsReaction?: boolean; needsRole?: string[] }[] = [
  { kind: 'amount', label: 'Amount of a material' },
  { kind: 'wt', label: 'Weight % of a material (as weighed)' },
  { kind: 'retainedwt', label: 'Weight % of final retained material' },
  { kind: 'molpct', label: 'Mole % (substitution within a group)' },
  { kind: 'molratio', label: 'Molar ratio between two materials' },
  { kind: 'eqpct', label: 'Share of reactive equivalents', needsReaction: true },
  { kind: 'loading', label: 'Catalyst / initiator loading', needsRole: ['catalyst', 'initiator', 'control_agent', 'additive'] },
  { kind: 'phr', label: 'phr (per hundred resin / rubber)' },
];

export function TargetsSection({
  f,
  apply,
  conflictIds,
  onLineTarget,
  onAdvanced,
  focusId,
  onAdded,
  only,
}: {
  f: Formulation;
  apply: (f: Formulation) => void;
  conflictIds: string[];
  onLineTarget: (lineId: string, kind: SpecKind) => void;
  onAdvanced: (c?: Constraint) => void;
  focusId?: string;
  onAdded?: (id: string) => void;
  /** Show only targets of this reaction subsystem (plus targets that refer to no reaction, such as the batch size). */
  only?: string;
}) {
  const allGlobals = f.constraints.filter((c) => !c.ownerLineId);
  const globals = only ? allGlobals.filter((c) => { const j = JSON.stringify(c); return j.includes(only) || !f.reactions.some((r) => j.includes(r.id)); }) : allGlobals;
  const replace = (c: Constraint) => apply({ ...f, constraints: f.constraints.map((x) => (x.id === c.id ? c : x)) });
  const remove = (id: string) => apply({ ...f, constraints: f.constraints.filter((x) => x.id !== id) });
  const add = (c: Constraint) => {
    apply({ ...f, constraints: [...f.constraints, c] });
    onAdded?.(c.id);
  };
  const stepRx = f.reactions.filter((r) => getReactionModel(r.config).mechanism === 'step');
  const hasRatio = (rid: string) => globals.some((c) => c.type === 'ratio' && c.num.type === 'side' && c.num.reactionId === rid && c.numQuantity === 'eq');
  const hasReaction = f.reactions.some((r) => r.config.modelId !== 'none');
  const [pending, setPending] = useState<SpecKind | null>(null);
  const [managing, setManaging] = useState(false);
  const [composition, setComposition] = useState<{ initial?: Constraint } | null>(null);
  const gel = f.lines.some(l=>l.processingFate==='retained_liquid');
  const materialTargets = f.constraints.filter(c=>c.ownerLineId && (!only || f.lines.find(l=>l.id===c.ownerLineId)?.reactionIds?.includes(only) || (only===f.reactions[0]?.id && !f.lines.find(l=>l.id===c.ownerLineId)?.reactionIds)));
  const editTarget = (c: Constraint) => {
    if (readCompositionRatio(c)) setComposition({initial:c});
    else if(c.ownerLineId && detectSpec(f,c.ownerLineId).kind!=='custom') onLineTarget(c.ownerLineId,detectSpec(f,c.ownerLineId).kind);
    else onAdvanced(c);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
      {globals.length === 0 && materialTargets.length === 0 && <p className="py-1 text-sm text-slate-500">No targets yet. Amounts you type in the table are used as they are. Add a target (how much to prepare, a reaction ratio, a loading) to have the other amounts calculated.</p>}
      <div className="contents">
        {globals.map((c) => {
          const t = targetInfo(c, f);
          const bad = conflictIds.includes(c.id);
          return (
            <div key={c.id} data-target-row className={`group flex min-h-9 items-center gap-2 ${bad ? 'rounded-md bg-red-50 px-2' : ''}`}>
              {t.kind === 'batch' && c.type === 'value' && c.target.type === 'basis' ? (
                <>
                  <span className="text-sm font-medium text-slate-700" title="How much material do you want to prepare?">
                    Prepare
                  </span>
                  <div className="flex items-center gap-1">
                    <NumberField
                      className="field w-24 text-right"
                      value={t.value}
                      min={0}
                      ariaLabel={t.label}
                      autoFocus={focusId === c.id}
                      onCommit={(v) => v !== undefined && replace({ ...c, value: toBase(v, t.unit ?? 'g') })}
                    />
                    <select
                      className="rounded-md border-0 bg-transparent py-1 text-sm text-slate-600 hover:bg-slate-100"
                      value={t.unit}
                      aria-label="Unit"
                      onChange={(e) => replace({ ...c, value: toBase(t.value ?? 0, e.target.value), displayUnit: e.target.value })}
                    >
                      <option>mg</option>
                      <option>g</option>
                      <option>kg</option>
                    </select>
                  </div>
                  <select
                    className="rounded-md border-0 bg-transparent py-1 pl-0 text-sm text-slate-600 hover:bg-slate-100"
                    value={c.target.basis}
                    aria-label="Basis of the batch target"
                    title={BATCH_BASES.find((b) => b.id === (c.target as { basis?: Basis }).basis)?.title}
                    onChange={(e) => replace({ ...c, target: C.basis(e.target.value as Basis) })}
                  >
                    {BATCH_BASES.map((b) => (
                      <option key={b.id} value={b.id} title={b.title}>
                        {gel && b.id==='retained' ? 'of final material (including retained liquid)' : gel && b.id==='solids' ? 'of matrix precursors (excluding retained liquid)' : b.label}
                      </option>
                    ))}
                  </select>
                </>
              ) : t.kind === 'ratio' || t.kind === 'solids' || t.kind === 'share' ? (
                <>
                  <span className="text-sm text-slate-700" title={t.kind === 'ratio' ? 'Equivalent ratio of the reactive groups (1 = stoichiometric balance)' : t.kind === 'share' ? `${describeConstraint(c, f)} — composition only; it does not establish morphology` : 'Mass of dry solids as a percentage of the whole batch'}>
                    {t.kind === 'ratio' ? t.label.replace(' ratio',' eq ratio') : t.label}
                  </span>
                  <div className="flex items-center gap-1">
                    <NumberField className="field w-24 text-right" value={t.value} min={0} ariaLabel={t.label} autoFocus={focusId === c.id} onCommit={(v) => v !== undefined && replace({ ...c, value: v })} />
                    {t.unit && <span className="text-sm text-slate-500">{t.unit}</span>}
                  </div>
                  {t.kind === 'ratio' && t.value !== undefined && <RatioSlider value={t.value} label={t.label} onCommit={(v) => replace({ ...c, value: v })} />}
                </>
              ) : (
                <>
                  <span className="text-sm text-slate-700">{t.text}</span>
                  <button className="btn-ghost" onClick={() => editTarget(c)} aria-label="Edit target">
                    <Pencil size={14} />
                  </button>
                </>
              )}
              <button className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-red-700 focus:opacity-100 group-hover:opacity-100" onClick={() => remove(c.id)} aria-label={`Remove ${t.label}`} title="Remove target">
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>
      <div>
        <Popover
          button={
            <>
              <Plus size={15} /> Add target
            </>
          }
          className="btn-ghost text-teal-800"
          panelClass="w-80"
        >
          {(close) =>
            managing ? (
              <>
                <div className="px-2.5 py-1 text-xs font-medium text-slate-600">Existing material targets</div>
                {materialTargets.map(c=><div key={c.id} className={'border-b border-slate-100 py-1 '+(conflictIds.includes(c.id)?'bg-red-50':'')}>
                  <div className="px-2.5 py-1 text-sm text-slate-700">{describeConstraint(c,f)}</div>
                  <MenuItem onClick={()=>{setManaging(false);close();editTarget(c)}}><Pencil size={14}/> Edit {lineName(f,c.ownerLineId!)} target</MenuItem>
                  <MenuItem onClick={()=>{setManaging(false);close();remove(c.id)}} danger><X size={14}/> Remove {lineName(f,c.ownerLineId!)} target</MenuItem>
                </div>)}
                <MenuItem onClick={()=>setManaging(false)}>← Back</MenuItem>
              </>
            ) : pending ? (
              <>
                <div className="px-2.5 py-1 text-xs font-medium text-slate-500">Which material?</div>
                {f.lines.map((l) => (
                  <MenuItem
                    key={l.id}
                    onClick={() => {
                      close();
                      setPending(null);
                      onLineTarget(l.id, pending);
                    }}
                  >
                    {lineName(f, l.id)}
                  </MenuItem>
                ))}
                <MenuItem onClick={() => setPending(null)}>← Back</MenuItem>
              </>
            ) : (
              <>
                {materialTargets.length>0 && <MenuItem onClick={()=>setManaging(true)}>Manage material targets ({materialTargets.length})</MenuItem>}
                <div className="px-2.5 py-1 text-xs font-medium text-slate-500">Formulation</div>
                <MenuItem
                  onClick={() => {
                    close();
                    add(C.batch('total', 10));
                  }}
                >
                  How much to prepare (batch size)
                </MenuItem>
                {stepRx
                  .filter((r) => !hasRatio(r.id))
                  .map((r) => {
                    const m = getReactionModel(r.config);
                    return (
                      <MenuItem
                        key={r.id}
                        onClick={() => {
                          close();
                          add(C.stoich(r.id, m.ratioNumerator ?? 'B', 1));
                        }}
                      >
                        {m.ratioName ?? 'Reaction'} ratio{f.reactions.length > 1 ? ` (${r.name})` : ''}
                      </MenuItem>
                    );
                  })}
                <MenuItem
                  onClick={() => {
                    close();
                    add(C.ratio(C.basis('solids'), 'mass', C.basis('total'), 'mass', 50, 'percent'));
                  }}
                >
                  {gel ? 'Matrix precursor content' : 'Solids content'}
                </MenuItem>
                {f.lines.length > 0 && <MenuItem onClick={()=>{close();setComposition({})}}>Composition ratio (molar / functional group / mass)</MenuItem>}
                {f.lines.length > 0 && <div className="mt-1 border-t border-slate-100 px-2.5 pb-1 pt-2 text-xs font-medium text-slate-500">For a material</div>}
                {f.lines.length > 0 &&
                  LINE_TARGETS.filter((t) => (!t.needsReaction || hasReaction) && (!t.needsRole || f.lines.some((l) => t.needsRole!.includes(l.role)))).map((t) => (
                    <MenuItem key={t.kind} onClick={() => setPending(t.kind)}>
                      {t.label}
                    </MenuItem>
                  ))}
                <div className="mt-1 border-t border-slate-100" />
                <MenuItem
                  onClick={() => {
                    close();
                    onAdvanced();
                  }}
                >
                  Other target (advanced)…
                </MenuItem>
              </>
            )
          }
        </Popover>
      </div>
      {composition && <CompositionRatioEditor f={f} initial={composition.initial} onClose={()=>setComposition(null)} onApply={c=>{if(composition.initial)replace(c);else add(c);setComposition(null)}}/>}
    </div>
  );
}

