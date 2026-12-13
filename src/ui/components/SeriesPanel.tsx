import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Check, Download, LineChart as ChartIcon, Save } from 'lucide-react';
import type { Formulation } from '../../engine/types';
import { formatSig } from '../../engine';
import { displayValue, generateSeries, linspace, parseValueList, type SeriesMember } from '../../engine/series';
import { toCSV, toXLSX, type Rows } from '../../io/export';
import { download, safeFileName, useStore } from '../store';
import { constraintName } from '../friendly';
import { Modal, NumberField } from './ui';

const STATUS_SHORT: Record<string, string> = {
  solved: 'ready',
  underdetermined: 'needs input',
  contradictory: 'conflict',
  impossible: 'negative amount',
  invalid: 'missing data',
  empty: 'empty',
};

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

export function SeriesPanel({ f, onClose }: { f: Formulation; onClose: () => void }) {
  const { db, addFormulations, navigate } = useStore();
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
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string>();

  const values = mode === 'range' ? (start !== undefined && end !== undefined && steps && steps >= 2 ? linspace(start, end, Math.round(steps)) : []) : parseValueList(list);
  const opts = useMemo(() => (members ? outputOptions(members) : []), [members]);
  const chosen = opts.filter((o) => outputs.includes(o.id));
  const variable = c ? constraintName(f, c.id).replace(/[:=]\s*[^:=]*$/, '').trim() : '';

  const rows: Rows = useMemo(() => {
    if (!members) return [];
    const head = ['Sample', variable, 'Status', ...f.lines.map((l) => `${l.chemical.abbreviation || l.chemical.name} (g)`), 'Total (g)', ...chosen.map((o) => `${o.label}${o.unit ? ` (${o.unit})` : ''}`)];
    return [
      head,
      ...members.map((m) => {
        const ev = m.result.evaluation;
        return [
          m.formulation.sampleId ?? m.formulation.name.replace(/^.*— /, ''),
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
    if (values.length > 50) return setErr('At most 50 samples per series.');
    const ms = generateSeries(f, c.id, values);
    setMembers(ms);
    if (!outputs.length) {
      const ro = outputOptions(ms).find((o) => o.id.endsWith('|ratio'));
      if (ro) setOutputs([ro.id]);
    }
  };

  return (
    <Modal title="Create a formulation series" onClose={onClose} wide>
      {candidates.length === 0 ? (
        <p className="text-sm text-slate-600">A series varies one of your entries or targets. Add a batch size, an amount or a ratio first.</p>
      ) : (
        <div className="space-y-5 text-sm">
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <div className="mb-1 font-medium text-slate-800">1. What changes between samples?</div>
              <select className="field" value={cid} onChange={(e) => (setCid(e.target.value), setMembers(undefined))} aria-label="Variable to change">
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
                  <input type="radio" checked={mode === 'range'} onChange={() => setMode('range')} /> evenly spaced
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="radio" checked={mode === 'list'} onChange={() => setMode('list')} /> list
                </label>
              </div>
              {mode === 'range' ? (
                <div className="flex items-center gap-2">
                  <NumberField value={start} onCommit={setStart} ariaLabel="From" placeholder="from" />
                  <span className="text-slate-500">to</span>
                  <NumberField value={end} onCommit={setEnd} ariaLabel="To" placeholder="to" />
                  <NumberField className="field w-20" value={steps} onCommit={setSteps} ariaLabel="Samples" placeholder="n" />
                  <span className="text-slate-500">samples</span>
                </div>
              ) : (
                <input className="field" value={list} onChange={(e) => setList(e.target.value)} placeholder="e.g. 0.9, 1.0, 1.05, 1.1" aria-label="Values" />
              )}
              {values.length > 0 && <p className="mt-1 text-xs text-slate-500">{values.map((v) => +v.toPrecision(6)).join(', ')}</p>}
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
          {err && <p className="text-red-700">{err}</p>}
          <div>
            <button className="btn-primary" onClick={generate}>
              Generate series
            </button>
          </div>

          {members && (
            <div className="space-y-3 border-t border-slate-200 pt-4">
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
              <div className="relative overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500">
                      {rows[0].map((h, i) => (
                        <th key={i} className={`whitespace-nowrap border-b border-slate-200 px-2 py-1.5 font-medium ${i > 2 || i === 1 ? 'text-right' : ''}`}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(1).map((r, i) => (
                      <tr key={i}>
                        {r.map((v, j) => (
                          <td key={j} className={`whitespace-nowrap border-b border-slate-100 px-2 py-1 ${typeof v === 'number' ? 'num text-right' : ''} ${j === 2 && v !== 'ready' ? 'text-amber-700' : ''}`}>
                            {typeof v === 'number' ? (j === 1 ? +v.toPrecision(6) : v) : v}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  className="btn-primary"
                  disabled={saved}
                  onClick={() => {
                    addFormulations(members.map((m) => m.formulation));
                    setSaved(true);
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
                {saved && (
                  <button className="btn-ghost text-teal-800" onClick={() => (onClose(), navigate({ page: 'saved' }))}>
                    Open in Saved projects →
                  </button>
                )}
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
                            <Line dataKey="y" stroke="#0f766e" strokeWidth={2} isAnimationActive={false} connectNulls={false} />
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
    </Modal>
  );
}
