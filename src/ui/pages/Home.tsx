import { useMemo, useState } from 'react';
import { WHERE } from '../platform';
import { ArrowRight, Calculator, Target } from 'lucide-react';
import { useStore } from '../store';
import { TEMPLATES } from '../../engine/templates';
import { newFormulation, calculate, C, getReactionModel, REACTION_MODELS, isPredictive } from '../../engine';
import type { Formulation } from '../../engine/types';
import { NumberField } from '../components/ui';

export function statusWord(f: Formulation): { text: string; cls: string } {
  const s = calculate(f).solve.status;
  if (s === 'solved') return { text: 'Ready', cls: 'text-emerald-700' };
  if (s === 'underdetermined' || s === 'empty') return { text: 'Incomplete', cls: 'text-slate-500' };
  return { text: 'Needs attention', cls: 'text-amber-700' };
}

export function reactionLabel(f: Formulation): string {
  const names = f.reactions.filter((r) => r.config.modelId !== 'none').map((r) => getReactionModel(r.config).name);
  return names.length ? names.join(' + ') : 'Mixture';
}

export function HomePage() {
  const { db, navigate, createFormulation } = useStore();
  const recent = useMemo(() => [...db.formulations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 8), [db.formulations]);
  const [name, setName] = useState('');
  const [model, setModel] = useState('');
  const [batch, setBatch] = useState<number | undefined>(5);
  const families = [...new Set(REACTION_MODELS.filter((m) => m.id !== 'none').map((m) => m.family))];

  const open = (f: Formulation) => {
    createFormulation(f);
    navigate({ page: 'workspace', id: f.id });
  };
  const quick = () => open(newFormulation('Quick calculation', 'none'));
  const design = () => {
    const f = newFormulation(name.trim() || 'New formulation', model || 'none');
    if (batch && batch > 0) f.constraints.push(C.batch(model && model !== 'none' ? 'reactive' : 'total', batch));
    const m = getReactionModel(f.reactions[0].config);
    if (m.mechanism === 'step') f.constraints.push(C.stoich(f.reactions[0].id, m.ratioNumerator ?? 'B', 1));
    open(f);
  };
  const fromTemplate = (id: string) => open(TEMPLATES.find((x) => x.id === id)!.build(db.library));

  return (
    <div className="mx-auto max-w-[1180px] px-4 pb-20 pt-8 sm:px-8">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Formulations</h1>
      <p className="mt-1 text-sm text-slate-500">Start a new formulation, or continue where you left off.</p>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 p-5">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Calculator size={18} className="text-teal-700" /> Quick calculation
          </div>
          <p className="mt-1.5 text-sm text-slate-600">
            Enter materials and the amounts you know. Mass fractions, moles and ratios are calculated as you type — no reaction needed for mixtures and dilutions.
          </p>
          <button className="btn-primary mt-4" onClick={quick}>
            Start quick calculation <ArrowRight size={15} />
          </button>
        </section>
        <section className="rounded-xl border border-slate-200 p-5">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Target size={18} className="text-teal-700" /> Design formulation
          </div>
          <p className="mt-1.5 text-sm text-slate-600">Set targets — batch size, functional-group ratio, crosslinker share, catalyst loading — and PolyLab calculates how much to weigh.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_7rem]">
            <input className="field" placeholder="Name (optional)" aria-label="Formulation name" value={name} onChange={(e) => setName(e.target.value)} />
            <select className="field" aria-label="Reaction" value={model} onChange={(e) => setModel(e.target.value)}>
              <option value="">Reaction…</option>
              <option value="none">No reaction (mixture)</option>
              {families.map((fam) => (
                <optgroup key={fam} label={fam}>
                  {REACTION_MODELS.filter((x) => x.family === fam && x.id !== 'none').map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                      {!isPredictive(x) ? ' (amounts only)' : ''}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-sm text-slate-500">
              <NumberField className="field w-full" value={batch} onCommit={setBatch} ariaLabel="Batch size (g)" />g
            </label>
          </div>
          <button className="btn-primary mt-3" onClick={design}>
            Create <ArrowRight size={15} />
          </button>
        </section>
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section>
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent</h2>
            {db.formulations.length > 0 && (
              <button className="text-sm text-teal-800 hover:underline" onClick={() => navigate({ page: 'saved' })}>
                All saved projects ({db.formulations.length}) →
              </button>
            )}
          </div>
          {recent.length === 0 ? (
            <p className="py-6 text-sm text-slate-500">Nothing yet. Your formulations are saved automatically {WHERE}.</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {recent.map((f) => {
                  const st = statusWord(f);
                  return (
                    <tr key={f.id} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => navigate({ page: 'workspace', id: f.id })}>
                      <td className="py-2.5 pr-3">
                        <button className="text-left font-medium text-slate-900" onClick={() => navigate({ page: 'workspace', id: f.id })}>
                          {f.name}
                        </button>
                        {f.sampleId && <span className="ml-2 text-xs text-slate-500">{f.sampleId}</span>}
                      </td>
                      <td className="hidden py-2.5 pr-3 text-slate-500 sm:table-cell">{reactionLabel(f)}</td>
                      <td className={`py-2.5 pr-3 ${st.cls}`}>{st.text}</td>
                      <td className="py-2.5 text-right text-xs text-slate-500">{new Date(f.updatedAt).toLocaleDateString()}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
        <section>
          <h2 className="mb-2 text-sm font-semibold text-slate-900">Examples</h2>
          <ul className="space-y-1">
            {TEMPLATES.map((t) => (
              <li key={t.id}>
                <button onClick={() => fromTemplate(t.id)} className="w-full rounded-md px-2 py-1.5 text-left hover:bg-slate-50" title={t.description}>
                  <div className="text-sm text-slate-800">{t.title}</div>
                  <div className="line-clamp-1 text-xs text-slate-500">{t.description}</div>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
