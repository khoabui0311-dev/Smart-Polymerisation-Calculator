import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { METHODS, methodById, methodContext, carothersExample, floryExample } from '../methodsLibrary';
import { REACTION_MODELS, calculate, formatSig, type ResultKind } from '../../engine';
import { KIND_HELP, KindBadge, PageHeader } from '../components/ui';

const STATUS_STYLE: Record<string, string> = {
  validated: 'bg-emerald-100 text-emerald-800',
  implemented: 'bg-sky-100 text-sky-800',
  experimental: 'bg-amber-100 text-amber-800',
  planned: 'bg-slate-100 text-slate-600',
  unsupported: 'bg-rose-100 text-rose-700',
};

const KINDS: ResultKind[] = ['exact', 'theoretical', 'empirical', 'unknown'];

function TeachingExample({id}:{id:string}){
  const [r,setR]=useState(.95),[p,setP]=useState(.98);
  const [q,setQ]=useState(1.05),[a,setA]=useState(2),[b,setB]=useState(3);
  const xn=carothersExample(r,p);
  const g=floryExample(q,a,b);
  const pct=(v:number)=>Number.isFinite(v)?(100*v).toFixed(2)+'%':'—';
  if(id==='carothers')return <section className="rounded border border-slate-200 p-3 space-y-3" aria-label="Carothers interactive example">
    <h3 className="text-sm font-semibold">Try the ideal linear model</h3>
    <label className="block text-sm">Stoichiometric balance r: <strong>{r.toFixed(2)}</strong><input className="block w-full accent-teal-700" type="range" min=".5" max="1" step=".01" value={r} onChange={e=>setR(Number(e.target.value))}/></label>
    <label className="block text-sm">Limiting conversion p: <strong>{p.toFixed(3)}</strong><input className="block w-full accent-teal-700" type="range" min="0" max=".999" step=".001" value={p} onChange={e=>setP(Number(e.target.value))}/></label>
    <p className="text-sm">Number-average degree of polymerization: <strong className="num text-xl" data-example-xn>{formatSig(xn,5)}</strong></p>
    <svg role="img" aria-label="Degree of polymerization versus conversion, displayed up to Xn 100" viewBox="0 0 340 190" className="w-full max-w-[500px]">
      {[0,25,50,75,100].map(v=><g key={v}><line x1="36" x2="320" y1={162-v*1.35} y2={162-v*1.35} stroke="#dbe3eb"/><text x="31" y={166-v*1.35} textAnchor="end" fontSize="10" fill="#475569">{v}</text></g>)}
      <path d="M36 22 V162 H320" fill="none" stroke="#64748b"/>
      <path d={Array.from({length:250},(_,i)=>{const pp=i/249*.999;return (i?'L':'M')+(36+284*pp)+' '+(162-Math.min(100,carothersExample(r,pp))*1.35)}).join(' ')} fill="none" stroke="#23568f" strokeWidth="2"/>
      <circle cx={36+284*p} cy={162-1.35*Math.min(100,xn)} r="4" fill="#397a65"/>
      <text x="36" y="176" fontSize="10" fill="#475569">0%</text><text x="320" y="176" textAnchor="end" fontSize="10" fill="#475569">100%</text><text x="178" y="187" textAnchor="middle" fontSize="10" fill="#475569">Conversion</text>
    </svg>
    <p className="text-xs text-slate-600">Chart capped at X̄n=100 for readability; the numerical result is not capped. Educational example, independent of the recipe.</p>
  </section>;
  if(id==='flory-stockmayer')return <section className="rounded border border-slate-200 p-3 space-y-3" aria-label="Flory Stockmayer interactive example">
    <h3 className="text-sm font-semibold">Try a pure A_f + B_g system</h3>
    <label className="block text-sm">Initial site ratio B:A: <strong>{q.toFixed(2)}</strong><input className="block w-full accent-teal-700" type="range" min=".25" max="2" step=".01" value={q} onChange={e=>setQ(Number(e.target.value))}/></label>
    <div className="grid grid-cols-2 gap-2">
      <label className="text-sm">Functionality A<select className="field mt-1 w-full" value={a} onChange={e=>setA(Number(e.target.value))}>{[1,2,3,4,5,6].map(x=><option key={x}>{x}</option>)}</select></label>
      <label className="text-sm">Functionality B<select className="field mt-1 w-full" value={b} onChange={e=>setB(Number(e.target.value))}>{[1,2,3,4,5,6].map(x=><option key={x}>{x}</option>)}</select></label>
    </div>
    <div className="grid grid-cols-2 gap-2 text-sm" data-example-flory><div className="rounded bg-slate-50 p-2">A at gel<br/><strong className="num text-xl">{g.reachable?pct(g.pA):'—'}</strong></div><div className="rounded bg-slate-50 p-2">B at gel<br/><strong className="num text-xl">{g.reachable?pct(g.pB):'—'}</strong></div></div>
    <p className="text-xs text-slate-600">{!g.reachable?'Ideal branching threshold cannot be reached at this ratio.':g.pLim>=1-1e-12?'Critical threshold only at the ideal complete-conversion limit; no finite post-gel interval.':'Both conversions describe the same ideal branching threshold.'} Educational example, independent of the recipe.</p>
  </section>;
  return null;
}

export function MethodsPage() {
  const {route, navigate, getFormulation}=useStore();
  const context=route.page==='methods'?route:undefined;
  const [selected,setSelected]=useState(methodById(context?.topic)?.id??METHODS[0].id);
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState('All methods');
  const [open, setOpen] = useState<string>();
  const method=methodById(selected)!;
  const f=context?.formulationId?getFormulation(context.formulationId):undefined;
  const res=useMemo(()=>f?calculate(f):undefined,[f]);
  const reaction=f?.reactions.find(x=>x.id===context?.reactionId);
  const trace=res&&reaction?methodContext(selected,res,reaction):undefined;
  const categories=['All methods',...new Set(METHODS.map(m=>m.category))];
  const matching=METHODS.filter(m=>(category==='All methods'||m.category===category)&&[m.title,m.category,m.variables,m.equation].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const families = [...new Set(REACTION_MODELS.map((m) => m.family))];
  return (
    <div className="mx-auto max-w-[1180px] space-y-6 px-4 pb-20 pt-8 sm:px-8">
      <PageHeader title="Theory & Methods" subtitle="Scientific methods used by PolyLab: equations, worked examples and limitations." actions={f&&<button className="btn" onClick={()=>navigate({page:'workspace',id:f.id,tab:'analysis'})}>Back to formulation analysis</button>} />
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
      <section className="card p-4" aria-label="Scientific method library">
        <h2 className="mb-3 font-semibold">Core equations</h2>
        <div className="grid gap-4 md:grid-cols-[minmax(190px,1fr)_minmax(0,2.4fr)]">
          <div className="space-y-2">
            <input className="field w-full" aria-label="Search methods" placeholder="Search equations or methods…" value={query} onChange={e=>setQuery(e.target.value)}/>
            <select className="field w-full" aria-label="Method category" value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select>
            <div className="space-y-1">
              {matching.map(m=><button key={m.id} className={'block w-full rounded px-2 py-2 text-left text-sm '+(m.id===selected?'bg-slate-100 font-semibold text-slate-900':'text-slate-700 hover:bg-slate-50')} aria-pressed={m.id===selected} onClick={()=>setSelected(m.id)}>{m.title}</button>)}
              {!matching.length&&<p className="text-sm text-slate-600">No matching methods.</p>}
            </div>
          </div>
          <article className="min-w-0 space-y-3 border-slate-200 md:border-l md:pl-4" data-method-id={method.id}>
            <p className="text-xs font-medium text-slate-600">{method.category}</p>
            <h2 className="text-lg font-semibold text-slate-900">{method.title}</h2>
            <div className="rounded bg-slate-50 p-3 font-mono text-sm break-words" data-method-equation>{method.equation}</div>
            <div><h3 className="text-sm font-semibold">Variables & units</h3><p className="text-sm text-slate-700">{method.variables}</p></div>
            <div><h3 className="text-sm font-semibold">Applicability & assumptions</h3><p className="text-sm text-slate-700">{method.assumptions}</p></div>
            <div><h3 className="text-sm font-semibold">Worked example</h3><p className="text-sm text-slate-700">{method.example}</p></div>
            {trace&&<section className="rounded border border-slate-200 p-3 space-y-2" aria-label="Your formulation calculation" data-method-context>
              <h3 className="text-sm font-semibold">Your formulation · {f?.name} / {reaction?.name}</h3>
              <p className="text-sm text-slate-700" data-method-substitution>{trace.explanation}</p>
              {trace.rows.length>0&&<dl className="space-y-1 text-sm">{trace.rows.map(x=><div key={x.key} className="flex flex-wrap justify-between gap-2 border-b border-slate-100"><dt>{x.label}</dt><dd className="num">{x.value!==undefined&&Number.isFinite(x.value)?formatSig(x.value,6)+' '+(x.unit??''):x.text??'Unavailable'}</dd></div>)}</dl>}
              <p className="text-xs text-slate-600">Calculated from the saved recipe and its selected reaction state, not the educational example.</p>
            </section>}
            <TeachingExample key={selected} id={selected}/>
            <div><h3 className="text-sm font-semibold">References</h3><p className="text-sm text-slate-700">{method.reference}</p></div>
          </article>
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
                  <button className="flex w-full items-center justify-between gap-2 text-left text-sm" aria-expanded={open===m.id} onClick={() => setOpen(open === m.id ? undefined : m.id)}>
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
