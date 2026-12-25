import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, Check, Download, FolderOpen, GitCompare, LineChart as ChartIcon, Save } from 'lucide-react';
import type { Formulation } from '../../engine/types';
import { formatSig } from '../../engine';
import { defaultSeriesName, displayValue, generateSeries, linspace, parseValueList, seriesVariableName, type SeriesMember } from '../../engine/series';
import { toCSV, toXLSX, type Rows } from '../../io/export';
import { download, safeFileName, useStore } from '../store';
import { constraintName } from '../friendly';
import { NumberField } from './ui';

const STATUS_SHORT: Record<string, string> = {
  solved: 'ready',
  underdetermined: 'needs input',
  contradictory: 'conflict',
  impossible: 'negative amount',
  invalid: 'missing data',
  empty: 'empty',
};

const MAX_SAMPLES = 50;

interface OutputOpt {
  id: string;
  label: string;
  unit?: string;
  get: (m: SeriesMember) => number | undefined;
}

function outputOptions(members: SeriesMember[]): OutputOpt[] {
  const m0 = members[0];
  if (!m0) return [];
  const opts: OutputOpt[] = [];
  const multi = m0.formulation.reactions.length > 1;
  for (const r of m0.result.reactions ?? []) {
    for (const s of r.sections)
      for (const it of s.items) {
        if (it.value === undefined) continue;
        const id = `${r.reactionId}|${it.key}`;
        if (opts.some((o) => o.id === id)) continue;
        opts.push({
          id,
          label: `${it.label}${multi ? ` (${r.name})` : ''}`,
          unit: it.unit,
          get: (m) => m.result.reactions?.find((x) => x.reactionId === r.reactionId)?.sections.flatMap((x) => x.items).find((x) => x.key === it.key)?.value,
        });
      }
  }
  for (const s of m0.result.composition ?? [])
    for (const it of s.items) {
      if (it.value === undefined) continue;
      const id = `comp|${it.key}`;
      if (opts.some((o) => o.id === id)) continue;
      opts.push({ id, label: it.label, unit: it.unit, get: (m) => m.result.composition?.flatMap((x) => x.items).find((x) => x.key === it.key)?.value });
    }
  return opts;
}

/** Saved series this formulation belongs to or was the reference of, grouped by their stable series id. */
function SavedSeries({ f }: { f: Formulation }) {
  const { db, navigate } = useStore();
  const groups = useMemo(() => {
    const m = new Map<string, Formulation[]>();
    for (const x of db.formulations) {
      if (!x.seriesId) continue;
      if (x.seriesId !== f.seriesId && x.parentId !== f.id) continue;
      if (!m.has(x.seriesId)) m.set(x.seriesId, []);
      m.get(x.seriesId)!.push(x);
    }
    // a series is shown when this formulation is its reference or one of its members
    return [...m.entries()]
      .filter(([sid, xs]) => sid === f.seriesId || xs.some((x) => x.parentId === f.id))
      .map(([sid]) => [sid, db.formulations.filter((x) => x.seriesId === sid).sort((a, b) => (a.seriesIndex ?? 0) - (b.seriesIndex ?? 0))] as const);
  }, [db.formulations, f.id, f.seriesId]);
  if (!groups.length) return null;
  return (
    <section className="space-y-3" aria-label="Saved series">
      <h2 className="section-title">Saved series</h2>
      {groups.map(([sid, xs]) => (
        <div key={sid} className="rounded-md border border-slate-200" data-saved-series={sid}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm">
            <span className="font-semibold text-slate-900">{xs[0].seriesName ?? 'Series'}</span>
            <span className="text-slate-500">
              {xs.length} samples · {xs[0].seriesVariable}
            </span>
            <button className="btn-ghost ml-auto" onClick={() => navigate({ page: 'compare', ids: xs.map((x) => x.id) })}>
              <GitCompare size={14} /> Compare all
            </button>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="px-3 py-1.5 font-medium">#</th>
                <th className="px-3 py-1.5 font-medium">Sample</th>
                <th className="px-3 py-1.5 text-right font-medium">{xs[0].seriesVariable}</th>
                <th className="px-3 py-1.5 font-medium">Sample ID</th>
                <th className="px-3 py-1.5"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {xs.map((x) => (
                <tr key={x.id} className={`border-t border-slate-100 ${x.id === f.id ? 'bg-teal-50' : ''}`}>
                  <td className="num px-3 py-1 text-slate-500">{x.seriesIndex}</td>
                  <td className="px-3 py-1">{x.name}</td>
                  <td className="num px-3 py-1 text-right">{x.seriesValue !== undefined ? String(+x.seriesValue.toPrecision(6)) : ''}</td>
                  <td className="px-3 py-1 text-slate-600">{x.sampleId ?? ''}</td>
                  <td className="px-3 py-1 text-right">
                    {x.id === f.id ? (
                      <span className="text-xs text-slate-500">this formulation</span>
                    ) : (
                      <button className="btn-ghost" onClick={() => navigate({ page: 'workspace', id: x.id })}>
                        <FolderOpen size={14} /> Open
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  );
}

export function SeriesView({ f }: { f: Formulation }) {
  const { db, addFormulations } = useStore();
  const dec = db.settings.massDecimals;
  const candidates = f.constraints;
  const [cid, setCid] = useState((candidates.find((x) => x.type === 'ratio' && !x.ownerLineId) ?? candidates[0])?.id ?? '');
  const c = f.constraints.find((x) => x.id === cid);
  const [mode, setMode] = useState<'range' | 'list'>('range');
  const [start, setStart] = useState<number>();
  const [end, setEnd] = useState<number>();
  const [steps, setSteps] = useState<number | undefined>(5);
  const [list, setList] = useState('');
  const [members, setMembers] = useState<SeriesMember[]>();
  const [outputs, setOutputs] = useState<string[]>([]);
  const [chart, setChart] = useState(false);
  const [onlyChanging, setOnlyChanging] = useState(true);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string>();
  const [seriesName, setSeriesName] = useState('');
  const [setupOpen, setSetupOpen] = useState(true);
  const invalidate = () => { setMembers(undefined); setSaved(false); setErr(undefined); };
  const readyCount = members?.filter((m) => m.result.solve.status === 'solved').length ?? 0;

  const values = mode === 'range' ? (start !== undefined && end !== undefined && steps && steps >= 2 ? linspace(start, end, Math.min(Math.round(steps), MAX_SAMPLES + 1)) : []) : parseValueList(list);
  const opts = useMemo(() => (members ? outputOptions(members) : []), [members]);
  const chosen = opts.filter((o) => outputs.includes(o.id));
  const variable = c ? seriesVariableName(c, f) : '';
  const suggestedName = c ? defaultSeriesName(f.name, displayValue(c), values, variable) : '';

  const rows: Rows = useMemo(() => {
    if (!members) return [];
    const head = ['Sample', variable, 'Status', ...f.lines.map((l) => `${l.chemical.abbreviation || l.chemical.name} (g)`), 'Total (g)', ...chosen.map((o) => `${o.label}${o.unit ? ` (${o.unit})` : ''}`)];
    return [
      head,
      ...members.map((m) => {
        const ev = m.result.evaluation;
        return [
          m.formulation.sampleId ?? `S${String(m.formulation.seriesIndex ?? 0).padStart(2, '0')}`,
          m.value,
          STATUS_SHORT[m.result.solve.status],
          ...m.formulation.lines.map((_, j) => (ev ? +ev.lines[j].mass.toFixed(dec) : '')),
          ev ? +ev.totals.total.toFixed(dec) : '',
          ...chosen.map((o) => {
            const v = o.get(m);
            return v === undefined || !Number.isFinite(v) ? '—' : +v.toPrecision(5);
          }),
        ];
      }),
    ];
  }, [members, chosen, f.lines, variable, dec]);

  const varying = chosen.filter((o) => {
    const vs = (members ?? []).map(o.get).filter((v): v is number => v !== undefined && Number.isFinite(v));
    return vs.length > 1 && Math.max(...vs) - Math.min(...vs) > 1e-9 * Math.max(1, Math.abs(vs[0]));
  });

  const generate = () => {
    setErr(undefined);
    setSaved(false);
    if (!c) return setErr('Choose the target to vary.');
    if (!values.length) return setErr('Enter a range (start, end and at least 2 samples) or a list of values.');
    if (values.length > MAX_SAMPLES) return setErr(`At most ${MAX_SAMPLES} samples per series.`);
    const ms = generateSeries(f, c.id, values, undefined, seriesName.trim() || undefined);
    const tooLarge = ms.find((m) => !m.formulation.constraints.every((x) => Number.isFinite(x.value)));
    if (tooLarge) return setErr(`The value ${tooLarge.value} is too large. No samples were generated.`);
    setMembers(ms);
    setSetupOpen(false);
    if (!outputs.length) {
      const ro = outputOptions(ms).find((o) => o.id.endsWith('|ratio'));
      if (ro) setOutputs([ro.id]);
    }
  };

  return (
    <div className="space-y-4 pt-3">
      <SavedSeries f={f} />
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-semibold tracking-tight text-slate-900">Plan a series</h2><p className="text-sm text-slate-600">Explore one variable while keeping the other targets unchanged.</p></div></div>
      {candidates.length === 0 ? (
        <p className="text-sm text-slate-600">A series varies one of your entries or targets. Add a batch size, an amount or a ratio first.</p>
      ) : (
        <div className="space-y-3 text-sm">
          <details open={setupOpen} onToggle={(e) => setSetupOpen(e.currentTarget.open)} className="series-setup">
          <summary className="cursor-pointer font-semibold text-slate-900">{members ? `Series settings · ${variable} · ${members.length} samples` : 'Set up your samples'}</summary>
          <div className="mt-3 space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <div className="mb-1 font-medium text-slate-800">1. What changes between samples?</div>
              <select className="field" value={cid} onChange={(e) => { setCid(e.target.value); invalidate(); }} aria-label="Variable to change">
                {candidates.map((x) => (
                  <option key={x.id} value={x.id}>
                    {constraintName(f, x.id)}
                  </option>
                ))}
              </select>
              {c && <p className="mt-1 text-xs text-slate-500">Current value: {String(+displayValue(c).toPrecision(6))}</p>}
            </div>
            <div>
              <div className="mb-1 font-medium text-slate-800">2. Values</div>
              <div className="mb-1.5 flex gap-4 text-sm">
                <label className="flex items-center gap-1.5">
                  <input type="radio" checked={mode === 'range'} onChange={() => { setMode('range'); invalidate(); }} /> evenly spaced
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="radio" checked={mode === 'list'} onChange={() => { setMode('list'); invalidate(); }} /> list
                </label>
              </div>
              {mode === 'range' ? (
                <div className="flex flex-wrap items-center gap-2">
                  <NumberField className="field min-w-0 flex-1" value={start} onDraft={(v) => { setStart(v); invalidate(); }} onCommit={setStart} ariaLabel="From" placeholder="from" />
                  <span className="text-slate-500">to</span>
                  <NumberField className="field min-w-0 flex-1" value={end} onDraft={(v) => { setEnd(v); invalidate(); }} onCommit={setEnd} ariaLabel="To" placeholder="to" />
                  <NumberField className="field w-20" value={steps} onDraft={(v) => { setSteps(v); invalidate(); }} onCommit={setSteps} ariaLabel="Samples" placeholder="n" />
                  <span className="text-slate-500">samples</span>
                </div>
              ) : (
                <input className="field" value={list} onChange={(e) => { setList(e.target.value); invalidate(); }} placeholder="e.g. 0.9, 1.0, 1.05, 1.1" aria-label="Values" />
              )}
              {/* Follows the typing: leaving the field to click "Generate series" must not move that button. */}
              <p className="mt-1 min-h-4 text-xs text-slate-500" data-series-values>{values.length > MAX_SAMPLES ? `At most ${MAX_SAMPLES} samples per series.` : values.map((v) => +v.toPrecision(6)).join(', ')}</p>
            </div>
          </div>
          {c && f.constraints.length > 1 && (
            <div>
              <div className="mb-1 font-medium text-slate-800">3. These stay fixed in every sample</div>
              <ul className="grid gap-x-6 gap-y-0.5 text-slate-600 md:grid-cols-2">
                {f.constraints
                  .filter((x) => x.id !== cid)
                  .map((x) => (
                    <li key={x.id} className="flex items-center gap-1.5">
                      <Check size={13} className="text-teal-700" /> {constraintName(f, x.id)}
                    </li>
                  ))}
              </ul>
            </div>
          )}
          <div className="max-w-xl">
            <label className="label" htmlFor="series-name">
              Series name
            </label>
            <input id="series-name" className="field" value={seriesName} onChange={(e) => { setSeriesName(e.target.value); invalidate(); }} placeholder={suggestedName} />
            <p className="mt-1 text-xs text-slate-500">Each generation creates new samples with a new series id; saved samples and earlier series are never overwritten.</p>
          </div>
          <div>
            <button className="btn-primary" onClick={generate}>
              Generate series
            </button>
          </div>
          {err && <p className="msg msg-error" role="alert">{err}</p>}
          </div>
          </details>

          {members && (
            <div className="space-y-3 pt-1">
              <div className="series-result-summary" role="status">
                <div><div className="text-xs font-medium text-slate-600">Generated samples</div><div className="num text-2xl font-semibold text-slate-900">{members.length}</div></div>
                <div><div className="text-xs font-medium text-slate-600">Targets satisfied</div><div className="num text-2xl font-semibold text-teal-800">{readyCount} / {members.length}</div></div>
                {readyCount < members.length && <span className="text-sm text-amber-800">{members.length - readyCount} need review</span>}
              </div>
              {opts.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-slate-700">Compare calculated properties ({chosen.length} selected)</summary>
                  <div className="mt-2 grid max-h-48 gap-x-6 overflow-y-auto md:grid-cols-2">
                    {opts.map((o) => (
                      <label key={o.id} className="flex items-center gap-2 py-0.5">
                        <input type="checkbox" checked={outputs.includes(o.id)} onChange={(e) => setOutputs(e.target.checked ? [...outputs, o.id] : outputs.filter((x) => x !== o.id))} />
                        {o.label}
                      </label>
                    ))}
                  </div>
                </details>
              )}
              {(() => {
                const head = rows[0];
                const body = rows.slice(1);
                // a column "changes" when its values differ between samples; sample, value and status always show
                const changes = head.map((_, j) => j < 3 || new Set(body.map((r) => String(r[j]))).size > 1);
                const cols = head.map((_, j) => j).filter((j) => !onlyChanging || changes[j]);
                const hidden = head.length - cols.length;
                return (
                  <>
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="text-sm font-semibold text-slate-900">Results ({body.length} samples)</h3>
                      <label className="flex items-center gap-1.5 text-sm text-slate-600">
                        <input type="checkbox" checked={onlyChanging} onChange={(e) => setOnlyChanging(e.target.checked)} /> Only columns that change
                      </label>
                      {onlyChanging && hidden > 0 && <span className="text-xs text-slate-500">{hidden} constant column{hidden === 1 ? '' : 's'} hidden (still exported)</span>}
                    </div>
                    <div className="relative max-h-[60vh] overflow-auto rounded-lg border border-slate-200" data-series-results>
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-xs text-slate-600">
                            {cols.map((i) => (
                              <th key={i} className={`sticky top-0 z-10 whitespace-nowrap border-b border-slate-200 bg-white px-2 py-1.5 font-medium ${i === 0 ? 'left-0 z-20' : ''} ${i > 2 || i === 1 ? 'text-right' : ''}`}>
                                {head[i]}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {body.map((r, k) => (
                            <tr key={k} className="hover:bg-slate-50">
                              {cols.map((j) => {
                                const v = r[j];
                                return (
                                  <td key={j} className={`whitespace-nowrap border-b border-slate-100 px-2 py-1 ${j === 0 ? 'sticky left-0 bg-white font-medium text-slate-900' : ''} ${typeof v === 'number' ? 'num text-right' : ''} ${j === 2 && v !== 'ready' ? 'text-amber-700' : ''}`}>
                                    {typeof v === 'number' ? (j === 1 ? +v.toPrecision(6) : v) : v}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                );
              })()}
              {members.some((m) => m.result.solve.status !== 'solved') && (
                <div className="msg msg-warn flex gap-2" role="status">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                  {members.filter((m) => m.result.solve.status !== 'solved').length} of {members.length} samples are not solved (see Status). They can be saved, but they have no amounts until fixed.
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  className="btn-primary"
                  disabled={saved}
                  onClick={() => {
                    if (addFormulations(members.map((m) => m.formulation))) setErr('Not saved: a value is missing or too large to be stored.');
                    else setSaved(true);
                  }}
                >
                  <Save size={15} /> {saved ? 'Saved' : `Save ${members.length} formulations`}
                </button>
                <button className="btn" onClick={() => download(`${safeFileName(f.name)}_series.xlsx`, toXLSX([{ name: 'Series', rows }]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}>
                  <Download size={15} /> Excel
                </button>
                <button className="btn" onClick={() => download(`${safeFileName(f.name)}_series.csv`, toCSV(rows), 'text/csv;charset=utf-8')}>
                  <Download size={15} /> CSV
                </button>
                {varying.length > 0 && (
                  <button className="btn" onClick={() => setChart(!chart)}>
                    <ChartIcon size={15} /> {chart ? 'Hide chart' : 'Show chart'}
                  </button>
                )}
                {saved && <span className="self-center text-sm text-emerald-800" role="status">Saved as one series in the Workspace (listed above).</span>}
              </div>
              {chart && (
                <div className="grid gap-4 md:grid-cols-2">
                  {varying.slice(0, 4).map((o) => (
                    <div key={o.id}>
                      <div className="mb-1 text-xs font-medium text-slate-600">
                        {o.label}
                        {o.unit ? ` (${o.unit})` : ''}
                      </div>
                      <div className="h-44">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={members.map((m) => ({ x: m.value, y: o.get(m) ?? null }))} margin={{ top: 5, right: 12, bottom: 5, left: 0 }}>
                            <CartesianGrid stroke="#eef2f7" />
                            <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} fontSize={11} />
                            <YAxis fontSize={11} width={52} tickFormatter={(v) => formatSig(Number(v), 3)} />
                            <Tooltip formatter={(v) => (v === null ? 'n/a' : formatSig(Number(v), 5))} labelFormatter={(v) => `${variable}: ${v}`} />
                            <Line dataKey="y" stroke="#174e46" strokeWidth={2} isAnimationActive={false} connectNulls={false} />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
