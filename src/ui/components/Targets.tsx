import { useState } from 'react';
import { Plus, X, Pencil } from 'lucide-react';
import type { Basis, Constraint, Formulation } from '../../engine/types';
import { C, describeConstraint, getReactionModel } from '../../engine';
import { isBatchTarget } from '../rescale';
import { detectSpec, type SpecKind } from '../specs';
import { readCompositionRatio } from '../compositionRatio';
import { CompositionRatioEditor } from './CompositionRatioEditor';
import { lineName, targetInfo } from '../friendly';
import { MenuItem, NumberField, Popover } from './ui';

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
    <span className="hidden items-center gap-1.5 min-[1100px]:flex" title="Drag to explore; release to apply (one undo step). Type in the field for an exact value.">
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
  { kind: 'molpct', label: 'Share in % (of moles or of groups)' },
  { kind: 'molratio', label: 'Molar ratio between two materials' },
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
  onBatch,
  only,
}: {
  f: Formulation;
  apply: (f: Formulation) => void;
  conflictIds: string[];
  onLineTarget: (lineId: string, kind: SpecKind) => void;
  onAdvanced: (c?: Constraint) => void;
  focusId?: string;
  onAdded?: (id: string) => void;
  /** Ask for a batch mass on this basis (entered in the Batch row, which also lists the batch targets). */
  onBatch: (basis: Basis) => void;
  /** Show only targets of this reaction subsystem (plus targets that refer to no reaction, such as the batch size). */
  only?: string;
}) {
  const allGlobals = f.constraints.filter((c) => !c.ownerLineId && !isBatchTarget(c));
  const batchSet = (b: Basis) => f.constraints.some((c) => isBatchTarget(c) && c.target.basis === b);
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
    <>
      {globals.length === 0 && materialTargets.length === 0 && <p className="setup-hint">Amounts you type are used as they are. With a target, such as a ratio, the other amounts are calculated.</p>}
      <div className="contents">
        {globals.map((c) => {
          const t = targetInfo(c, f);
          const bad = conflictIds.includes(c.id);
          const removeButton = (
            <button className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-red-700" onClick={() => remove(c.id)} aria-label={`Remove ${t.label}`} title="Remove target">
              <X size={15} />
            </button>
          );
          return (
            <div key={c.id} data-target-row className={`setup-field ${bad ? 'setup-conflict' : ''}`}>
              {t.kind === 'ratio' || t.kind === 'solids' || t.kind === 'share' ? (
                <>
                  <span className="setup-label" title={t.kind === 'ratio' ? 'Equivalent ratio of the reactive groups (1 = stoichiometric balance)' : t.kind === 'share' ? `${describeConstraint(c, f)} — composition only; it does not establish morphology` : 'Mass of dry solids as a percentage of the whole batch'}>
                    {t.kind === 'ratio' ? t.label.replace(' ratio',' eq ratio') : t.label}
                  </span>
                  <div className="flex min-h-9 items-center gap-1.5">
                    <NumberField className="field w-20 text-right font-semibold" value={t.value} min={0} ariaLabel={t.label} autoFocus={focusId === c.id} onCommit={(v) => v !== undefined && replace({ ...c, value: v })} />
                    {t.unit && <span className="text-sm text-slate-500">{t.unit}</span>}
                    {t.kind === 'ratio' && t.value !== undefined && <RatioSlider value={t.value} label={t.label} onCommit={(v) => replace({ ...c, value: v })} />}
                    {removeButton}
                  </div>
                </>
              ) : (
                <>
                  <span className="setup-label">Target</span>
                  <div className="flex min-h-9 items-center gap-1">
                    <span className="text-sm text-slate-700">{t.text}</span>
                    <button className="btn-ghost" onClick={() => editTarget(c)} aria-label="Edit target">
                      <Pencil size={14} />
                    </button>
                    {removeButton}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className="setup-field">
        <Popover
          button={
            <>
              <Plus size={15} /> Add a target
            </>
          }
          className="btn"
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
                {([['total', 'Batch size: total mass (everything weighed)'], ['reactive', 'Batch size: reactive components only']] as const).map(([b, label]) => (
                  <MenuItem key={b} onClick={() => (close(), onBatch(b))}>
                    {label}
                    {batchSet(b) && <span className="ml-auto text-xs text-slate-500">set</span>}
                  </MenuItem>
                ))}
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
    </>
  );
}

