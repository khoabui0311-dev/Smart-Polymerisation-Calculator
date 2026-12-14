import { AlertTriangle, CheckCircle2, Info, XCircle, HelpCircle } from 'lucide-react';
import type { CalculationResult, ResultItem, ResultSection } from '../../engine';
import { formatSig } from '../../engine';
import { KIND_HELP } from './ui';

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

const KIND_MARK: Record<string, { text: string; cls: string } | undefined> = {
  exact: undefined,
  theoretical: { text: 'ideal theory', cls: 'text-indigo-600' },
  empirical: { text: 'empirical', cls: 'text-amber-700' },
  unknown: { text: 'needs experiment', cls: 'text-rose-700' },
};

/** Compact two-column list of results; the result category is a quiet marker, not a badge. */
export function ResultList({ sections, sig = 4 }: { sections: ResultSection[]; sig?: number }) {
  return (
    <div className="grid gap-x-10 gap-y-5 lg:grid-cols-2">
      <p className="text-[11px] leading-snug text-slate-500 lg:col-span-2">
        Unmarked values are <b className="font-medium text-slate-700">exact</b> (arithmetic on your entries). <span className="text-indigo-600">ideal theory</span>: prediction of an idealised model; measured values can differ in either direction.{' '}
        <span className="text-amber-700">empirical</span>: uses parameters you supplied. <span className="text-rose-700">needs experiment</span>: cannot be predicted. Values from lab records (Weigh tab) are your measurements.
      </p>
      {sections.map((s) => (
        <section key={s.title}>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{s.title}</h3>
          <dl>
            {s.items.map((it) => {
              const mark = KIND_MARK[it.kind];
              return (
                <div key={it.key} className="flex items-baseline justify-between gap-3 border-b border-slate-100 py-1 text-sm" title={[KIND_HELP[it.kind], it.model, it.note].filter(Boolean).join(' — ')}>
                  <dt className="min-w-0 text-slate-600">
                    {it.label}
                    {mark && <span className={`ml-1.5 text-[11px] ${mark.cls}`}>{mark.text}</span>}
                    {it.note && <div className="text-xs leading-tight text-slate-500">{it.note}</div>}
                  </dt>
                  <dd className={`num shrink-0 text-right font-medium text-slate-900 ${it.text ? 'max-w-[55%] text-xs font-normal text-slate-700' : ''}`}>{fmtItem(it, sig)}</dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
    </div>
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
