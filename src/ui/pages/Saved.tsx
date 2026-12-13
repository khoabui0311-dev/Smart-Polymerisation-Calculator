import { useMemo, useRef, useState } from 'react';
import { WHERE } from '../platform';
import { Copy, Trash2, Upload, FolderOpen, GitCompare } from 'lucide-react';
import { useStore } from '../store';
import { calculate, uid, nowIso, type Formulation } from '../../engine';
import { formulationFileSchema } from '../../storage/db';
import { Empty, Modal, PageHeader } from '../components/ui';
import { reactionLabel, statusWord } from './Home';

export function SavedPage() {
  const { db, navigate, duplicate, deleteFormulation, addFormulations } = useStore();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [compare, setCompare] = useState(false);
  const [msg, setMsg] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const list = useMemo(
    () =>
      [...db.formulations]
        .filter((f) => !q || [f.name, f.sampleId, f.description, f.seriesLabel].some((x) => x?.toLowerCase().includes(q.toLowerCase())))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [db.formulations, q],
  );
  const statuses = useMemo(() => new Map(list.map((f) => [f.id, statusWord(f)])), [list]);
  // Group series members together under their series label; other formulations stand alone.
  const groups = useMemo(() => {
    const out: { label?: string; items: Formulation[] }[] = [];
    const bySeries = new Map<string, Formulation[]>();
    for (const f of list) {
      if (f.seriesLabel) {
        if (!bySeries.has(f.seriesLabel)) {
          bySeries.set(f.seriesLabel, []);
          out.push({ label: f.seriesLabel, items: bySeries.get(f.seriesLabel)! });
        }
        bySeries.get(f.seriesLabel)!.push(f);
      } else out.push({ items: [f] });
    }
    return out;
  }, [list]);

  const importFile = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      const parsed = formulationFileSchema.safeParse(data);
      if (!parsed.success) throw new Error('Not a PolyLab formulation file (expected kind "polylab-formulation").');
      const f = parsed.data.formulation as unknown as Formulation;
      const exists = db.formulations.some((x) => x.id === f.id);
      const g: Formulation = exists ? { ...f, id: uid('f'), name: `${f.name} (imported)`, updatedAt: nowIso() } : f;
      addFormulations([g]);
      setMsg(`Imported “${g.name}”.`);
    } catch (e) {
      setMsg(`Import failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <div className="mx-auto max-w-[1180px] px-4 pb-20 pt-8 sm:px-8">
      <PageHeader
        title="Saved projects"
        subtitle={`Everything is saved automatically ${WHERE}. Series are grouped together. Make a backup from Settings now and then.`}
        actions={
          <>
            <button className="btn" disabled={sel.length < 2} onClick={() => setCompare(true)}>
              <GitCompare size={15} /> Compare ({sel.length})
            </button>
            <button className="btn" onClick={() => fileRef.current?.click()}>
              <Upload size={15} /> Import JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) importFile(file);
                e.target.value = '';
              }}
            />
          </>
        }
      />
      {msg && <div className="mb-3 rounded-md bg-slate-50 px-3 py-2 text-sm">{msg}</div>}
      <input className="field mb-3 max-w-sm" placeholder="Search name, sample ID, series…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search formulations" />
      {list.length === 0 ? (
        <Empty>No formulations yet.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200">
              <tr>
                <th className="th w-8"><span className="sr-only">Select</span></th>
                <th className="th">Name</th>
                <th className="th">Sample ID</th>
                <th className="th">Reaction</th>
                <th className="th">Status</th>
                <th className="th">Versions</th>
                <th className="th">Lab records</th>
                <th className="th">Updated</th>
                <th className="th"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {groups.flatMap((g) => [
                ...(g.label
                  ? [
                      <tr key={`s-${g.label}`}>
                        <td></td>
                        <td colSpan={8} className="pb-1 pt-4 text-xs font-semibold text-slate-500">
                          Series: {g.label} · {g.items.length} formulations
                        </td>
                      </tr>,
                    ]
                  : []),
                ...g.items.map((f) => (
                <tr key={f.id} className="hover:bg-slate-50">
                  <td className="td">
                    <input type="checkbox" checked={sel.includes(f.id)} onChange={(e) => setSel(e.target.checked ? [...sel, f.id] : sel.filter((x) => x !== f.id))} aria-label={`Select ${f.name}`} />
                  </td>
                  <td className="td">
                    <button className={`font-medium text-slate-900 hover:underline ${f.seriesLabel ? "pl-3" : ""}`} onClick={() => navigate({ page: 'workspace', id: f.id })}>
                      {f.name}
                    </button>
                  </td>
                  <td className="td">{f.sampleId ?? ''}</td>
                  <td className="td text-slate-600">{reactionLabel(f)}</td>
                  <td className={`td ${statuses.get(f.id)?.cls}`}>{statuses.get(f.id)?.text}</td>
                  <td className="td">{f.history.length}</td>
                  <td className="td">{f.actuals.length}</td>
                  <td className="td text-xs">{new Date(f.updatedAt).toLocaleString()}</td>
                  <td className="td whitespace-nowrap text-right">
                    <button className="btn-ghost" onClick={() => navigate({ page: 'workspace', id: f.id })} aria-label="Open">
                      <FolderOpen size={14} />
                    </button>
                    <button className="btn-ghost" onClick={() => duplicate(f.id)} aria-label="Duplicate">
                      <Copy size={14} />
                    </button>
                    <button
                      className="btn-ghost text-red-600"
                      onClick={() => confirm(`Delete "${f.name}"? This cannot be undone.`) && deleteFormulation(f.id)}
                      aria-label="Delete"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      )}
      {compare && <CompareModal ids={sel} onClose={() => setCompare(false)} />}
    </div>
  );
}

function CompareModal({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const { db } = useStore();
  const fs = ids.map((id) => db.formulations.find((f) => f.id === id)).filter(Boolean) as Formulation[];
  const results = fs.map((f) => calculate(f));
  // union of components by library id (or name)
  const keyOf = (l: Formulation['lines'][number]) => l.libraryId ?? l.chemical.name;
  const comps = [...new Map(fs.flatMap((f) => f.lines.map((l) => [keyOf(l), l.chemical.abbreviation || l.chemical.name] as const))).entries()];
  return (
    <Modal title="Compare formulations" onClose={onClose} wide>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50">
            <tr>
              <th className="th">Component (mass, g / wt%)</th>
              {fs.map((f) => (
                <th key={f.id} className="th">
                  {f.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {comps.map(([k, name]) => (
              <tr key={k}>
                <td className="td">{name}</td>
                {fs.map((f, i) => {
                  const j = f.lines.findIndex((l) => keyOf(l) === k);
                  const a = j >= 0 ? results[i].evaluation?.lines[j] : undefined;
                  return (
                    <td key={f.id} className="td num">
                      {a ? `${a.mass.toFixed(4)} / ${a.wtPercentTotal.toFixed(2)} %` : j >= 0 ? '—' : ''}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="bg-slate-50 font-semibold">
              <td className="td">Total (g)</td>
              {results.map((r, i) => (
                <td key={i} className="td num">
                  {r.evaluation?.totals.total.toFixed(4) ?? r.solve.status}
                </td>
              ))}
            </tr>
            <tr>
              <td className="td">Stoichiometric ratio</td>
              {fs.map((f, i) => (
                <td key={f.id} className="td num">
                  {f.reactions
                    .map((r) => {
                      const t = results[i].evaluation?.reactions[r.id];
                      return t?.ratio !== undefined ? `${t.ratioName} ${t.ratio.toPrecision(5)}` : '';
                    })
                    .filter(Boolean)
                    .join('; ')}
                </td>
              ))}
            </tr>
            <tr>
              <td className="td">Ideal gel conversion (limiting)</td>
              {results.map((r, i) => {
                const it = r.reactions?.[0]?.sections.flatMap((s) => s.items).find((x) => x.key === 'pAc' || x.key === 'gel');
                return (
                  <td key={i} className="td num">
                    {it?.value !== undefined ? it.value.toPrecision(4) : (it?.text ?? '')}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
