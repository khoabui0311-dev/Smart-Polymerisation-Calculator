import { AlertTriangle, CheckCircle2, Info, XCircle, HelpCircle } from 'lucide-react';
import type { CalculationResult, ResultItem, ResultSection } from '../../engine';
import { formatSig } from '../../engine';
import { Collapsible, KindBadge } from './ui';

const STATUS: Record<string, { label: string; cls: string; icon: typeof CheckCircle2; help: string }> = {
  solved: { label: 'Solved', cls: 'border-emerald-300 bg-emerald-50 text-emerald-800', icon: CheckCircle2, help: 'All constraints are satisfied with non-negative amounts.' },
  underdetermined: { label: 'More information needed', cls: 'border-sky-300 bg-sky-50 text-sky-800', icon: HelpCircle, help: 'Add constraints (or fixed amounts) until every amount is determined.' },
  contradictory: { label: 'Contradictory constraints', cls: 'border-red-300 bg-red-50 text-red-800', icon: XCircle, help: 'Some constraints cannot be satisfied simultaneously.' },
  impossible: { label: 'Physically impossible', cls: 'border-red-300 bg-red-50 text-red-800', icon: XCircle, help: 'The constraints require a negative amount.' },
  invalid: { label: 'Cannot calculate', cls: 'border-red-300 bg-red-50 text-red-800', icon: XCircle, help: 'A required property is unknown or a constraint is invalid.' },
  empty: { label: 'Empty formulation', cls: 'border-slate-300 bg-slate-50 text-slate-700', icon: Info, help: 'Add components.' },
};

export function StatusBanner({ res }: { res: CalculationResult }) {
  const s = STATUS[res.solve.status];
  const d = res.solve.degreesOfFreedom;
  return (
    <div className={`rounded-md border px-3 py-2 ${s.cls}`} role="status">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <s.icon size={16} /> {s.label}
      </div>
      <div className="mt-0.5 text-xs opacity-80">
        {s.help} Unknown amounts: {d.unknowns} · independent constraints: {d.independent} of {d.constraints}.
      </div>
    </div>
  );
}

export function Diagnostics({ res, onFocusConstraint }: { res: CalculationResult; onFocusConstraint?: (id: string) => void }) {
  const items = res.diagnostics.filter((d) => d.code !== 'empty');
  if (!items.length) return null;
  const order = { error: 0, warning: 1, info: 2 } as const;
  return (
    <ul className="space-y-1">
      {[...items]
        .sort((a, b) => order[a.severity] - order[b.severity])
        .map((d, i) => (
          <li
            key={i}
            className={`flex gap-1.5 rounded px-2 py-1 text-xs ${d.severity === 'error' ? 'bg-red-50 text-red-800' : d.severity === 'warning' ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-600'}`}
          >
            {d.severity === 'info' ? <Info size={13} className="mt-px shrink-0" /> : <AlertTriangle size={13} className="mt-px shrink-0" />}
            <span>
              {d.message}
              {onFocusConstraint && d.constraintIds?.length ? (
                <button className="ml-1 underline" onClick={() => onFocusConstraint(d.constraintIds![0])}>
                  show
                </button>
              ) : null}
            </span>
          </li>
        ))}
    </ul>
  );
}

export function fmtItem(it: ResultItem, sig = 4): string {
  if (it.text) return it.text;
  if (it.value === undefined || !Number.isFinite(it.value)) return it.kind === 'unknown' ? '' : it.value === Infinity ? '∞' : '—';
  const u = it.unit ? ` ${it.unit}` : '';
  return `${formatSig(it.value, sig)}${u}`;
}

export function ResultList({ sections, sig = 4 }: { sections: ResultSection[]; sig?: number }) {
  return (
    <>
      {sections.map((s) => (
        <Collapsible key={s.title} title={s.title} defaultOpen={!s.title.startsWith('Theoretical limit') && !s.title.startsWith('Not predicted')}>
          <dl className="space-y-1">
            {s.items.map((it) => (
              <div key={it.key} className="flex items-start justify-between gap-2 text-sm" title={[it.model, it.note].filter(Boolean).join(' — ')}>
                <dt className="min-w-0 text-slate-600">
                  <div className="flex flex-wrap items-center gap-1">
                    <span>{it.label}</span>
                    <KindBadge kind={it.kind} />
                  </div>
                  {(it.note || (it.kind === 'theoretical' && it.model)) && <div className="text-[11px] leading-tight text-slate-400">{[it.model, it.note].filter(Boolean).join(' · ')}</div>}
                </dt>
                <dd className={`num shrink-0 text-right font-medium ${it.text ? 'max-w-[55%] text-xs font-normal' : ''}`}>{fmtItem(it, sig)}</dd>
              </div>
            ))}
          </dl>
        </Collapsible>
      ))}
    </>
  );
}

export function ResultsPanel({ res, sig, onFocusConstraint }: { res: CalculationResult; sig: number; onFocusConstraint?: (id: string) => void }) {
  return (
    <div className="space-y-2">
      <StatusBanner res={res} />
      <Diagnostics res={res} onFocusConstraint={onFocusConstraint} />
      {res.reactions?.map((r) => (
        <div key={r.reactionId} className="card">
          <div className="border-b border-slate-200 px-3 py-2">
            <div className="text-sm font-semibold text-slate-800">{r.name}</div>
            <div className="text-xs text-slate-500">
              {r.model.name}
              {r.model.status !== 'validated' && <span className="ml-1 rounded bg-amber-100 px-1 text-amber-800">{r.model.status}</span>}
            </div>
          </div>
          {r.warnings.length > 0 && (
            <ul className="space-y-1 px-3 pt-2">
              {r.warnings.map((w, i) => (
                <li key={i} className="flex gap-1.5 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">
                  <AlertTriangle size={13} className="mt-px shrink-0" />
                  {w}
                </li>
              ))}
            </ul>
          )}
          <ResultList sections={r.sections} sig={sig} />
        </div>
      ))}
      {res.composition && (
        <div className="card">
          <ResultList sections={res.composition} sig={sig} />
        </div>
      )}
    </div>
  );
}
