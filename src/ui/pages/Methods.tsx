import { useState } from 'react';
import { REACTION_MODELS, type ResultKind } from '../../engine';
import { KIND_HELP, KindBadge, PageHeader } from '../components/ui';

const STATUS_STYLE: Record<string, string> = {
  validated: 'bg-emerald-100 text-emerald-800',
  implemented: 'bg-sky-100 text-sky-800',
  experimental: 'bg-amber-100 text-amber-800',
  planned: 'bg-slate-100 text-slate-600',
  unsupported: 'bg-rose-100 text-rose-700',
};

const EQUATIONS: { title: string; eq: string; where: string; valid: string }[] = [
  {
    title: 'Functional-group equivalents',
    eq: 'eq_i = m_i · w_material · w_solids · purity · f_i / M_i   (or m_i · … / EW_i)',
    where: 'EW given “as supplied” already contains the purity/solids and is not corrected twice. f_i is the number of reactive sites of the group in the selected reaction (e.g. primary amine: 2 N–H sites for epoxy, 1 site for vinylogous urethane; tertiary amine: 0).',
    valid: 'Exact arithmetic on the stated properties.',
  },
  {
    title: 'Stoichiometric imbalance',
    eq: 'r = eq_limiting / eq_excess ≤ 1',
    where: 'Ratios are quoted as the model convention (e.g. N–H : epoxide).',
    valid: 'Exact.',
  },
  {
    title: 'Carothers (linear step growth)',
    eq: 'X̄n = (1 + r) / (1 + r − 2 r p)',
    where: 'p = conversion of the limiting group. Only for difunctional (linear) systems; monofunctional species handled by molecule counting.',
    valid: 'Theoretical: equal reactivity, no cyclization, no side reactions.',
  },
  {
    title: 'Molecule counting (any step system)',
    eq: 'X̄n = N₀ / (N₀ − bonds),  M̄n = (m₀ − m_byproduct) / (N₀ − bonds)',
    where: 'Valid pre-gel only.',
    valid: 'Theoretical.',
  },
  {
    title: 'Flory–Stockmayer gel point (A + B)',
    eq: 'p_A,c · p_B,c · (f_w,A − 1)(f_w,B − 1) = 1  →  p_limiting,c = 1 / √(r · B_lim · B_ex),  B = Σ n f(f−1) / Σ n f',
    where: 'B uses weight-average functionality of the group populations; mixtures of mono/di/multifunctional species included. If p_c > 1 no gel can form.',
    valid: 'Theoretical: ideal, no intramolecular loops, equal reactivity. Gel point ≠ vitrification ≠ full cure.',
  },
  {
    title: 'Macosko–Miller (pre- and post-gel)',
    eq: 'Pre-gel M̄w; post-gel P(F_A^out), P(F_B^out) from the fixed-point equations; sol fraction, elastically effective junctions (≥ 3 arms), strands ν and cycle rank ξ.',
    where: 'Elastic strand concentration ν (mol/g), M_c = 1/ν. Nominal crosslink density (from formulation) is reported separately from the effective (MM) one.',
    valid: 'Theoretical.',
  },
  {
    title: 'Ideal rubber elasticity (optional)',
    eq: 'G_affine = ν ρ R T,  G_phantom = ξ ρ R T,  E ≈ 3G',
    where: 'Only shown when network density and temperature are entered.',
    valid: 'Theoretical; not applicable to glassy, filled, liquid-crystalline or dynamic networks below their rubbery plateau.',
  },
  {
    title: 'Mayo–Lewis terminal model',
    eq: 'F₁ = (r₁ f₁² + f₁ f₂) / (r₁ f₁² + 2 f₁ f₂ + r₂ f₂²); composition drift by Skeist integration',
    where: 'Reactivity ratios are user-supplied (empirical). Feed composition ≠ copolymer composition.',
    valid: 'Empirical.',
  },
  {
    title: 'Controlled / living polymerization',
    eq: 'M̄n,th = M_CTA + Σ p_i · (n_i / n_CTA) · M_i',
    where: 'Per-monomer conversions; RAFT livingness optionally with initiator-derived chains 2 f n_I (1 − e^(−k_d t)).',
    valid: 'Theoretical (ideal living). Dispersity is not predicted.',
  },
];

const KINDS: ResultKind[] = ['exact', 'theoretical', 'empirical', 'unknown'];

export function MethodsPage() {
  const [open, setOpen] = useState<string>();
  const families = [...new Set(REACTION_MODELS.map((m) => m.family))];
  return (
    <div className="mx-auto max-w-[1180px] space-y-6 px-4 pb-20 pt-8 sm:px-8">
      <PageHeader title="Scientific methods" subtitle="Equations, assumptions, applicability and validation status of every model. Full derivations: SCIENTIFIC_METHODS.md and VALIDATION_REPORT.md in the repository." />
      <section className="card p-4">
        <h2 className="mb-2 font-semibold">How results are classified</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {KINDS.map((k) => (
            <div key={k} className="flex items-start gap-2 text-sm">
              <KindBadge kind={k} /> <span>{KIND_HELP[k]}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="card p-4">
        <h2 className="mb-2 font-semibold">Core equations</h2>
        <div className="space-y-3">
          {EQUATIONS.map((e) => (
            <div key={e.title} className="border-b border-slate-100 pb-2 text-sm last:border-0">
              <div className="font-medium">{e.title}</div>
              <div className="my-1 rounded bg-slate-50 px-2 py-1 font-mono text-xs">{e.eq}</div>
              <div className="text-slate-600">{e.where}</div>
              <div className="text-xs text-slate-500">{e.valid}</div>
            </div>
          ))}
        </div>
      </section>
      <section className="card p-4">
        <h2 className="mb-2 font-semibold">Reaction model registry</h2>
        <p className="mb-3 text-xs text-slate-500">
          Status: <b>validated</b> — checked against analytical reference cases in the automated test suite; <b>implemented</b> — implemented with standard equations, limited reference cases; <b>experimental</b>; <b>planned</b> —
          formulation arithmetic only, no predictions exposed.
        </p>
        {families.map((fam) => (
          <div key={fam} className="mb-3">
            <h3 className="text-sm font-semibold text-slate-700">{fam}</h3>
            <div className="divide-y divide-slate-100">
              {REACTION_MODELS.filter((m) => m.family === fam).map((m) => (
                <div key={m.id} className="py-1.5">
                  <button className="flex w-full items-center justify-between gap-2 text-left text-sm" onClick={() => setOpen(open === m.id ? undefined : m.id)}>
                    <span>{m.name}</span>
                    <span className={`rounded px-1.5 py-px text-[11px] font-semibold ${STATUS_STYLE[m.status]}`}>{m.status}</span>
                  </button>
                  {open === m.id && (
                    <div className="mt-2 grid gap-3 rounded bg-slate-50 p-3 text-xs md:grid-cols-2">
                      <div className="md:col-span-2 text-slate-700">{m.description}</div>
                      {m.sideA && (
                        <div>
                          <b>Side A ({m.sideA.label}):</b> {m.sideA.sites.map((s) => `${s.group} × ${s.sites}`).join(', ')}
                        </div>
                      )}
                      {m.sideB && (
                        <div>
                          <b>Side B ({m.sideB.label}):</b> {m.sideB.sites.map((s) => `${s.group} × ${s.sites}`).join(', ')}
                        </div>
                      )}
                      {m.byproduct && (
                        <div>
                          <b>Byproduct:</b> {m.byproduct.name} ({m.byproduct.M} g/mol per bond)
                        </div>
                      )}
                      <List title="Assumptions" items={m.assumptions} />
                      <List title="Limitations" items={m.limitations} />
                      <List title="Outputs" items={m.outputs} />
                      <List title="References" items={m.references} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <div className="font-semibold uppercase text-slate-500">{title}</div>
      <ul className="list-disc pl-4">
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </div>
  );
}
