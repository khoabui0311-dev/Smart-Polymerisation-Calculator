import { useMemo, useRef, useState } from 'react';
import { WHERE } from '../platform';
import { Copy, Trash2, Upload, FolderOpen, GitCompare } from 'lucide-react';
import { useStore } from '../store';
import { calculate, uid, nowIso, type Formulation } from '../../engine';
import { formulationFileSchema } from '../../storage/db';
import { Empty, Modal, PageHeader } from '../components/ui';
import { reactionLabel, statusWord } from './Home';

export function SavedPage() {
  const { db, navigate, duplicate, deleteFormulation, addFormulations, setSettings } = useStore();
  const groupBy = db.settings.savedGroupBy ?? 'project';
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [compare, setCompare] = useState(false);
  const [msg, setMsg] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const list = useMemo(
    () =>
      [...db.formulations]
        .filter((f) => !q || [f.name, f.sampleId, f.description, f.seriesLabel, f.project, reactionLabel(f)].some((x) => x?.toLowerCase().includes(q.toLowerCase())))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [db.formulations, q],
  );
  const statuses = useMemo(() => new Map(list.map((f) => [f.id, statusWord(f)])), [list]);
  // Group by project (default), reaction system or series; series members stay together inside a group.
  const groups = useMemo(() => {
    const keyOf = (f: Formulation): string | undefined =>
      groupBy === 'project' ? f.project?.trim() || 'No project' : groupBy === 'reaction' ? reactionLabel(f) : groupBy === 'series' ? f.seriesLabel : undefined;
    const out: { label?: string; items: Formulation[] }[] = [];
    const byKey = new Map<string, Formulation[]>();
    for (const f of list) {
      const k = keyOf(f);
      if (k === undefined) {
        out.push({ items: [f] });
        continue;
      }
      if (!byKey.has(k)) {
        byKey.set(k, []);
        out.push({ label: k, items: byKey.get(k)! });
      }
      byKey.get(k)!.push(f);
    }
    if (groupBy !== 'series' && groupBy !== 'none')
      for (const g of out) g.items.sort((a, b) => (a.seriesLabel ?? '').localeCompare(b.seriesLabel ?? '') || b.updatedAt.localeCompare(a.updatedAt));
    return out;
  }, [list, groupBy]);
  const groupWord = groupBy === 'project' ? 'Project' : groupBy === 'reaction' ? 'Reaction' : 'Series';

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
        subtitle={`Everything is saved automatically ${WHERE}. Tick two or more to compare. Make a backup from Settings now and then.`}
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
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input className="field max-w-sm" placeholder="Search name, sample ID, project, series…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search formulations" />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Group by
          <select className="field w-auto" value={groupBy} onChange={(e) => setSettings({ savedGroupBy: e.target.value as typeof groupBy })}>
            <option value="project">Project</option>
            <option value="reaction">Reaction system</option>
            <option value="series">Series</option>
            <option value="none">Nothing (newest first)</option>
          </select>
        </label>
      </div>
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
                {groupBy !== 'project' && <th className="th">Project</th>}
                {groupBy !== 'reaction' && <th className="th">Reaction</th>}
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
                          {groupWord}: {g.label} · {g.items.length} formulation{g.items.length === 1 ? '' : 's'}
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
                    <button className={`text-left font-medium text-slate-900 hover:underline ${g.label ? 'pl-3' : ''}`} onClick={() => navigate({ page: 'workspace', id: f.id })}>
                      {f.name}
                    </button>
                    {f.seriesLabel && groupBy !== 'series' && <span className="ml-2 text-xs text-slate-500">{f.seriesLabel}</span>}
                  </td>
                  <td className="td">{f.sampleId ?? ''}</td>
                  {groupBy !== 'project' && <td className="td text-slate-600">{f.project ?? ''}</td>}
                  {groupBy !== 'reaction' && <td className="td text-slate-600">{reactionLabel(f)}</td>}
                  <td className={`td ${statuses.get(f.id)?.cls}`}>{statuses.get(f.id)?.text}</td>
                  <td className="td">{f.history.length}</td>
                  <td className="td">{f.actuals.length}</td>
                  <td className="td whitespace-nowrap text-xs" title={new Date(f.updatedAt).toLocaleString()}>{shortDate(f.updatedAt)}</td>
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

/** "14:05" today, "3 Dec 14:05" this year, otherwise "3 Dec 2025". */
export function shortDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `Today ${time}`;
  if (d.getFullYear() === now.getFullYear()) return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${time}`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

type CmpBasis = 'g' | 'wt' | 'mmol';

function CompareModal({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const { db } = useStore();
  const [basis, setBasis] = useState<CmpBasis>('g');
  const [onlyDiff, setOnlyDiff] = useState(false);
  const fs = ids.map((id) => db.formulations.find((f) => f.id === id)).filter(Boolean) as Formulation[];
  const results = fs.map((f) => calculate(f));
  // union of components by library id (or name)
  const keyOf = (l: Formulation['lines'][number]) => l.libraryId ?? l.chemical.name;
  const comps = [...new Map(fs.flatMap((f) => f.lines.map((l) => [keyOf(l), l.chemical.abbreviation || l.chemical.name] as const))).entries()];
  const fmt = (v: number) => (basis === 'wt' ? `${v.toFixed(2)} %` : Math.abs(v) >= 1000 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(3) : v.toPrecision(5));
  type Row = { key: string; label: string; cells: string[]; kind?: 'meta' | 'total' };
  const rows: Row[] = [
    { key: 'sid', label: 'Sample ID', cells: fs.map((f) => f.sampleId ?? ''), kind: 'meta' },
    { key: 'proj', label: 'Project', cells: fs.map((f) => f.project ?? ''), kind: 'meta' },
    { key: 'rx', label: 'Reaction', cells: fs.map((f) => reactionLabel(f)), kind: 'meta' },
    ...comps.map(([k, name]) => ({
      key: k,
      label: name,
      cells: fs.map((f, i) => {
        const j = f.lines.findIndex((l) => keyOf(l) === k);
        if (j < 0) return '';
        const a = results[i].evaluation?.lines[j];
        if (!a) return '—';
        const v = basis === 'g' ? a.mass : basis === 'wt' ? a.wtPercentTotal : a.moles !== undefined ? a.moles * 1000 : undefined;
        return v === undefined ? 'no M' : fmt(v);
      }),
    })),
    {
      key: 'total',
      label: 'Total (g)',
      kind: 'total',
      cells: results.map((r) => (r.evaluation ? fmt(r.evaluation.totals.total) : 'not solved')),
    },
    {
      key: 'ratio',
      label: 'Stoichiometric ratio (exact, from the recipe)',
      cells: fs.map((f, i) =>
        f.reactions
          .map((r) => {
            const t = results[i].evaluation?.reactions[r.id];
            return t?.ratio !== undefined ? `${t.ratioName} ${t.ratio.toPrecision(5)}` : '';
          })
          .filter(Boolean)
          .join('; '),
      ),
    },
    {
      key: 'gel',
      label: 'Gel conversion (ideal theory)',
      cells: results.map((r) => {
        const it = r.reactions?.[0]?.sections.flatMap((s) => s.items).find((x) => x.key === 'pAc' || x.key === 'gel');
        return it?.value !== undefined ? it.value.toPrecision(4) : (it?.text ?? '');
      }),
    },
  ];
  const differs = (r: Row) => new Set(r.cells).size > 1;
  const shown = onlyDiff ? rows.filter((r) => differs(r) || r.kind === 'total') : rows;
  return (
    <Modal title="Compare formulations" onClose={onClose} wide>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-sm">
        <div role="radiogroup" aria-label="Show amounts as" className="flex items-center gap-1">
          <span className="mr-1 text-slate-600">Amounts as</span>
          {(
            [
              ['g', 'mass (g)'],
              ['wt', 'wt% of total'],
              ['mmol', 'mmol'],
            ] as const
          ).map(([b, t]) => (
            <button key={b} role="radio" aria-checked={basis === b} className={`btn !py-1 ${basis === b ? '!border-teal-600 !bg-teal-50 text-teal-800' : ''}`} onClick={() => setBasis(b)}>
              {t}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-slate-600">
          <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} /> Only rows that differ
        </label>
        <span className="text-xs text-slate-500"><span className="inline-block h-3 w-3 rounded-sm bg-amber-100 align-middle" /> differs between formulations</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50">
            <tr>
              <th className="th text-left">Component ({basis === 'g' ? 'g' : basis === 'wt' ? 'wt%' : 'mmol'})</th>
              {fs.map((f) => (
                <th key={f.id} className="th">
                  {f.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((r) => (
              <tr key={r.key} className={`${r.kind === 'total' ? 'bg-slate-50 font-semibold' : ''} ${differs(r) ? 'bg-amber-50' : ''}`} data-differs={differs(r) || undefined}>
                <td className={`td ${r.kind === 'meta' ? 'text-slate-500' : ''}`}>{r.label}</td>
                {r.cells.map((c, i) => (
                  <td key={i} className={`td ${r.kind === 'meta' ? '' : 'num'}`}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">Blank: the material is not in that formulation. Gel conversion is the ideal Flory–Stockmayer value; real systems can deviate either way.</p>
    </Modal>
  );
}
