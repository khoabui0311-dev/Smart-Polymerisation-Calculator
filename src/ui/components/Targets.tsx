import { useState } from 'react';
import { Plus, X, Pencil } from 'lucide-react';
import type { Basis, Constraint, Formulation } from '../../engine/types';
import { C, getReactionModel, toBase } from '../../engine';
import type { SpecKind } from '../specs';
import { lineName, targetInfo } from '../friendly';
import { MenuItem, NumberField, Popover } from './ui';

const BATCH_BASES: { id: Basis; label: string }[] = [
  { id: 'total', label: 'Batch size (total)' },
  { id: 'reactive', label: 'Reactive mass' },
  { id: 'solids', label: 'Dry solids mass' },
  { id: 'resin', label: 'Resin / rubber mass' },
  { id: 'retained', label: 'Retained dry mass' },
];

const LINE_TARGETS: { kind: SpecKind; label: string; needsReaction?: boolean; needsRole?: string[] }[] = [
  { kind: 'amount', label: 'Amount of a material' },
  { kind: 'wt', label: 'Weight % of a material' },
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

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
      {globals.length === 0 && <p className="py-1 text-sm text-slate-500">No targets yet. Amounts you type in the table are used as they are; add targets to let the amounts be calculated.</p>}
      <div className="contents">
        {globals.map((c) => {
          const t = targetInfo(c, f);
          const bad = conflictIds.includes(c.id);
          return (
            <div key={c.id} data-target-row className={`group flex min-h-9 items-center gap-2 ${bad ? 'rounded-md bg-red-50 px-2' : ''}`}>
              {t.kind === 'batch' && c.type === 'value' && c.target.type === 'basis' ? (
                <>
                  <select
                    className="rounded-md border-0 bg-transparent py-1 pl-0 text-sm text-slate-600 hover:bg-slate-100"
                    value={c.target.basis}
                    aria-label="Basis of the batch target"
                    onChange={(e) => replace({ ...c, target: C.basis(e.target.value as Basis) })}
                  >
                    {BATCH_BASES.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label}
                      </option>
                    ))}
                  </select>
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
                </>
              ) : t.kind === 'ratio' || t.kind === 'solids' ? (
                <>
                  <span className="text-sm text-slate-600">{t.label}</span>
                  <div className="flex items-center gap-1">
                    <NumberField className="field w-24 text-right" value={t.value} min={0} ariaLabel={t.label} autoFocus={focusId === c.id} onCommit={(v) => v !== undefined && replace({ ...c, value: v })} />
                    {t.unit && <span className="text-sm text-slate-500">{t.unit}</span>}
                  </div>
                </>
              ) : (
                <>
                  <span className="text-sm text-slate-700">{t.text}</span>
                  <button className="btn-ghost" onClick={() => onAdvanced(c)} aria-label="Edit target">
                    <Pencil size={14} />
                  </button>
                </>
              )}
              <button className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600 focus:opacity-100 group-hover:opacity-100" onClick={() => remove(c.id)} aria-label={`Remove ${t.label}`} title="Remove target">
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
            pending ? (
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
                <div className="px-2.5 py-1 text-xs font-medium text-slate-500">Formulation</div>
                <MenuItem
                  onClick={() => {
                    close();
                    add(C.batch('total', 10));
                  }}
                >
                  Batch size / total mass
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
                  Solids content
                </MenuItem>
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
    </div>
  );
}

