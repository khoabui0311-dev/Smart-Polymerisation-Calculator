/**
 * Compare workspace: a full-width table of two or more formulations.
 *
 * Materials are aligned by a grade-aware identity (library entry + the properties that change
 * the amounts: M/Mn, EW/AHEW, purity, solids, groups), so two grades of the same material are
 * shown on separate rows instead of being silently merged. Every row uses one basis; values with
 * different bases are never placed in the same row.
 */
import { Fragment, useMemo, useState } from 'react';
import { ArrowLeft, Download, X } from 'lucide-react';
import type { Formulation, FormulationLine } from '../../engine/types';
import { calculate, describeConstraint, formatSig } from '../../engine';
import { toCSV, toXLSX, type Rows } from '../../io/export';
import { download, useStore } from '../store';
import { Empty } from '../components/ui';
import { reactionLabel, statusWord } from './Home';

type Basis = 'g' | 'wt' | 'mmol' | 'meq';
const BASIS_LABEL: Record<Basis, string> = { g: 'Mass (g)', wt: 'wt % of total', mmol: 'mmol', meq: 'Reactive equivalents (meq)' };

/** Properties that change the amounts calculated for a material. */
function gradeSignature(l: FormulationLine): string {
  const c = l.chemical;
  return JSON.stringify([c.supplier,c.lot,c.mn ?? c.mw, c.purity, c.solidsContent, c.ahew, c.groups.map((g) => [g.group, g.count, g.countKind, g.ew, g.ewBasis])]);
}
const identityOf = (l: FormulationLine) => l.libraryId ?? `name:${l.chemical.name.trim().toLowerCase()}`;

export function compareRows(fs: Formulation[], basis: Basis) {
  const results = fs.map((f) => calculate(f));
  // Material rows: identity → grade signatures (first seen order)
  const order: { key: string; label: string }[] = [];
  const grades = new Map<string, string[]>();
  for (const f of fs)
    for (const l of f.lines) {
      const id = identityOf(l);
      const sig = gradeSignature(l);
      if (!grades.has(id)) grades.set(id, []);
      const gs = grades.get(id)!;
      if (!gs.includes(sig)) {
        gs.push(sig);
        order.push({ key: `${id}|${sig}`, label: (l.chemical.abbreviation || l.chemical.name) + (l.chemical.lot ? ' · Lot ' + l.chemical.lot : '') });
      }
    }
  const labelled = order.map((o) => {
    const id = o.key.slice(0, o.key.lastIndexOf('|['));
    const gs = grades.get(id) ?? [];
    const n = gs.indexOf(o.key.slice(id.length + 1));
    return gs.length > 1 ? { ...o, label: `${o.label} (grade ${n + 1})`, note: 'different M, EW, purity or groups' } : { ...o, note: undefined as string | undefined };
  });
  const fmt = (v: number) => (basis === 'wt' ? v.toFixed(2) : Math.abs(v) >= 1e5 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(3) : formatSig(v, 5));

  type Row = { key: string; label: string; cells: string[]; kind: 'meta' | 'material' | 'total' | 'target' | 'ratio' | 'theory'; note?: string };
  const rows: Row[] = [
    { key: 'sid', label: 'Sample ID', cells: fs.map((f) => f.sampleId ?? ''), kind: 'meta' },
    { key: 'proj', label: 'Project', cells: fs.map((f) => f.project ?? ''), kind: 'meta' },
    { key: 'series', label: 'Series value', cells: fs.map((f) => (f.seriesVariable ? `${f.seriesVariable} = ${f.seriesValue}` : '')), kind: 'meta' },
    { key: 'rx', label: 'Reaction', cells: fs.map((f) => reactionLabel(f)), kind: 'meta' },
    { key: 'status', label: 'Status', cells: fs.map((f) => statusWord(f).text), kind: 'meta' },
    ...labelled.map((o) => ({
      key: o.key,
      label: o.label,
      note: o.note,
      kind: 'material' as const,
      cells: fs.map((f, i) => {
        const j = f.lines.findIndex((l) => `${identityOf(l)}|${gradeSignature(l)}` === o.key);
        if (j < 0) return '';
        const a = results[i].evaluation?.lines[j];
        if (!a) return '—';
        let v: number | undefined;
        if (basis === 'g') v = a.mass;
        else if (basis === 'wt') v = a.wtPercentTotal;
        else if (basis === 'mmol') v = a.moles !== undefined ? a.moles * 1000 : undefined;
        else {
          const eqs = Object.values(a.eq).flatMap((e) => [e.A, e.B, e.poly, e.cta]).filter((x): x is number => x !== undefined);
          v = eqs.length ? eqs.reduce((s, x) => s + x, 0) * 1000 : undefined;
        }
        return v === undefined ? (basis === 'meq' ? 'not reactive' : 'no M') : fmt(v);
      }),
    })),
    {
      key: 'total',
      label: basis === 'g' ? 'Total (g)' : 'Total batch (g)',
      kind: 'total',
      cells: results.map((r) => (r.evaluation ? formatSig(r.evaluation.totals.total, 6) : 'not solved')),
    },
    {
      key: 'ratio',
      label: 'Functional-group ratio (exact, from the recipe)',
      kind: 'ratio',
      cells: fs.map((f, i) =>
        f.reactions
          .map((r) => {
            const t = results[i].evaluation?.reactions[r.id];
            return t?.ratio !== undefined ? `${f.reactions.length > 1 ? `${r.name}: ` : ''}${t.ratioName} ${formatSig(t.ratio, 5)}` : '';
          })
          .filter(Boolean)
          .join('; '),
      ),
    },
    {
      key: 'targets',
      label: 'Targets and fixed amounts',
      kind: 'target',
      cells: fs.map((f) => f.constraints.map((c) => describeConstraint(c, f)).join('; ')),
    },
    {
      key: 'gel',
      label: 'Gel conversion (ideal theory)',
      kind: 'theory',
      cells: results.map((r) => {
        const it = r.reactions?.[0]?.sections.flatMap((s) => s.items).find((x) => x.key === 'pAc' || x.key === 'gel');
        return it?.value !== undefined ? formatSig(it.value, 4) : (it?.text ?? '');
      }),
    },
  ];
  return { rows, results };
}

export function ComparePage({ ids }: { ids: string[] }) {
  const { db, navigate } = useStore();
  const [basis, setBasis] = useState<Basis>('g');
  const [onlyDiff, setOnlyDiff] = useState(false);
  const fs = useMemo(() => ids.map((id) => db.formulations.find((f) => f.id === id)).filter((f): f is Formulation => !!f), [ids, db.formulations]);
  const { rows } = useMemo(() => compareRows(fs, basis), [fs, basis]);
  if (fs.length < 2)
    return (
      <div className="mx-auto max-w-3xl p-8">
        <Empty>
          Select two or more formulations in the Workspace to compare them.{' '}
          <button className="underline" onClick={() => navigate({ page: 'home' })}>
            Back to Workspace
          </button>
        </Empty>
      </div>
    );
  const differs = (r: (typeof rows)[number]) => new Set(r.cells).size > 1;
  const shown = onlyDiff ? rows.filter((r) => differs(r) || r.kind === 'total') : rows;
  const table: Rows = [[`Row (${BASIS_LABEL[basis]})`, ...fs.map((f) => f.name)], ...shown.map((r) => [r.label, ...r.cells])];
  const remove = (id: string) => navigate({ page: 'compare', ids: ids.filter((x) => x !== id) });

  return (
    <div className="mx-auto max-w-[1600px] px-4 pb-16 pt-4 sm:px-6">
      <button className="btn-ghost -ml-1.5 text-slate-500" onClick={() => navigate({ page: 'home' })}>
        <ArrowLeft size={15} /> Workspace
      </button>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-slate-900">Compare {fs.length} formulations</h1>
          <p className="text-sm text-slate-500">See what changes between recipes. Materials are matched by identity and grade; theory values are ideal predictions.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => download('comparison.csv', toCSV(table), 'text/csv;charset=utf-8')}>
            <Download size={15} /> CSV
          </button>
          <button className="btn" onClick={() => download('comparison.xlsx', toXLSX([{ name: 'Comparison', rows: table }]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}>
            <Download size={15} /> Excel
          </button>
        </div>
      </div>
      <div className="compare-toolbar mt-4 flex flex-wrap items-center gap-3 text-sm">
        <div role="radiogroup" aria-label="Amounts as" className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-slate-600">Amounts as</span>
          {(Object.keys(BASIS_LABEL) as Basis[]).map((b) => (
            <button key={b} role="radio" aria-checked={basis === b} className="chip" onClick={() => setBasis(b)}>
              {BASIS_LABEL[b]}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-slate-600">
          <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} /> Only rows that differ
        </label>
        <span className="text-xs text-slate-500">
          <span className="inline-block h-3 w-3 rounded-sm border border-amber-300 bg-amber-100 align-middle" /> differs
        </span>
      </div>
      <div className="mt-2 text-xs text-slate-600">{shown.length} of {rows.length} rows shown · {rows.filter(differs).length} rows differ (displayed values)</div>
      <div className="compare-sheet relative mt-2 max-h-[calc(100vh-15rem)] overflow-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full border-separate border-spacing-0 text-sm" data-compare>
          <thead>
            <tr>
              <th className="sticky left-0 top-0 z-20 min-w-[14rem] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-600">{BASIS_LABEL[basis]}</th>
              {fs.map((f) => (
                <th key={f.id} className="sticky top-0 z-10 min-w-[10rem] border-b border-slate-200 bg-slate-50 px-3 py-2 text-left align-bottom text-xs font-semibold text-slate-800">
                  <div className="flex items-start gap-1">
                    <button className="text-left hover:text-teal-800 hover:underline" onClick={() => navigate({ page: 'workspace', id: f.id })}>
                      {f.name}
                    </button>
                    {fs.length > 2 && (
                      <button className="icon-btn ml-auto shrink-0" aria-label={`Remove ${f.name} from the comparison`} title="Remove from comparison" onClick={() => remove(f.id)}>
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, k) => {
              const d = differs(r);
              const GROUP: Record<string, string> = { meta: 'Sample', material: `Materials — ${BASIS_LABEL[basis]}`, total: `Materials — ${BASIS_LABEL[basis]}`, target: 'Targets', ratio: 'Reaction outputs', theory: 'Reaction outputs' };
              const head = k === 0 || GROUP[shown[k - 1].kind] !== GROUP[r.kind];
              return (
                <Fragment key={r.key}>
                {head && (
                  <tr data-compare-group>
                    <th colSpan={fs.length + 1} scope="colgroup" className="sticky left-0 border-b border-slate-200 bg-slate-50 px-3 pb-1 pt-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                      {GROUP[r.kind]}
                    </th>
                  </tr>
                )}
                <tr data-differs={d || undefined} className={r.kind === 'total' ? 'compare-total font-semibold' : ''}>
                  <th scope="row" className={`sticky left-0 z-10 border-b border-r border-slate-100 px-3 py-1.5 text-left font-medium ${d ? 'bg-amber-50' : 'bg-white'} ${r.kind === 'meta' || r.kind === 'target' ? 'text-slate-500' : 'text-slate-800'}`}>
                    {r.label}
                    {r.note && <div className="text-xs font-normal text-slate-500">{r.note}</div>}
                  </th>
                  {r.cells.map((c, i) => (
                    <td key={i} className={`border-b border-slate-100 px-3 py-1.5 ${d ? 'bg-amber-50' : ''} ${r.kind === 'material' || r.kind === 'total' ? 'num text-right' : r.kind === 'target' ? 'text-xs text-slate-600' : ''}`}>
                      {c}
                    </td>
                  ))}
                </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">Blank: the material is not in that formulation. Gel conversion is the ideal Flory–Stockmayer value; real systems can deviate either way.</p>
    </div>
  );
}
