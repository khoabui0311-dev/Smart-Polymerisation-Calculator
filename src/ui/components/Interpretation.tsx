/**
 * Analysis "Interpretation" header: the chemistry a researcher reads first —
 * functional-group balance, limiting group, ideal gel conversion, composition and mass flow.
 * Pure presentation of engine results; no chemistry is computed here beyond ratios of displayed numbers.
 */
import type { Formulation } from '../../engine/types';
import { formatSig, getReactionModel, type CalculationResult } from '../../engine';

const lineLabel = (f: Formulation, i: number) => f.lines[i].chemical.abbreviation || f.lines[i].chemical.name;

function Bar({ value, max, label, sub, tone = 'teal' }: { value: number; max: number; label: string; sub: string; tone?: 'teal' | 'sage' }) {
  const w = max > 0 ? Math.min(100, Math.max(0, (100 * value) / max)) : 0;
  return (
    <div className="grid grid-cols-[minmax(6rem,9rem)_1fr_auto] items-center gap-3 text-sm" title={`${label}: ${sub}`}>
      <span className="truncate text-slate-700">{label}</span>
      <span className="h-2.5 rounded-full bg-slate-100">
        <span className="block h-2.5 rounded-full" style={{ width: `${w}%`, background: tone === 'teal' ? 'var(--color-primary)' : 'var(--color-sage)' }} />
      </span>
      <span className="num whitespace-nowrap text-right text-slate-700">{sub}</span>
    </div>
  );
}

/** Ideal gel conversion of the limiting group, from the reaction sections (Flory–Stockmayer or the model's own criterion). */
function gelOf(ra: NonNullable<CalculationResult['reactions']>[number], limiting?: 'A' | 'B' | 'balanced') {
  const items = ra.sections.flatMap((s) => s.items);
  const key = limiting === 'B' ? 'pBc' : 'pAc';
  const it = items.find((x) => x.key === key && x.value !== undefined) ?? items.find((x) => x.key === 'gel' && x.value !== undefined);
  const none = items.find((x) => (x.key === 'fsGel' || x.key === 'gel') && x.value === undefined && x.text);
  return { value: it?.value, label: it?.label, text: none?.text, model: it?.model ?? none?.model };
}

export function Interpretation({ f, res }: { f: Formulation; res: CalculationResult }) {
  const ev = res.evaluation!;
  const blocks = (res.reactions ?? []).filter((ra) => ra.model.mechanism !== 'none');
  const t = ev.totals;
  const lines = ev.lines.map((a, i) => ({ i, wt: a.wtPercentTotal, mass: a.mass })).sort((a, b) => b.wt - a.wt);
  const solvent = t.solvent;
  const byproductRemoved = t.solids - t.retained;
  return (
    <div className="space-y-6" data-interpretation>
      {blocks.map((ra) => {
        const r = f.reactions.find((x) => x.id === ra.reactionId);
        const m = getReactionModel(r!.config);
        const st = ev.reactions[ra.reactionId];
        const step = m.mechanism === 'step' && st?.eqA !== undefined && st?.eqB !== undefined;
        const gel = gelOf(ra, st?.limiting);
        const labA = m.sideA?.label ?? 'A';
        const labB = m.sideB?.label ?? 'B';
        const excessPct = step && st.eqA! > 0 && st.eqB! > 0 ? (100 * Math.max(st.eqA!, st.eqB!)) / Math.min(st.eqA!, st.eqB!) - 100 : undefined;
        return (
          <div key={ra.reactionId} className="grid gap-5 lg:grid-cols-2" data-interpret-reaction>
            <div>
              <h3 className="mb-2 text-sm font-semibold text-slate-900">
                {blocks.length > 1 ? `${r!.name} — ` : ''}Functional-group balance
              </h3>
              {step ? (
                <>
                  <div className="space-y-1.5" role="list" aria-label="Reactive equivalents">
                    <div role="listitem">
                      <Bar value={st.eqA!} max={Math.max(st.eqA!, st.eqB!)} label={`${labA} groups`} sub={`${formatSig(st.eqA! * 1000, 4)} meq`} />
                    </div>
                    <div role="listitem">
                      <Bar value={st.eqB!} max={Math.max(st.eqA!, st.eqB!)} label={`${labB} groups`} sub={`${formatSig(st.eqB! * 1000, 4)} meq`} tone="sage" />
                    </div>
                  </div>
                  <p className="mt-2 text-sm text-slate-700" data-balance-text>
                    {st.ratioName ?? 'Ratio'} = <strong className="num">{st.ratio !== undefined ? formatSig(st.ratio, 4) : '—'}</strong>
                    {' · '}
                    {st.limiting === 'balanced' || (excessPct !== undefined && excessPct < 0.05) ? (
                      'groups are balanced'
                    ) : (
                      <>
                        <strong>{st.limiting === 'A' ? labA : labB}</strong> limiting, {st.limiting === 'A' ? labB : labA} in {formatSig(excessPct ?? 0, 3)} % excess
                      </>
                    )}
                    <span className="text-slate-500"> (exact arithmetic from the recipe)</span>
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-600">{m.mechanism === 'step' ? 'Both reactive groups are needed for a balance.' : `${m.name}: chain/addition mechanism — see the predictions below.`}</p>
              )}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold text-slate-900">
                Ideal gel conversion <span className="ml-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">ideal theory</span>
              </h3>
              {gel.value !== undefined && gel.value <= 1 ? (
                <>
                  <div className="relative mt-3 h-2.5 rounded-full bg-slate-100" title={`${gel.label}: ${formatSig(gel.value, 4)}`} aria-hidden>
                    <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${100 * gel.value}%`, background: 'var(--color-sage)' }} />
                    <span className="absolute -top-1 h-4.5 w-0.5 rounded bg-slate-900" style={{ left: `calc(${100 * gel.value}% - 1px)`, height: 18 }} />
                  </div>
                  <div className="mt-1 flex justify-between text-[11px] text-slate-500" aria-hidden>
                    <span>0</span>
                    <span>conversion of the {st?.limiting === 'B' ? labB : labA} groups</span>
                    <span>1</span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-700" data-gel-text>
                    Gelation predicted at <strong className="num">{formatSig(gel.value, 3)}</strong> conversion ({gel.model}; no cyclization, equal reactivity). Experimental gel points may differ in either direction from this ideal reference.
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-700" data-gel-text>
                  {gel.text ?? 'No ideal gel point is defined for this model.'}
                </p>
              )}
            </div>
          </div>
        );
      })}

      <div className="grid gap-5 lg:grid-cols-2">
        <div data-composition-bars>
          <h3 className="mb-0.5 text-sm font-semibold text-slate-900">Composition</h3>
          <p className="mb-2 text-xs text-slate-500">Basis: wt% of total mass as weighed (including solvent). Each bar uses a 0–100% scale.</p>
          <div className="space-y-1.5" role="list" aria-label="Composition, wt% of total">
            {lines.map((x) => (
              <div role="listitem" key={x.i}>
                <Bar value={x.wt} max={100} label={lineLabel(f, x.i)} sub={`${x.wt.toFixed(2)} wt%`} />
              </div>
            ))}
          </div>
        </div>
        <div data-mass-flow>
          <h3 className="mb-0.5 text-sm font-semibold text-slate-900">Theoretical mass balance</h3>
          <p className="mb-2 text-xs text-slate-500">From what you weigh to what is expected to remain (arithmetic; byproduct removal follows the reaction settings).</p>
          <ol className="space-y-1 text-sm">
            <li className="flex justify-between gap-3">
              <span>Weighed in total (precursors)</span>
              <span className="num font-medium">{t.total.toFixed(4)} g</span>
            </li>
            {t.reactive > 0 && Math.abs(t.reactive - t.total) > 1e-9 && (
              <li className="flex justify-between gap-3 pl-4 text-slate-600">
                <span>of which reactive components</span>
                <span className="num">{t.reactive.toFixed(4)} g</span>
              </li>
            )}
            {solvent > 1e-9 && (
              <li className="flex justify-between gap-3 text-slate-600">
                <span>− solvent / volatiles (evaporate)</span>
                <span className="num">{solvent.toFixed(4)} g</span>
              </li>
            )}
            {byproductRemoved > 1e-9 && (
              <li className="flex justify-between gap-3 text-slate-600">
                <span>− reaction byproduct removed</span>
                <span className="num">{byproductRemoved.toFixed(4)} g</span>
              </li>
            )}
            <li className="flex justify-between gap-3 border-t border-slate-200 pt-1">
              <span className="font-medium">Theoretical retained dry mass</span>
              <span className="num font-semibold">{t.retained.toFixed(4)} g</span>
            </li>
          </ol>
          <p className="mt-2 text-xs text-slate-500">These are predictions from the recipe; measured yields or masses belong in the Weigh records.</p>
        </div>
      </div>
    </div>
  );
}
