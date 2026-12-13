import { FilePlus2, Sparkles, Clock, Beaker, Layers, ShieldCheck } from 'lucide-react';
import { useStore } from '../store';
import { TEMPLATES } from '../../engine/templates';
import { newFormulation, calculate } from '../../engine';

export function HomePage() {
  const { db, navigate, createFormulation } = useStore();
  const recent = [...db.formulations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6);
  const fromTemplate = (id: string) => {
    const t = TEMPLATES.find((x) => x.id === id)!;
    const f = t.build(db.library);
    createFormulation(f);
    navigate({ page: 'workspace', id: f.id });
  };
  const blank = () => {
    const f = newFormulation('Untitled formulation', 'none');
    createFormulation(f);
    navigate({ page: 'workspace', id: f.id });
  };
  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-6 rounded-xl bg-gradient-to-br from-slate-900 to-teal-900 p-6 text-white">
        <h1 className="text-2xl font-semibold">PolyLab AI — Polymer Formulation & Reaction Design Studio</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-300">
          Define targets — batch size, functional-group ratios, molar ratios, substitutions, loadings, solids content — and the constraint solver calculates every quantity. Results are labelled as
          exact, theoretical (idealized model), empirical, or requiring experiment.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-primary bg-teal-500 hover:bg-teal-400" onClick={blank}>
            <FilePlus2 size={16} /> New formulation
          </button>
          <button className="btn border-white/20 bg-white/10 text-white hover:bg-white/20" onClick={() => navigate({ page: 'library' })}>
            <Beaker size={16} /> Chemical library ({db.library.length})
          </button>
          <button className="btn border-white/20 bg-white/10 text-white hover:bg-white/20" onClick={() => navigate({ page: 'screening' })}>
            <Layers size={16} /> Screening series
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-slate-500">
            <Sparkles size={15} /> Start from an example
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {TEMPLATES.map((t) => (
              <button key={t.id} onClick={() => fromTemplate(t.id)} className="card p-3 text-left transition hover:border-teal-500 hover:shadow">
                <div className="font-semibold text-slate-800">{t.title}</div>
                <div className="mt-1 text-xs text-slate-500">{t.description}</div>
              </button>
            ))}
          </div>
        </section>
        <section>
          <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-slate-500">
            <Clock size={15} /> Recent formulations
          </h2>
          {recent.length === 0 ? (
            <p className="text-sm text-slate-500">No formulations yet.</p>
          ) : (
            <div className="card divide-y divide-slate-100">
              {recent.map((f) => {
                const status = calculate(f).solve.status;
                return (
                  <button key={f.id} onClick={() => navigate({ page: 'workspace', id: f.id })} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{f.name}</div>
                      <div className="text-xs text-slate-500">
                        {f.sampleId ? `${f.sampleId} · ` : ''}
                        {new Date(f.updatedAt).toLocaleString()}
                      </div>
                    </div>
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${status === 'solved' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{status}</span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="card mt-4 p-3 text-xs text-slate-600">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-700">
              <ShieldCheck size={14} /> Scientific principles
            </div>
            <ul className="list-disc space-y-0.5 pl-4">
              <li>Functionality is reaction-specific (TREN: 6 N–H to epoxides, 3 NH₂ to acetoacetates).</li>
              <li>Unknown properties stay unknown — calculations that need them are refused, not guessed.</li>
              <li>Conversion is never assumed complete unless you state it; limits are labelled.</li>
              <li>Nominal crosslinker content is never reported as an effective crosslink density.</li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
