import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, Save, Layers } from 'lucide-react';
import { useStore, download, safeFileName } from '../store';
import { describeConstraint } from '../../engine';
import { displayValue, generateSeries, linspace, parseValueList, type SeriesMember } from '../../engine/series';
import { seriesRows, toCSV, toXLSX } from '../../io/export';
import { Empty, Hint, NumberField, PageHeader } from '../components/ui';

/** Find a numeric result item by key across all reaction analyses of a series member. */
function itemValue(m: SeriesMember, key: string): number | undefined {
  for (const r of m.result.reactions ?? []) for (const s of r.sections) for (const it of s.items) if (it.key === key && it.value !== undefined) return it.value;
  return undefined;
}

export function ScreeningPage({ initialId }: { initialId?: string }) {
  const { db, navigate, addFormulations } = useStore();
  const [fid, setFid] = useState(initialId ?? db.formulations[0]?.id ?? '');
  const f = db.formulations.find((x) => x.id === fid);
  const [cid, setCid] = useState<string>('');
  const c = f?.constraints.find((x) => x.id === cid);
  const [mode, setMode] = useState<'range' | 'list'>('range');
  const [start, setStart] = useState<number>();
  const [end, setEnd] = useState<number>();
  const [steps, setSteps] = useState<number | undefined>(5);
  const [list, setList] = useState('');
  const [members, setMembers] = useState<SeriesMember[]>();
  const [err, setErr] = useState<string>();
  const [saved, setSaved] = useState(false);
  const dec = db.settings.massDecimals;

  const values = mode === 'range' ? (start !== undefined && end !== undefined && steps && steps >= 2 ? linspace(start, end, Math.round(steps)) : []) : parseValueList(list);

  const run = () => {
    setErr(undefined);
    setSaved(false);
    if (!f || !c) return setErr('Choose a formulation and the constraint to vary.');
    if (!values.length) return setErr('Enter a valid range (start, end, ≥ 2 points) or a list of values.');
    if (values.length > 50) return setErr('At most 50 series members.');
    setMembers(generateSeries(f, c.id, values));
  };

  const variable = c && f ? describeConstraint(c, f).replace(/=.*$/, '').trim() : '';
  const chartData = useMemo(
    () =>
      members?.map((m) => ({
        x: m.value,
        Xn: itemValue(m, 'full_Xn'),
        pc: itemValue(m, 'pAc'),
        xl: itemValue(m, 'xlConc'),
      })),
    [members],
  );

  return (
    <div className="mx-auto max-w-7xl p-6">
      <PageHeader title="Formulation screening" subtitle="Generate a one-factor series: one constraint is varied, all other constraints are kept unchanged." />
      {db.formulations.length === 0 ? (
        <Empty>Create a formulation first; a screening series is generated from a reference formulation.</Empty>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <div className="card space-y-3 p-4">
            <div>
              <label className="label">Reference formulation</label>
              <select
                className="field"
                aria-label="Reference formulation"
                value={fid}
                onChange={(e) => {
                  setFid(e.target.value);
                  setCid('');
                  setMembers(undefined);
                }}
              >
                {db.formulations.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </div>
            {f && (
              <div>
                <label className="label">Variable (constraint to vary)</label>
                <select className="field" value={cid} onChange={(e) => setCid(e.target.value)} aria-label="Variable constraint">
                  <option value="">— choose —</option>
                  {f.constraints.map((x) => (
                    <option key={x.id} value={x.id}>
                      {describeConstraint(x, f)}
                    </option>
                  ))}
                </select>
                {c && <p className="mt-1 text-xs text-slate-500">Current value: {displayValue(c)}</p>}
              </div>
            )}
            <div className="flex gap-2 text-sm">
              <label className="flex items-center gap-1">
                <input type="radio" checked={mode === 'range'} onChange={() => setMode('range')} /> range
              </label>
              <label className="flex items-center gap-1">
                <input type="radio" checked={mode === 'list'} onChange={() => setMode('list')} /> list of values
              </label>
            </div>
            {mode === 'range' ? (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="label">Start</label>
                  <NumberField value={start} onCommit={setStart} ariaLabel="Start" />
                </div>
                <div>
                  <label className="label">End</label>
                  <NumberField value={end} onCommit={setEnd} ariaLabel="End" />
                </div>
                <div>
                  <label className="label">Points</label>
                  <NumberField value={steps} onCommit={setSteps} ariaLabel="Points" />
                </div>
              </div>
            ) : (
              <div>
                <label className="label">Values (comma, space or newline separated)</label>
                <textarea className="field" rows={3} value={list} onChange={(e) => setList(e.target.value)} placeholder="0.9, 0.95, 1.0, 1.05, 1.1" />
              </div>
            )}
            {values.length > 0 && <p className="text-xs text-slate-500">Values: {values.map((v) => +v.toPrecision(6)).join(', ')}</p>}
            {err && <p className="text-sm text-red-700">{err}</p>}
            <button className="btn-primary w-full justify-center" onClick={run}>
              <Layers size={15} /> Generate series
            </button>
            <Hint>The series uses the reference formulation's chemical snapshots; saving creates one formulation per member linked by a series ID.</Hint>
          </div>

          <div className="min-w-0 space-y-4">
            {!members ? (
              <Empty>Choose a variable and values, then generate the series to compare compositions and predictions.</Empty>
            ) : (
              <>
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
                  <button className="btn" onClick={() => download(`${safeFileName(f!.name)}_series.csv`, toCSV(seriesRows(members, variable, dec)), 'text/csv;charset=utf-8')}>
                    <Download size={15} /> CSV
                  </button>
                  <button className="btn" onClick={() => download(`${safeFileName(f!.name)}_series.xlsx`, toXLSX([{ name: 'Series', rows: seriesRows(members, variable, dec) }]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}>
                    <Download size={15} /> Excel
                  </button>
                  {saved && (
                    <button className="btn" onClick={() => navigate({ page: 'saved' })}>
                      Open saved formulations
                    </button>
                  )}
                </div>
                <div className="card overflow-x-auto">
                  <SeriesTable rows={seriesRows(members, variable, dec)} />
                </div>
                {chartData && chartData.some((d) => d.pc !== undefined || d.Xn !== undefined || d.xl !== undefined) && (
                  <div className="card p-3">
                    <h3 className="mb-2 text-sm font-semibold">Predictions across the series</h3>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 8, right: 24, bottom: 24, left: 0 }}>
                          <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                          <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} fontSize={11} label={{ value: variable, position: 'insideBottom', offset: -10, fontSize: 12 }} />
                          <YAxis yAxisId="l" fontSize={11} domain={[0, 1]} />
                          <YAxis yAxisId="r" orientation="right" fontSize={11} />
                          <Tooltip />
                          <Legend verticalAlign="top" height={28} />
                          <Line yAxisId="l" dataKey="pc" name="critical conversion p_c (limiting)" stroke="#0f766e" isAnimationActive={false} connectNulls={false} />
                          <Line yAxisId="r" dataKey="xl" name="nominal junction conc. (mmol/g)" stroke="#b45309" isAnimationActive={false} connectNulls={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                    <p className="text-xs text-slate-500">Theoretical values (ideal models); missing points mean the quantity is not defined for that member (e.g. no gel possible).</p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function SeriesTable({ rows }: { rows: (string | number | null | undefined)[][] }) {
  const [head, ...body] = rows;
  return (
    <table className="w-full text-xs">
      <thead className="bg-slate-50">
        <tr>
          {head.map((h, i) => (
            <th key={i} className="th whitespace-nowrap">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {body.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j} className={`td whitespace-nowrap ${typeof c === 'number' ? 'num text-right' : ''}`}>
                {typeof c === 'number' ? +c.toPrecision(6) : (c ?? '')}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
