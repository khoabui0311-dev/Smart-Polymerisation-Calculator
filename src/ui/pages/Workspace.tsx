import { useMemo, useState } from 'react';
import { Plus, Trash2, Save, Copy, Layers, Download, Printer, ArrowUp, ArrowDown, Pencil, Settings2, ClipboardCopy, RefreshCw, FlaskRound } from 'lucide-react';
import { useStore, download, safeFileName, openPrint } from '../store';
import type { Constraint, Formulation, FormulationLine, ReactionSystem, Role } from '../../engine/types';
import {
  calculate,
  describeConstraint,
  formatSig,
  fromBase,
  getReactionModel,
  groupRegistry,
  isPredictive,
  newLine,
  newReactionSystem,
  REACTION_MODELS,
  C,
  toBase,
} from '../../engine';
import { formulationJSON, formulationRows, recipeHTML, toCSV, toXLSX, roleLabel } from '../../io/export';
import { staleLines } from '../../storage/db';
import { Empty, Hint, Modal, NumberField, TextField } from '../components/ui';
import { ResultsPanel } from '../components/Results';
import { AdvancedConstraintEditor, LineSpecEditor } from '../components/ConstraintEditors';
import { ChemicalEditor, blankChemical, catLabel } from './Library';
import { BottomTabs } from '../components/BottomTabs';
import { BASIS_OPTIONS } from '../specs';

export const ROLES: Role[] = ['reactive', 'control_agent', 'catalyst', 'initiator', 'polymer', 'filler', 'additive', 'solvent'];

export function WorkspacePage({ id }: { id: string }) {
  const { getFormulation, updateFormulation, commitVersion, db, navigate, duplicate, deleteFormulation } = useStore();
  const f = getFormulation(id);
  if (!f) {
    return (
      <div className="p-6">
        <Empty>
          Formulation not found.{' '}
          <button className="underline" onClick={() => navigate({ page: 'saved' })}>
            Open saved formulations
          </button>
        </Empty>
      </div>
    );
  }
  return <Workspace f={f} update={updateFormulation} commit={commitVersion} db={db} navigate={navigate} duplicate={duplicate} remove={deleteFormulation} />;
}

type Store = ReturnType<typeof useStore>;

function Workspace({
  f,
  update,
  commit,
  db,
  navigate,
  duplicate,
  remove,
}: {
  f: Formulation;
  update: (f: Formulation) => void;
  commit: Store['commitVersion'];
  db: Store['db'];
  navigate: Store['navigate'];
  duplicate: Store['duplicate'];
  remove: Store['deleteFormulation'];
}) {
  const res = useMemo(() => calculate(f), [f]);
  const sig = db.settings.sigFigs;
  const dec = db.settings.massDecimals;
  const [specLine, setSpecLine] = useState<string | null>(null);
  const [editLine, setEditLine] = useState<string | null>(null);
  const [adv, setAdv] = useState<{ c?: Constraint } | null>(null);
  const [picker, setPicker] = useState(false);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string>();
  const [copied, setCopied] = useState(false);
  // On narrower screens, start with the set-up panel collapsed once a formulation is solved, so the
  // amounts table has room; new or incomplete formulations open with the panel visible.
  const [leftOpen, setLeftOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 1800 || res.solve.status !== 'solved');
  const set = (p: Partial<Formulation>) => update({ ...f, ...p });
  const stale = staleLines(db, f);

  const setLineConstraint = (lineId: string, c: Constraint | null) => {
    const rest = f.constraints.filter((x) => x.ownerLineId !== lineId);
    set({ constraints: c ? [...rest, c] : rest });
    setSpecLine(null);
  };
  const upsertConstraint = (c: Constraint) => {
    const i = f.constraints.findIndex((x) => x.id === c.id);
    set({ constraints: i >= 0 ? f.constraints.map((x) => (x.id === c.id ? c : x)) : [...f.constraints, c] });
  };
  const removeLine = (lineId: string) => {
    const refs = f.constraints.filter((c) => c.ownerLineId !== lineId && JSON.stringify(c).includes(lineId));
    if (refs.length && !confirm(`${refs.length} other constraint(s) refer to this component and will be removed too. Continue?`)) return;
    set({
      lines: f.lines.filter((l) => l.id !== lineId),
      constraints: f.constraints.filter((c) => !JSON.stringify(c).includes(lineId)),
      resinLineIds: f.resinLineIds?.filter((x) => x !== lineId),
    });
  };
  const moveLine = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= f.lines.length) return;
    const lines = [...f.lines];
    [lines[i], lines[j]] = [lines[j], lines[i]];
    set({ lines });
  };
  const setLine = (lineId: string, p: Partial<FormulationLine>) => set({ lines: f.lines.map((l) => (l.id === lineId ? { ...l, ...p } : l)) });

  const exportAs = (kind: 'csv' | 'xlsx' | 'json' | 'print') => {
    const base = safeFileName(f.sampleId ? `${f.sampleId}_${f.name}` : f.name);
    if (kind === 'csv') download(`${base}.csv`, toCSV(formulationRows(f, res, dec)), 'text/csv;charset=utf-8');
    if (kind === 'xlsx') {
      const sheets = [{ name: 'Formulation', rows: formulationRows(f, res, dec) }];
      const results = [...(res.reactions ?? []).flatMap((r) => r.sections.map((s) => ({ ...s, title: `${r.name}: ${s.title}` }))), ...(res.composition ?? [])];
      sheets.push({
        name: 'Results',
        rows: [['Section', 'Quantity', 'Value', 'Unit', 'Category', 'Model / note'], ...results.flatMap((s) => s.items.map((it) => [s.title, it.label, it.value ?? it.text ?? '', it.unit ?? '', it.kind, [it.model, it.note].filter(Boolean).join(' — ')]))],
      });
      sheets.push({ name: 'Constraints', rows: [['Constraint'], ...f.constraints.map((c) => [describeConstraint(c, f)])] });
      download(`${base}.xlsx`, toXLSX(sheets), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    }
    if (kind === 'json') download(`${base}.polylab.json`, formulationJSON(f), 'application/json');
    if (kind === 'print') openPrint(recipeHTML(f, res, { decimals: dec }));
  };

  const copyTable = async () => {
    const rows = formulationRows(f, res, dec);
    const tsv = rows.map((r) => r.map((c) => (c === undefined || c === null ? '' : String(c))).join('\t')).join('\n');
    try {
      await navigator.clipboard.writeText(tsv);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      alert('Clipboard not available in this browser context.');
    }
  };

  const globals = f.constraints.filter((c) => !c.ownerLineId);
  const ev = res.evaluation;
  const reg = groupRegistry(db.customGroups);

  return (
    <div className="flex min-h-full flex-col">
      {/* Top bar */}
      <div className="no-print sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <TextField className="field max-w-md text-base font-semibold" value={f.name} onCommit={(v) => set({ name: v || 'Untitled formulation' })} ariaLabel="Formulation name" />
          <TextField className="field w-36" value={f.sampleId} onCommit={(v) => set({ sampleId: v || undefined })} placeholder="Sample ID" ariaLabel="Sample ID" />
          <span className="text-xs text-slate-500">rev. {f.revision} · autosaved</span>
        </div>
        <button className="btn" onClick={() => setSaveNote('')} title="Create a version snapshot in the history">
          <Save size={15} /> Save version
        </button>
        <button
          className="btn"
          onClick={() => {
            const nid = duplicate(f.id);
            if (nid) navigate({ page: 'workspace', id: nid });
          }}
        >
          <Copy size={15} /> Duplicate
        </button>
        <button className="btn" onClick={() => navigate({ page: 'screening', id: f.id })}>
          <Layers size={15} /> Screening series
        </button>
        <div className="relative">
          <details className="group">
            <summary className="btn cursor-pointer list-none">
              <Download size={15} /> Export
            </summary>
            <div className="absolute right-0 z-30 mt-1 w-56 rounded-md border border-slate-200 bg-white p-1 shadow-lg">
              <button className="btn-ghost w-full justify-start px-2 py-1.5" onClick={() => exportAs('xlsx')}>
                Excel workbook (.xlsx)
              </button>
              <button className="btn-ghost w-full justify-start px-2 py-1.5" onClick={() => exportAs('csv')}>
                CSV table
              </button>
              <button className="btn-ghost w-full justify-start px-2 py-1.5" onClick={() => exportAs('json')}>
                JSON (reproducible record)
              </button>
              <button className="btn-ghost w-full justify-start px-2 py-1.5" onClick={() => exportAs('print')}>
                <Printer size={14} /> Printable lab recipe
              </button>
            </div>
          </details>
        </div>
        <button
          className="btn-danger"
          onClick={() => {
            if (confirm(`Delete "${f.name}" and its history? This cannot be undone (export a backup first if unsure).`)) {
              remove(f.id);
              navigate({ page: 'saved' });
            }
          }}
          aria-label="Delete formulation"
        >
          <Trash2 size={15} />
        </button>
      </div>

      <div className={`grid flex-1 gap-3 p-3 ${leftOpen ? 'xl:grid-cols-[18rem_minmax(0,1fr)_22rem]' : 'xl:grid-cols-[2.25rem_minmax(0,1fr)_22rem]'}`}>
        {/* Left panel */}
        {!leftOpen ? (
          <aside className="no-print">
            <button className="btn h-auto w-9 justify-center px-0 py-3 [writing-mode:vertical-rl]" onClick={() => setLeftOpen(true)} title="Show reaction & constraints panel">
              Reaction & constraints »
            </button>
          </aside>
        ) : (
        <aside className="space-y-3">
          <button className="btn-ghost hidden w-full justify-end text-xs xl:flex" onClick={() => setLeftOpen(false)} title="Collapse panel to give the table more room">
            « collapse panel
          </button>
          <ReactionPanel f={f} set={set} />
          <div className="card p-3">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Batch & formulation constraints</h3>
            </div>
            {globals.length === 0 && <p className="mb-2 text-xs text-slate-500">No global constraints yet. Add a batch size and the reaction ratio.</p>}
            <ul className="mb-2 space-y-1">
              {globals.map((c) => (
                <li key={c.id} className={`flex items-start justify-between gap-1 rounded px-2 py-1 text-sm ${highlight === c.id ? 'bg-amber-100' : 'bg-slate-50'}`}>
                  <span className="min-w-0">{describeConstraint(c, f)}</span>
                  <span className="flex shrink-0">
                    <button className="btn-ghost" onClick={() => setAdv({ c })} aria-label="Edit constraint">
                      <Pencil size={13} />
                    </button>
                    <button className="btn-ghost text-red-600" onClick={() => set({ constraints: f.constraints.filter((x) => x.id !== c.id) })} aria-label="Remove constraint">
                      <Trash2 size={13} />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            <QuickConstraints f={f} add={upsertConstraint} />
            <button className="btn mt-2 w-full justify-center" onClick={() => setAdv({})}>
              <Settings2 size={14} /> Advanced constraint…
            </button>
          </div>
          <FormulationSettings f={f} set={set} />
        </aside>
        )}

        {/* Main: formulation table */}
        <section className="min-w-0 space-y-3">
          {stale.length > 0 && (
            <div className="flex items-center gap-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
              <RefreshCw size={14} /> {stale.length} component(s) were edited in the library after being added. This formulation keeps its own copy (reproducibility).
              <button
                className="underline"
                onClick={() =>
                  set({
                    lines: f.lines.map((l) => {
                      const lib = db.library.find((c) => c.id === l.libraryId);
                      return lib && stale.some((s) => s.lineId === l.id) ? { ...l, chemical: structuredClone(lib) } : l;
                    }),
                  })
                }
              >
                Update all from library
              </button>
            </div>
          )}
          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
              <h2 className="text-sm font-semibold">Formulation</h2>
              <div className="flex gap-1.5">
                <button className="btn" onClick={copyTable} title="Copy as tab-separated table (paste into Excel)">
                  <ClipboardCopy size={14} /> {copied ? 'Copied' : 'Copy table'}
                </button>
                <button className="btn-primary" onClick={() => setPicker(true)}>
                  <Plus size={15} /> Add component
                </button>
              </div>
            </div>
            {f.lines.length === 0 ? (
              <div className="p-4">
                <Empty>Add components from the chemical library, then specify their quantities and the formulation constraints.</Empty>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50">
                    <tr>
                      <th className="th w-6">#</th>
                      <th className="th">Component</th>
                      <th className="th">Role</th>
                      <th className="th text-right">M (g/mol)</th>
                      <th className="th text-right" title="Reactive sites per molecule in the selected reaction(s)">f</th>
                      <th className="th">Specification</th>
                      <th className="th text-right">Mass (g)</th>
                      <th className="th text-right">wt%</th>
                      <th className="th text-right">mmol</th>
                      <th className="th text-right">meq</th>
                      <th className="th text-right">Volume</th>
                      <th className="th"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {f.lines.map((l, i) => {
                      const lc = res.solve.coefficients[i];
                      const a = ev?.lines[i];
                      const own = f.constraints.find((c) => c.ownerLineId === l.id);
                      const fs = lc
                        ? Object.entries(lc.rx)
                            .map(([rid, rc]) => {
                              const v = [rc.fA, rc.fB, rc.fPoly, rc.fCta].filter((x) => x !== undefined && x > 0) as number[];
                              const r = f.reactions.find((x) => x.id === rid);
                              return v.length ? `${v.map((x) => formatSig(x, 3)).join('+')}${f.reactions.length > 1 ? ` (${r?.name.slice(0, 10)})` : ''}` : '';
                            })
                            .filter(Boolean)
                            .join(', ')
                        : '';
                      const meq = a ? Object.values(a.eq).reduce((s, e) => s + (e.A ?? 0) + (e.B ?? 0) + (e.poly ?? 0) + (e.cta ?? 0), 0) : 0;
                      const neg = res.solve.status === 'impossible' && (res.solve.masses?.[i] ?? 0) < 0;
                      const undet = res.diagnostics.some((d) => d.code === 'underdetermined' && d.lineIds?.includes(l.id));
                      const masses = res.solve.masses;
                      return (
                        <tr key={l.id} className={`hover:bg-slate-50 ${neg ? 'bg-red-50' : ''}`}>
                          <td className="td text-xs text-slate-400">{i + 1}</td>
                          <td className="td">
                            <button className="text-left font-medium text-slate-800 hover:text-teal-700 hover:underline" onClick={() => setEditLine(l.id)}>
                              {l.chemical.abbreviation || l.chemical.name}
                            </button>
                            <div className="max-w-[12rem] truncate text-[11px] text-slate-500" title={l.chemical.name}>
                              {l.chemical.abbreviation ? l.chemical.name : catLabel(l.chemical.category)}
                              {l.stock && ` · stock ${l.stock.value} ${l.stock.basis === 'wt_percent' ? 'wt%' : l.stock.basis === 'g_per_L' ? 'g/L' : 'M'}`}
                              {l.chemical.solidsContent !== undefined && l.chemical.solidsContent < 100 && ` · ${l.chemical.solidsContent} % solids`}
                            </div>
                          </td>
                          <td className="td">
                            <select className="field-sm w-28" value={l.role} onChange={(e) => setLine(l.id, { role: e.target.value as Role })} aria-label="Role">
                              {ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {roleLabel(r)}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="td num text-right text-xs">
                            {lc?.molarMass !== undefined ? (
                              <span title={lc.molarMassInferred ? 'Inferred from functionality × EW' : undefined}>
                                {formatSig(lc.molarMass, 5)}
                                {lc.molarMassInferred ? '*' : ''}
                              </span>
                            ) : (
                              <span className="text-slate-400">unknown</span>
                            )}
                          </td>
                          <td className="td num text-right text-xs">{fs || <span className="text-slate-300">—</span>}</td>
                          <td className="td">
                            <button
                              className={`max-w-[11rem] truncate rounded border px-1.5 py-0.5 text-left text-xs ${own ? 'border-teal-300 bg-teal-50 text-teal-900' : undet ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-dashed border-slate-300 text-slate-500'}`}
                              onClick={() => setSpecLine(l.id)}
                              title={own ? describeConstraint(own, f) : 'Determined by the other constraints'}
                            >
                              {own ? describeConstraint(own, f).replace(/^[^:]+:\s*/, '') : undet ? 'not determined — specify' : 'calculated'}
                            </button>
                          </td>
                          <td className={`td num text-right font-semibold ${neg ? 'text-red-700' : ''}`}>{masses ? masses[i].toFixed(dec) : '—'}</td>
                          <td className="td num text-right text-xs">{a ? a.wtPercentTotal.toFixed(2) : '—'}</td>
                          <td className="td num text-right text-xs">{a?.moles !== undefined ? formatSig(a.moles * 1000, sig) : '—'}</td>
                          <td className="td num text-right text-xs">{meq > 0 ? formatSig(meq * 1000, sig) : '—'}</td>
                          <td className="td num text-right text-xs">
                            {a?.volume !== undefined ? (a.volume < 1 ? `${formatSig(fromBase(a.volume, 'µL'), sig)} µL` : `${formatSig(a.volume, sig)} mL`) : '—'}
                          </td>
                          <td className="td whitespace-nowrap text-right">
                            <button className="btn-ghost" onClick={() => moveLine(i, -1)} aria-label="Move up" disabled={i === 0}>
                              <ArrowUp size={13} />
                            </button>
                            <button className="btn-ghost" onClick={() => moveLine(i, 1)} aria-label="Move down" disabled={i === f.lines.length - 1}>
                              <ArrowDown size={13} />
                            </button>
                            <button className="btn-ghost text-red-600" onClick={() => removeLine(l.id)} aria-label="Remove component">
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {ev && (
                    <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-xs">
                      <tr>
                        <td className="td" colSpan={6}>
                          <span className="font-semibold">Total formulation</span>
                          <span className="ml-3 text-slate-500">
                            reactive {ev.totals.reactive.toFixed(dec)} g · solids {ev.totals.solids.toFixed(dec)} g · solvent {ev.totals.solvent.toFixed(dec)} g
                            {Number.isFinite(ev.totals.retained) && Math.abs(ev.totals.retained - ev.totals.solids) > 1e-12 ? ` · retained dry ${ev.totals.retained.toFixed(dec)} g` : ''}
                          </span>
                        </td>
                        <td className="td num text-right font-semibold">{ev.totals.total.toFixed(dec)}</td>
                        <td className="td num text-right">100.00</td>
                        <td colSpan={2} />
                        <td className="td num text-right">{ev.totals.volume !== undefined ? `${formatSig(ev.totals.volume, sig)} mL` : '—'}</td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </div>
          <BottomTabs f={f} res={res} set={set} commit={commit} reg={reg} />
        </section>

        {/* Right panel */}
        <aside className="min-w-0">
          <ResultsPanel
            res={res}
            sig={sig}
            onFocusConstraint={(cid) => {
              const c = f.constraints.find((x) => x.id === cid);
              if (c?.ownerLineId) setSpecLine(c.ownerLineId);
              else {
                setHighlight(cid);
                setTimeout(() => setHighlight(undefined), 2500);
              }
            }}
          />
        </aside>
      </div>

      {specLine && <LineSpecEditor f={f} lineId={specLine} onApply={(c) => setLineConstraint(specLine, c)} onClose={() => setSpecLine(null)} />}
      {adv && (
        <AdvancedConstraintEditor
          f={f}
          initial={adv.c}
          onClose={() => setAdv(null)}
          onApply={(c) => {
            upsertConstraint(c);
            setAdv(null);
          }}
        />
      )}
      {picker && (
        <ComponentPicker
          onClose={() => setPicker(false)}
          onPick={(chem) => {
            set({ lines: [...f.lines, newLine(chem)] });
            setPicker(false);
          }}
        />
      )}
      {editLine && <LineEditor f={f} lineId={editLine} setLine={setLine} onClose={() => setEditLine(null)} />}
      {saveNote !== null && (
        <Modal
          title="Save version"
          onClose={() => setSaveNote(null)}
          footer={
            <>
              <button className="btn" onClick={() => setSaveNote(null)}>
                Cancel
              </button>
              <button
                className="btn-primary"
                onClick={() => {
                  commit(f, saveNote || undefined);
                  setSaveNote(null);
                }}
              >
                Save version
              </button>
            </>
          }
        >
          <p className="mb-2 text-sm text-slate-600">Edits are saved automatically. A version snapshot records the current state in the history so it can be compared or restored later.</p>
          <label className="label">Version note (optional)</label>
          <input className="field" value={saveNote} onChange={(e) => setSaveNote(e.target.value)} autoFocus placeholder="e.g. increased crosslinker to 15 mol%" />
        </Modal>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------

function ReactionPanel({ f, set }: { f: Formulation; set: (p: Partial<Formulation>) => void }) {
  const { db } = useStore();
  const reg = groupRegistry(db.customGroups);
  const setR = (id: string, p: Partial<ReactionSystem>) => set({ reactions: f.reactions.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  const families = [...new Set(REACTION_MODELS.map((m) => m.family))];
  const groupOpts = [...reg.values()].filter((g) => !g.product);
  return (
    <div className="card p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold">Reaction system{f.reactions.length > 1 ? 's' : ''}</h3>
        <button
          className="btn-ghost text-xs"
          onClick={() => set({ reactions: [...f.reactions, newReactionSystem('none', `Subsystem ${f.reactions.length + 1}`, f.reactions.length + 1)] })}
          title="Add a reaction subsystem (IPN network, dual-cure stage)"
        >
          <Plus size={13} /> subsystem
        </button>
      </div>
      <div className="space-y-3">
        {f.reactions.map((r, idx) => {
          const m = getReactionModel(r.config);
          return (
            <div key={r.id} className={idx > 0 ? 'border-t border-slate-200 pt-3' : ''}>
              {f.reactions.length > 1 && (
                <div className="mb-1 flex gap-1">
                  <TextField className="field-sm flex-1" value={r.name} onCommit={(v) => setR(r.id, { name: v || r.name })} ariaLabel="Subsystem name" />
                  <label className="flex items-center gap-1 text-xs text-slate-500">
                    stage
                    <NumberField className="field-sm w-10" value={r.stage} onCommit={(v) => setR(r.id, { stage: v ?? 1 })} ariaLabel="Stage" />
                  </label>
                  <button
                    className="btn-ghost text-red-600"
                    aria-label="Remove subsystem"
                    onClick={() =>
                      set({
                        reactions: f.reactions.filter((x) => x.id !== r.id),
                        constraints: f.constraints.filter((c) => !JSON.stringify(c).includes(r.id)),
                        lines: f.lines.map((l) => (l.reactionIds ? { ...l, reactionIds: l.reactionIds.filter((x) => x !== r.id) } : l)),
                      })
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              )}
              <select
                className="field"
                value={r.config.modelId}
                onChange={(e) => setR(r.id, { config: { ...r.config, modelId: e.target.value }, conversion: undefined })}
                aria-label="Reaction model"
              >
                {families.map((fam) => (
                  <optgroup key={fam} label={fam}>
                    {REACTION_MODELS.filter((x) => x.family === fam).map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                        {!isPredictive(x) ? ' (formulation only)' : ''}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">{m.description}</p>
              {m.custom && (
                <div className="mt-2 space-y-1 text-xs">
                  {(['customA', 'customB'] as const).map((k) => (
                    <div key={k}>
                      <div className="font-medium">Side {k === 'customA' ? 'A' : 'B'} groups (sites per group)</div>
                      {(r.config[k] ?? []).map((s, i) => (
                        <div key={i} className="mt-0.5 flex gap-1">
                          <select
                            className="field-sm flex-1"
                            value={s.group}
                            onChange={(e) => setR(r.id, { config: { ...r.config, [k]: (r.config[k] ?? []).map((x, j) => (j === i ? { ...x, group: e.target.value } : x)) } })}
                          >
                            {groupOpts.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name}
                              </option>
                            ))}
                          </select>
                          <NumberField className="field-sm w-12" value={s.sites} onCommit={(v) => setR(r.id, { config: { ...r.config, [k]: (r.config[k] ?? []).map((x, j) => (j === i ? { ...x, sites: v ?? 1 } : x)) } })} ariaLabel="Sites" />
                          <button className="btn-ghost text-red-600" onClick={() => setR(r.id, { config: { ...r.config, [k]: (r.config[k] ?? []).filter((_, j) => j !== i) } })} aria-label="Remove">
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                      <button className="btn-ghost mt-0.5" onClick={() => setR(r.id, { config: { ...r.config, [k]: [...(r.config[k] ?? []), { group: 'hydroxyl', sites: 1 }] } })}>
                        <Plus size={12} /> group
                      </button>
                    </div>
                  ))}
                  <div className="flex items-center gap-1">
                    <span>Byproduct per bond (g/mol, blank = none)</span>
                    <NumberField className="field-sm w-16" value={r.config.customByproductM} onCommit={(v) => setR(r.id, { config: { ...r.config, customByproductM: v } })} ariaLabel="Byproduct molar mass" />
                  </div>
                </div>
              )}
              {isPredictive(m) && m.mechanism !== 'none' && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <label className="label">Stated conversion</label>
                    <NumberField value={r.conversion} onCommit={(v) => setR(r.id, { conversion: v })} placeholder="not stated" ariaLabel="Conversion" />
                  </div>
                  {m.mechanism === 'step' && (
                    <div>
                      <label className="label">of</label>
                      <select className="field" value={r.conversionOf ?? 'limiting'} onChange={(e) => setR(r.id, { conversionOf: e.target.value as 'limiting' | 'A' | 'B' })}>
                        <option value="limiting">limiting group</option>
                        <option value="A">{m.sideA?.label} groups</option>
                        <option value="B">{m.sideB?.label} groups</option>
                      </select>
                    </div>
                  )}
                </div>
              )}
              {m.byproduct && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <label className="label">{m.byproduct.name} fate</label>
                    <select className="field" value={r.byproductFate ?? 'removed'} onChange={(e) => setR(r.id, { byproductFate: e.target.value as 'removed' | 'retained' })}>
                      <option value="removed">removed (volatile)</option>
                      <option value="retained">retained</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Extent for retained mass</label>
                    <NumberField value={r.byproductExtent} onCommit={(v) => setR(r.id, { byproductExtent: v })} placeholder="not stated" ariaLabel="Byproduct extent" />
                  </div>
                  <p className="col-span-2 text-[11px] text-slate-500">Conversion of the {m.sideA?.label} groups assumed when computing the retained dry mass. Only needed for retained-mass constraints.</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {f.reactions.length > 1 && <Hint>Assign components to subsystems by clicking their name in the table. Mixing precursors does not by itself prove an IPN forms.</Hint>}
    </div>
  );
}

function QuickConstraints({ f, add }: { f: Formulation; add: (c: Constraint) => void }) {
  const [mode, setMode] = useState<'' | 'batch' | 'stoich' | 'solids'>('');
  const [basis, setBasis] = useState<'total' | 'reactive' | 'solids' | 'resin' | 'retained'>('total');
  const [val, setVal] = useState<number>();
  const [unit, setUnit] = useState('g');
  const stepRx = f.reactions.filter((r) => getReactionModel(r.config).mechanism === 'step');
  const [rid, setRid] = useState(stepRx[0]?.id ?? '');
  const ok = val !== undefined && val >= 0;
  return (
    <div>
      <div className="flex flex-wrap gap-1">
        <button className={`btn text-xs ${mode === 'batch' ? 'border-teal-600' : ''}`} onClick={() => setMode(mode === 'batch' ? '' : 'batch')}>
          + Batch size
        </button>
        <button className={`btn text-xs ${mode === 'stoich' ? 'border-teal-600' : ''}`} onClick={() => setMode(mode === 'stoich' ? '' : 'stoich')} disabled={!stepRx.length}>
          + Group ratio
        </button>
        <button className={`btn text-xs ${mode === 'solids' ? 'border-teal-600' : ''}`} onClick={() => setMode(mode === 'solids' ? '' : 'solids')}>
          + Solids content
        </button>
      </div>
      {mode && (
        <div className="mt-2 space-y-1.5 rounded bg-slate-50 p-2">
          {mode === 'batch' && (
            <>
              <select className="field" value={basis} onChange={(e) => setBasis(e.target.value as typeof basis)} aria-label="Batch basis">
                {BASIS_OPTIONS.filter((b) => b.id !== 'solvent').map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
              <div className="flex gap-1">
                <NumberField value={val} onCommit={setVal} min={0} ariaLabel="Batch mass" autoFocus />
                <select className="field w-20" value={unit} onChange={(e) => setUnit(e.target.value)}>
                  <option>mg</option>
                  <option>g</option>
                  <option>kg</option>
                </select>
              </div>
            </>
          )}
          {mode === 'stoich' && (
            <>
              {stepRx.length > 1 && (
                <select className="field" value={rid} onChange={(e) => setRid(e.target.value)}>
                  {stepRx.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              )}
              <div className="flex items-center gap-1 text-sm">
                <span className="whitespace-nowrap">{getReactionModel((stepRx.find((r) => r.id === rid) ?? stepRx[0]).config).ratioName} =</span>
                <NumberField value={val} onCommit={setVal} min={0} ariaLabel="Equivalent ratio" autoFocus />
              </div>
            </>
          )}
          {mode === 'solids' && (
            <div className="flex items-center gap-1 text-sm">
              <NumberField value={val} onCommit={setVal} min={0} ariaLabel="Solids percent" autoFocus />
              <span className="whitespace-nowrap">wt% solids of total</span>
            </div>
          )}
          <button
            className="btn-primary w-full justify-center"
            disabled={!ok}
            onClick={() => {
              if (!ok) return;
              if (mode === 'batch') add(C.value(C.basis(basis), 'mass', toBase(val!, unit), { displayUnit: unit }));
              if (mode === 'stoich') {
                const r = stepRx.find((x) => x.id === rid) ?? stepRx[0];
                add(C.stoich(r.id, getReactionModel(r.config).ratioNumerator ?? 'B', val!));
              }
              if (mode === 'solids') add(C.ratio(C.basis('solids'), 'mass', C.basis('total'), 'mass', val!, 'percent'));
              setMode('');
              setVal(undefined);
            }}
          >
            Add
          </button>
        </div>
      )}
    </div>
  );
}

function FormulationSettings({ f, set }: { f: Formulation; set: (p: Partial<Formulation>) => void }) {
  const a = f.analysis;
  const setA = (p: Partial<Formulation['analysis']>) => set({ analysis: { ...a, ...p } });
  const resin = f.resinLineIds ?? f.lines.filter((l) => l.role === 'reactive' || l.role === 'polymer').map((l) => l.id);
  const chainRx = f.reactions.some((r) => getReactionModel(r.config).mechanism === 'chain');
  const raft = f.reactions.some((r) => r.config.modelId === 'raft');
  return (
    <details className="card p-3">
      <summary className="cursor-pointer text-sm font-semibold">Advanced settings</summary>
      <div className="mt-2 space-y-3 text-sm">
        <div>
          <label className="label">phr / resin basis components</label>
          <div className="flex flex-wrap gap-1">
            {f.lines.map((l) => (
              <label key={l.id} className="flex items-center gap-1 rounded border border-slate-200 px-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={resin.includes(l.id)}
                  onChange={(e) => set({ resinLineIds: e.target.checked ? [...resin, l.id] : resin.filter((x) => x !== l.id) })}
                />
                {l.chemical.abbreviation || l.chemical.name}
              </label>
            ))}
          </div>
          {f.resinLineIds && (
            <button className="btn-ghost text-xs" onClick={() => set({ resinLineIds: undefined })}>
              reset to default (reactive + polymer roles)
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label">Network density (g/mL)</label>
            <NumberField value={a.networkDensity} onCommit={(v) => setA({ networkDensity: v })} placeholder="optional" />
          </div>
          <div>
            <label className="label">Temperature (K)</label>
            <NumberField value={a.temperatureK} onCommit={(v) => setA({ temperatureK: v })} placeholder="optional" />
          </div>
          <p className="col-span-2 text-[11px] text-slate-500">Both are needed for the optional ideal rubber-elasticity estimate (unfilled, isotropic, rubbery networks only).</p>
          <div>
            <label className="label">Wet film thickness (µm)</label>
            <NumberField value={a.wetFilmThickness} onCommit={(v) => setA({ wetFilmThickness: v })} placeholder="coatings" />
          </div>
        </div>
        {chainRx && (
          <div>
            <label className="label">Copolymerization (Mayo–Lewis, user reactivity ratios)</label>
            <div className="grid grid-cols-2 gap-1">
              {(['line1', 'line2'] as const).map((k, i) => (
                <select key={k} className="field-sm" value={a.copolymer?.[k] ?? ''} onChange={(e) => setA({ copolymer: { line1: '', line2: '', r1: 1, r2: 1, ...a.copolymer, [k]: e.target.value } })}>
                  <option value="">monomer {i + 1}</option>
                  {f.lines.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.chemical.abbreviation || l.chemical.name}
                    </option>
                  ))}
                </select>
              ))}
              <label className="text-xs">
                r₁ <NumberField className="field-sm w-16" value={a.copolymer?.r1} onCommit={(v) => a.copolymer && setA({ copolymer: { ...a.copolymer, r1: v ?? 1 } })} />
              </label>
              <label className="text-xs">
                r₂ <NumberField className="field-sm w-16" value={a.copolymer?.r2} onCommit={(v) => a.copolymer && setA({ copolymer: { ...a.copolymer, r2: v ?? 1 } })} />
              </label>
            </div>
            {a.copolymer && (
              <button className="btn-ghost text-xs" onClick={() => setA({ copolymer: undefined })}>
                remove
              </button>
            )}
          </div>
        )}
        {raft && (
          <div>
            <label className="label">RAFT initiator-derived chains (optional kinetics)</label>
            <div className="grid grid-cols-3 gap-1 text-xs">
              <label>
                f <NumberField className="field-sm w-full" value={a.initiatorEfficiency} onCommit={(v) => setA({ initiatorEfficiency: v })} />
              </label>
              <label>
                k_d (1/s) <NumberField className="field-sm w-full" value={a.kd} onCommit={(v) => setA({ kd: v })} />
              </label>
              <label>
                t (s) <NumberField className="field-sm w-full" value={a.time} onCommit={(v) => setA({ time: v })} />
              </label>
            </div>
          </div>
        )}
        <div>
          <label className="label">Description / preparation notes</label>
          <textarea className="field" rows={3} value={f.description ?? ''} onChange={(e) => set({ description: e.target.value || undefined })} />
        </div>
      </div>
    </details>
  );
}

function ComponentPicker({ onClose, onPick }: { onClose: () => void; onPick: (c: import('../../engine/types').Chemical) => void }) {
  const { db, upsertChemical } = useStore();
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const list = db.library.filter((c) => !q || [c.name, c.abbreviation, c.cas, c.formula].some((x) => x?.toLowerCase().includes(q.toLowerCase())));
  if (creating)
    return (
      <ChemicalEditor
        chemical={blankChemical()}
        title="New chemical (added to library and formulation)"
        onCancel={() => setCreating(false)}
        onSave={(c) => {
          upsertChemical(c);
          onPick(c);
        }}
      />
    );
  return (
    <Modal
      title="Add component"
      onClose={onClose}
      footer={
        <button className="btn" onClick={() => setCreating(true)}>
          <FlaskRound size={14} /> Create new chemical…
        </button>
      }
    >
      <input className="field mb-2" placeholder="Search library…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus aria-label="Search components" />
      <div className="max-h-[50vh] divide-y divide-slate-100 overflow-y-auto">
        {list.map((c) => (
          <button key={c.id} className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left hover:bg-teal-50" onClick={() => onPick(c)}>
            <span className="min-w-0">
              <span className="font-medium">{c.abbreviation ? `${c.abbreviation} — ` : ''}</span>
              <span>{c.name}</span>
              {c.lot && <span className="ml-1 text-xs text-slate-500">lot {c.lot}</span>}
            </span>
            <span className="shrink-0 text-xs text-slate-500">{catLabel(c.category)}</span>
          </button>
        ))}
        {list.length === 0 && <p className="p-2 text-sm text-slate-500">No match. Create a new chemical.</p>}
      </div>
    </Modal>
  );
}

function LineEditor({ f, lineId, setLine, onClose }: { f: Formulation; lineId: string; setLine: (id: string, p: Partial<FormulationLine>) => void; onClose: () => void }) {
  const { db } = useStore();
  const l = f.lines.find((x) => x.id === lineId);
  const [editChem, setEditChem] = useState(false);
  if (!l) return null;
  const lib = db.library.find((c) => c.id === l.libraryId);
  const st = l.stock;
  const setStock = (p: Partial<NonNullable<FormulationLine['stock']>> | null) => setLine(l.id, { stock: p === null ? undefined : { basis: 'wt_percent', value: 10, ...st, ...p } });
  if (editChem)
    return (
      <ChemicalEditor
        chemical={l.chemical}
        title={`Properties used in this formulation: ${l.chemical.name}`}
        onCancel={() => setEditChem(false)}
        onSave={(c) => {
          setLine(l.id, { chemical: { ...c, revision: l.chemical.revision } });
          setEditChem(false);
        }}
      />
    );
  const reactionIds = l.reactionIds ?? (f.reactions[0] ? [f.reactions[0].id] : []);
  return (
    <Modal title={l.chemical.name} onClose={onClose} footer={<button className="btn-primary" onClick={onClose}>Done</button>}>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => setEditChem(true)}>
            <Pencil size={14} /> Edit properties (this formulation only)
          </button>
          {lib && (
            <button className="btn" onClick={() => setLine(l.id, { chemical: structuredClone(lib) })} disabled={lib.revision === l.chemical.revision}>
              <RefreshCw size={14} /> Update from library {lib.revision === l.chemical.revision ? '(up to date)' : `(rev. ${lib.revision})`}
            </button>
          )}
        </div>
        {f.reactions.length > 1 && (l.role === 'reactive' || l.role === 'control_agent') && (
          <div>
            <label className="label">Takes part in reaction subsystem(s)</label>
            {f.reactions.map((r) => (
              <label key={r.id} className="mr-3 inline-flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={reactionIds.includes(r.id)}
                  onChange={(e) => setLine(l.id, { reactionIds: e.target.checked ? [...reactionIds, r.id] : reactionIds.filter((x) => x !== r.id) })}
                />
                {r.name}
              </label>
            ))}
            <Hint>Selecting several subsystems models dual cure (the ledger consumes groups stage by stage).</Hint>
          </div>
        )}
        <div>
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" checked={!!st} onChange={(e) => setStock(e.target.checked ? {} : null)} /> Dispensed as a stock solution
          </label>
          {st && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div>
                <label className="label">Concentration</label>
                <div className="flex gap-1">
                  <NumberField value={st.value} onCommit={(v) => setStock({ value: v ?? 0 })} min={0} ariaLabel="Stock concentration" />
                  <select className="field w-24" value={st.basis} onChange={(e) => setStock({ basis: e.target.value as 'wt_percent' })}>
                    <option value="wt_percent">wt%</option>
                    <option value="g_per_L">g/L</option>
                    <option value="mol_per_L">mol/L</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Solution density (g/mL)</label>
                <NumberField value={st.solutionDensity} onCommit={(v) => setStock({ solutionDensity: v })} placeholder={st.basis === 'wt_percent' ? 'optional' : 'required'} />
              </div>
              <div>
                <label className="label">Solvent</label>
                <TextField value={st.solventName} onCommit={(v) => setStock({ solventName: v || undefined })} />
              </div>
              <label className="flex items-end gap-1 pb-1">
                <input type="checkbox" checked={st.solventVolatile ?? true} onChange={(e) => setStock({ solventVolatile: e.target.checked })} /> solvent is volatile
              </label>
              <p className="col-span-2 text-xs text-slate-500">The dispensed amount is the mass/volume of solution. For dilute solutions you may enter the solvent density as an approximation — record that assumption in the notes.</p>
            </div>
          )}
        </div>
        <div>
          <label className="label">Line notes</label>
          <textarea className="field" rows={2} value={l.notes ?? ''} onChange={(e) => setLine(l.id, { notes: e.target.value || undefined })} />
        </div>
        <div className="rounded bg-slate-50 p-2 text-xs text-slate-600">
          <div>
            <b>Snapshot:</b> M = {l.chemical.mn ? `Mn ${l.chemical.mn}` : l.chemical.mw ?? 'unknown'} g/mol · ρ = {l.chemical.density ?? 'unknown'} g/mL · purity = {l.chemical.purity ?? 'not specified'} %
          </div>
          <div>{l.chemical.propertySource}</div>
        </div>
      </div>
    </Modal>
  );
}

