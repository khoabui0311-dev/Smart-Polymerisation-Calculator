import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Undo2, Redo2, Layers, Save, Download, MoreHorizontal, Copy, Trash2, Printer, Scale, ChevronRight, CheckCircle2, AlertTriangle, XCircle, Info, Plus, X, ArrowLeft } from 'lucide-react';
import { useStore, download, safeFileName, openPrint } from '../store';
import type { Constraint, Formulation, FormulationLine, ReactionSystem } from '../../engine/types';
import { calculate, C, formatSig, fromBase, getReactionModel, groupInventory, groupRegistry, isPredictive, newLine, newReactionSystem, REACTION_MODELS, describeConstraint, type CalculationResult } from '../../engine';
import { formulationJSON, formulationRows, recipeHTML, toCSV, toXLSX } from '../../io/export';
import { staleLines } from '../../storage/db';
import { Empty, MenuItem, Modal, NumberField, Popover } from '../components/ui';
import { ResultList } from '../components/Results';
import { AdvancedConstraintEditor, LineSpecEditor } from '../components/ConstraintEditors';
import { ChemicalEditor, blankChemical } from './Library';
import { Details, GelTab, LedgerTab, ModelTab, ActualTab, HistoryTab } from '../components/BottomTabs';
import { FormulationSettings, LineEditor } from '../components/WorkspaceParts';
import { FormulationTable } from '../components/FormulationTable';
import { TargetsSection } from '../components/Targets';
import { SeriesPanel } from '../components/SeriesPanel';
import { assumptions, friendlyStatus, lineName, suggestReactions, type FriendlyStatus, type StatusAction } from '../friendly';
import type { SpecKind } from '../specs';

export function WorkspacePage({ id }: { id: string }) {
  const { getFormulation, navigate } = useStore();
  const f = getFormulation(id);
  if (!f) {
    return (
      <div className="mx-auto max-w-3xl p-8">
        <Empty>
          This formulation does not exist (it may have been deleted).{' '}
          <button className="underline" onClick={() => navigate({ page: 'home' })}>
            Back to formulations
          </button>
        </Empty>
      </div>
    );
  }
  return <Workspace f={f} />;
}

/** Undo/redo over whole-formulation snapshots (in memory, per open workspace). */
function useUndo(f: Formulation, update: (f: Formulation) => void) {
  const past = useRef<Formulation[]>([]);
  const future = useRef<Formulation[]>([]);
  const [, bump] = useState(0);
  const cur = useRef(f);
  cur.current = f;
  const apply = useCallback(
    (g: Formulation) => {
      past.current.push(cur.current);
      if (past.current.length > 100) past.current.shift();
      future.current = [];
      update(g);
      bump((x) => x + 1);
    },
    [update],
  );
  const undo = useCallback(() => {
    const p = past.current.pop();
    if (!p) return;
    future.current.push(cur.current);
    update(p);
    bump((x) => x + 1);
  }, [update]);
  const redo = useCallback(() => {
    const n = future.current.pop();
    if (!n) return;
    past.current.push(cur.current);
    update(n);
    bump((x) => x + 1);
  }, [update]);
  return { apply, undo, redo, canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
}

const OPEN_KEY = 'polylab.ui.sections';
function useOpenSections() {
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}');
    } catch {
      return {};
    }
  });
  const toggle = (k: string) =>
    setOpen((o) => {
      const n = { ...o, [k]: !o[k] };
      localStorage.setItem(OPEN_KEY, JSON.stringify(n));
      return n;
    });
  return [open, toggle] as const;
}

function Workspace({ f }: { f: Formulation }) {
  const { db, updateFormulation, commitVersion, navigate, duplicate, deleteFormulation, upsertChemical } = useStore();
  const res = useMemo(() => calculate(f), [f]);
  const status = useMemo(() => friendlyStatus(f, res), [f, res]);
  const assum = useMemo(() => assumptions(f, res), [f, res]);
  const { apply, undo, redo, canUndo, canRedo } = useUndo(f, updateFormulation);
  const [target, setTarget] = useState<{ lineId: string; kind?: SpecKind } | null>(null);
  const [propsLine, setPropsLine] = useState<string | null>(null);
  const [advanced, setAdvanced] = useState<{ c?: Constraint } | null>(null);
  const [createName, setCreateName] = useState<string | null>(null);
  const [series, setSeries] = useState(false);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [notice, setNotice] = useState<string>();
  const [focusTarget, setFocusTarget] = useState<string>();
  const [open, toggle] = useOpenSections();
  const addRef = useRef<HTMLInputElement>(null);
  const dec = db.settings.massDecimals;
  const sig = db.settings.sigFigs;

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(undefined), notice && notice.length > 120 ? 12000 : 6000);
    return () => clearTimeout(t);
  }, [notice]);

  // Focus "add material" for a new, empty formulation.
  useEffect(() => {
    if (f.lines.length === 0) addRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 's' && !e.shiftKey) {
        // Ctrl+S: save a named version (the working state is always saved automatically)
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
        setSaveNote((n) => n ?? '');
        return;
      }
      if (k === 'p' && !e.shiftKey) {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
        printRef.current();
        return;
      }
      if (k !== 'z' && k !== 'y') return;
      const el = document.activeElement as HTMLElement | null;
      const isText = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
      // Ordinary text fields keep their own undo; table cells hand over to formulation undo
      // unless something has been typed in them.
      if (isText && (!el!.dataset.cell || el!.dataset.dirty === '1')) return;
      e.preventDefault();
      if (isText) el!.blur();
      if (k === 'y' || (k === 'z' && e.shiftKey)) redo();
      else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const setLine = (lineId: string, p: Partial<FormulationLine>) => apply({ ...f, lines: f.lines.map((l) => (l.id === lineId ? { ...l, ...p } : l)) });

  const onAction = (a: StatusAction) => {
    if (a.kind === 'remove-constraint' && a.id) apply({ ...f, constraints: f.constraints.filter((c) => c.id !== a.id) });
    if (a.kind === 'add-batch') {
      const el = document.querySelector<HTMLInputElement>('[data-cell="total:mass"]');
      el?.scrollIntoView({ block: 'center' });
      el?.focus();
    }
    if (a.kind === 'add-ratio' && a.id) {
      const m = getReactionModel(f.reactions.find((r) => r.id === a.id)!.config);
      const c = C.stoich(a.id, m.ratioNumerator ?? 'B', 1);
      apply({ ...f, constraints: [...f.constraints, c] });
      setFocusTarget(c.id);
    }
  };

  const exportAs = (kind: 'csv' | 'xlsx' | 'json' | 'print') => {
    const base = safeFileName(f.sampleId ? `${f.sampleId}_${f.name}` : f.name);
    if (kind === 'csv') download(`${base}.csv`, toCSV(formulationRows(f, res, dec)), 'text/csv;charset=utf-8');
    if (kind === 'xlsx') {
      const results = [...(res.reactions ?? []).flatMap((r) => r.sections.map((s) => ({ ...s, title: `${r.name}: ${s.title}` }))), ...(res.composition ?? [])];
      download(
        `${base}.xlsx`,
        toXLSX([
          { name: 'Formulation', rows: formulationRows(f, res, dec) },
          {
            name: 'Results',
            rows: [['Section', 'Quantity', 'Value', 'Unit', 'Category', 'Model / note'], ...results.flatMap((s) => s.items.map((it) => [s.title, it.label, it.value ?? it.text ?? '', it.unit ?? '', it.kind, [it.model, it.note].filter(Boolean).join(' — ')]))],
          },
          { name: 'Targets', rows: [['Target'], ...f.constraints.map((c) => [describeConstraint(c, f)])] },
        ]),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
    }
    if (kind === 'json') download(`${base}.polylab.json`, formulationJSON(f), 'application/json');
    if (kind === 'print') openPrint(recipeHTML(f, res, { decimals: dec }));
  };  const printRef = useRef(() => exportAs('print'));
  printRef.current = () => exportAs('print');


  const stale = staleLines(db, f);

  return (
    <div className="mx-auto max-w-[1180px] px-4 pb-28 pt-5 sm:px-8">
      {/* Header */}
      <div className="no-print mb-1 flex items-center justify-between gap-3">
        <button className="btn-ghost -ml-1.5 text-slate-500" onClick={() => navigate({ page: 'home' })}>
          <ArrowLeft size={15} /> Formulations
        </button>
        <div className="flex items-center gap-1 text-xs text-slate-500">
          <span className="mr-2 hidden sm:inline">Saved automatically</span>
          <button className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
            <Undo2 size={17} />
          </button>
          <button className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
            <Redo2 size={17} />
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="sr-only">{f.name}</h1>
          <TitleInput value={f.name} onCommit={(v) => apply({ ...f, name: v || 'Untitled formulation' })} />
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
            <label htmlFor="sample-id" className="shrink-0 whitespace-nowrap">Sample ID</label>
            <input
              id="sample-id"
              className="w-36 min-w-0 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 hover:border-slate-200 focus:border-teal-600 focus:bg-white focus:outline-none"
              defaultValue={f.sampleId ?? ''}
              placeholder="—"
              key={f.sampleId}
              onBlur={(e) => e.target.value !== (f.sampleId ?? '') && apply({ ...f, sampleId: e.target.value || undefined })}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            <label htmlFor="project" className="ml-3 shrink-0 whitespace-nowrap">
              Project
            </label>
            <input
              id="project"
              list="project-names"
              className="w-44 min-w-0 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 hover:border-slate-200 focus:border-teal-600 focus:bg-white focus:outline-none"
              defaultValue={f.project ?? ''}
              placeholder="—"
              key={`p-${f.project}`}
              onBlur={(e) => e.target.value.trim() !== (f.project ?? '') && apply({ ...f, project: e.target.value.trim() || undefined })}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            <datalist id="project-names">
              {[...new Set(db.formulations.map((x) => x.project).filter(Boolean))].map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2 pt-1">
          <button className="btn" onClick={() => navigate({ page: 'weigh', id: f.id })} disabled={res.solve.status !== 'solved'} title="Weighing mode: record what you actually weigh, with deviations">
            <Scale size={15} /> Weigh
          </button>
          <button
            className="btn"
            onClick={() => {
              const nid = duplicate(f.id);
              if (nid) navigate({ page: 'workspace', id: nid });
            }}
            title="Make a copy to modify (the original stays unchanged)"
          >
            <Copy size={15} /> Duplicate
          </button>
          <button className="btn" onClick={() => setSeries(true)}>
            <Layers size={15} /> Create series
          </button>
          <button className="btn" onClick={() => setSaveNote('')} title="Save a named version (Ctrl+S). Your work is also saved automatically.">
            <Save size={15} /> Save version
          </button>
          <Popover
            button={
              <>
                <Download size={15} /> Export
              </>
            }
            className="btn-primary"
            align="right"
            panelClass="w-60"
          >
            {(close) => (
              <>
                <MenuItem onClick={() => (close(), exportAs('print'))}>
                  <Printer size={14} /> Lab recipe (print / PDF)
                </MenuItem>
                <MenuItem onClick={() => (close(), exportAs('xlsx'))}>Excel workbook</MenuItem>
                <MenuItem onClick={() => (close(), exportAs('csv'))}>CSV table</MenuItem>
                <MenuItem onClick={() => (close(), exportAs('json'))}>JSON (complete record)</MenuItem>
              </>
            )}
          </Popover>
          <Popover button={<MoreHorizontal size={18} />} label="More actions" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" align="right" panelClass="w-52">
            {(close) => (
              <>
                <MenuItem
                  danger
                  onClick={() => {
                    close();
                    if (confirm(`Delete "${f.name}" and its version history? This cannot be undone.`)) {
                      deleteFormulation(f.id);
                      navigate({ page: 'home' });
                    }
                  }}
                >
                  <Trash2 size={14} /> Delete formulation
                </MenuItem>
              </>
            )}
          </Popover>
        </div>
      </div>

      {/* Reaction + targets: label column on the left, document-style properties */}
      <div className="mt-6">
        <PropRow label="Reaction" hint="Choose the chemistry to get equivalents, ratios and network predictions. Leave as a physical mixture for dilutions and blends.">
          <ReactionControls f={f} apply={apply} onNotice={setNotice} />
        </PropRow>
        <PropRow label="Targets" hint="What the formulation must satisfy. Amounts you do not fix yourself are calculated.">
          <TargetsSection
            f={f}
            apply={apply}
            conflictIds={status.conflictConstraintIds}
            onLineTarget={(lineId, kind) => setTarget({ lineId, kind })}
            onAdvanced={(c) => setAdvanced({ c })}
            focusId={focusTarget}
            onAdded={setFocusTarget}
          />
        </PropRow>
      </div>

      {/* Materials table */}
      <h2 className="mb-1 mt-8 text-sm font-semibold text-slate-900">Materials</h2>
      {stale.length > 0 && (
        <p className="mb-2 text-xs text-slate-500">
          {stale.length} material{stale.length > 1 ? 's were' : ' was'} edited in the library after being added; this formulation keeps the values it was made with.{' '}
          <button
            className="text-teal-800 underline"
            onClick={() =>
              apply({
                ...f,
                lines: f.lines.map((l) => {
                  const lib = db.library.find((c) => c.id === l.libraryId);
                  return lib && stale.some((s) => s.lineId === l.id) ? { ...l, chemical: structuredClone(lib) } : l;
                }),
              })
            }
          >
            Use the updated library values
          </button>
        </p>
      )}
      <FormulationTable
        f={f}
        res={res}
        apply={apply}
        status={status}
        onTarget={(lineId) => setTarget({ lineId })}
        onProperties={setPropsLine}
        onCreateMaterial={(name) => setCreateName(name)}
        onNotice={setNotice}
        addRef={addRef}
      />

      {/* Status, essential results, assumptions */}
      <StatusBox status={status} onAction={onAction} />
      {res.evaluation && <KeyResults f={f} res={res} />}
      {assum.length > 0 && <Assumptions items={assum} f={f} onEdit={setPropsLine} />}

      {/* Level 2 & 3 */}
      <div className="mt-10 border-t border-slate-200">
        <Section id="analysis" title="Scientific analysis" subtitle="equivalents, gel point, network and polymer predictions, with their assumptions" open={!!open.analysis} toggle={toggle}>
          <Analysis f={f} res={res} apply={apply} sig={sig} />
        </Section>
        <Section id="trace" title="Calculation details" subtitle="properties used, functional-group ledger, equations solved, references" open={!!open.trace} toggle={toggle}>
          <Traceability f={f} res={res} />
        </Section>
        <Section id="lab" title={`Lab records${f.actuals.length ? ` (${f.actuals.length})` : ''}`} subtitle="what was actually weighed, compared with the plan" open={!!open.lab} toggle={toggle}>
          <ActualTab f={f} res={res} set={(p) => apply({ ...f, ...p })} />
        </Section>
        <Section id="history" title={`Version history${f.history.length ? ` (${f.history.length})` : ''}`} subtitle="saved versions of this formulation" open={!!open.history} toggle={toggle}>
          <HistoryTab f={f} commit={commitVersion} />
        </Section>
      </div>

      {/* Dialogs */}
      {target && (
        <LineSpecEditor
          f={f}
          lineId={target.lineId}
          initialKind={target.kind}
          onClose={() => setTarget(null)}
          onApply={(c) => {
            const rest = f.constraints.filter((x) => x.ownerLineId !== target.lineId);
            apply({ ...f, constraints: c ? [...rest, c] : rest });
            setTarget(null);
          }}
        />
      )}
      {advanced && (
        <AdvancedConstraintEditor
          f={f}
          initial={advanced.c}
          onClose={() => setAdvanced(null)}
          onApply={(c) => {
            const i = f.constraints.findIndex((x) => x.id === c.id);
            apply({ ...f, constraints: i >= 0 ? f.constraints.map((x) => (x.id === c.id ? c : x)) : [...f.constraints, c] });
            setAdvanced(null);
          }}
        />
      )}
      {propsLine && <LineEditor f={f} lineId={propsLine} setLine={setLine} onClose={() => setPropsLine(null)} />}
      {createName !== null && (
        <ChemicalEditor
          chemical={{ ...blankChemical(), name: createName }}
          title="New material"
          onCancel={() => setCreateName(null)}
          onSave={(c) => {
            upsertChemical(c);
            apply({ ...f, lines: [...f.lines, newLine(c)] });
            setCreateName(null);
            setTimeout(() => addRef.current?.focus(), 50);
          }}
        />
      )}
      {series && <SeriesPanel f={f} onClose={() => setSeries(false)} />}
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
                  commitVersion(f, saveNote || undefined);
                  setSaveNote(null);
                  setNotice('Version saved.');
                }}
              >
                Save version
              </button>
            </>
          }
        >
          <p className="mb-3 text-sm text-slate-600">Your work is saved automatically. A version is a named snapshot you can compare with or return to later.</p>
          <label className="label" htmlFor="version-note">
            Note (optional)
          </label>
          <input id="version-note" className="field" value={saveNote} onChange={(e) => setSaveNote(e.target.value)} autoFocus placeholder="e.g. increased crosslinker to 15 mol%" />
        </Modal>
      )}
      {notice && (
        <div role="status" className="no-print fixed bottom-5 left-1/2 z-50 flex max-w-xl -translate-x-1/2 items-start gap-3 rounded-lg bg-slate-900 px-4 py-2.5 text-sm text-white shadow-lg">
          <span>{notice}</span>
          <button className="text-slate-500 hover:text-white" onClick={() => setNotice(undefined)} aria-label="Dismiss">
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------

function TitleInput({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [t, setT] = useState(value);
  useEffect(() => setT(value), [value]);
  return (
    <input
      aria-label="Formulation name"
      className="-ml-1.5 w-full rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-2xl font-semibold tracking-tight text-slate-900 hover:border-slate-200 focus:border-teal-600 focus:bg-white focus:outline-none"
      value={t}
      onChange={(e) => setT(e.target.value)}
      onBlur={() => t !== value && onCommit(t.trim())}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

function PropRow({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-1 border-b border-slate-100 py-3 md:grid-cols-[9.5rem_minmax(0,1fr)]">
      <div className="pt-1.5 text-sm font-medium text-slate-500" title={hint}>
        {label}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function Section({ id, title, subtitle, open, toggle, children }: { id: string; title: string; subtitle?: string; open: boolean; toggle: (k: string) => void; children: ReactNode }) {
  return (
    <section className="border-b border-slate-200">
      <button className="flex w-full items-center gap-2 py-4 text-left" onClick={() => toggle(id)} aria-expanded={open}>
        <ChevronRight size={17} className={`shrink-0 text-slate-500 transition-transform ${open ? 'rotate-90' : ''}`} />
        <span className="text-base font-semibold text-slate-900">{title}</span>
        {subtitle && <span className="hidden truncate text-sm text-slate-500 md:inline">— {subtitle}</span>}
      </button>
      {open && <div className="pb-8 pl-6">{children}</div>}
    </section>
  );
}

// ------------------------------------------------------------------------------------------

function ReactionControls({ f, apply, onNotice }: { f: Formulation; apply: (f: Formulation) => void; onNotice: (s: string) => void }) {
  /** Changing the chemistry must not silently reinterpret a functional-group ratio target. */
  const changeModel = (r: ReactionSystem, modelId: string) => {
    const before = getReactionModel(r.config);
    const after = getReactionModel({ ...r.config, modelId });
    const sideRefs = f.constraints.filter((c) => c.type === 'ratio' && JSON.stringify([c.num, c.den]).includes(`"reactionId":"${r.id}"`));
    const g: Formulation = { ...f, reactions: f.reactions.map((x) => (x.id === r.id ? { ...x, config: { ...x.config, modelId }, conversion: undefined } : x)) };
    if (!sideRefs.length) return apply(g);
    const name = (m: typeof before) => m.ratioName ?? `${m.sideB?.label ?? 'B'} : ${m.sideA?.label ?? 'A'}`;
    if (!after.sideA || !after.sideB) {
      apply({ ...g, constraints: g.constraints.filter((c) => !sideRefs.includes(c)) });
      onNotice(`${after.name} has no functional-group ratio, so the target “${name(before)} = ${sideRefs.map((c) => c.value).join(', ')}” was removed. Ctrl+Z restores it.`);
      return;
    }
    apply(g);
    onNotice(`Check the ratio target: “${sideRefs.map((c) => c.value).join(', ')}” was ${name(before)} and now means ${name(after)}. Ctrl+Z restores the previous reaction.`);
  };
  const setR = (id: string, p: Partial<ReactionSystem>) => apply({ ...f, reactions: f.reactions.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  const families = [...new Set(REACTION_MODELS.filter((m) => m.id !== 'none').map((m) => m.family))];
  const suggestions = f.reactions.every((r) => r.config.modelId === 'none') ? suggestReactions(f) : [];
  const multi = f.reactions.length > 1;
  return (
    <div className="space-y-2">
      {f.reactions.map((r, idx) => {
        const m = getReactionModel(r.config);
        return (
          <div key={r.id} className="flex flex-wrap items-center gap-2">
            {multi && (
              <input
                className="w-36 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm font-medium hover:border-slate-200 focus:border-teal-600 focus:outline-none"
                defaultValue={r.name}
                key={r.name}
                aria-label="Network / stage name"
                onBlur={(e) => e.target.value.trim() && e.target.value !== r.name && setR(r.id, { name: e.target.value.trim() })}
              />
            )}
            <select
              className="field w-auto min-w-[18rem] max-w-full"
              value={r.config.modelId}
              aria-label={multi ? `Reaction ${idx + 1}` : 'Reaction'}
              onChange={(e) => changeModel(r, e.target.value)}
            >
              <option value="none">No reaction — physical mixture / dilution</option>
              {families.map((fam) => (
                <optgroup key={fam} label={fam}>
                  {REACTION_MODELS.filter((x) => x.family === fam && x.id !== 'none').map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                      {!isPredictive(x) ? ' (amounts only)' : ''}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {m.byproduct && (
              <label className="flex items-center gap-1.5 text-sm text-slate-600">
                {m.byproduct.name}:
                <select className="rounded-md border-0 bg-transparent py-1 text-sm hover:bg-slate-100" value={r.byproductFate ?? 'removed'} onChange={(e) => setR(r.id, { byproductFate: e.target.value as 'removed' | 'retained' })}>
                  <option value="removed">removed</option>
                  <option value="retained">stays in material</option>
                </select>
              </label>
            )}
            {multi && (
              <>
                <label className="flex items-center gap-1 text-sm text-slate-500">
                  stage
                  <NumberField className="field w-14" value={r.stage} onCommit={(v) => setR(r.id, { stage: v ?? 1 })} ariaLabel="Stage" />
                </label>
                <button
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-red-600"
                  aria-label="Remove this reaction"
                  onClick={() =>
                    apply({
                      ...f,
                      reactions: f.reactions.filter((x) => x.id !== r.id),
                      constraints: f.constraints.filter((c) => !JSON.stringify(c).includes(r.id)),
                      lines: f.lines.map((l) => (l.reactionIds ? { ...l, reactionIds: l.reactionIds.filter((x) => x !== r.id) } : l)),
                    })
                  }
                >
                  <X size={15} />
                </button>
              </>
            )}
          </div>
        );
      })}
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm text-slate-600">
          <span>Reactive groups found. They could react by:</span>
          {suggestions.slice(0, 4).map((s) => (
            <button key={s.id} className="rounded-full border border-slate-300 px-2.5 py-0.5 text-sm hover:border-teal-600 hover:text-teal-800" onClick={() => setR(f.reactions[0].id, { config: { ...f.reactions[0].config, modelId: s.id } })}>
              {s.name}
            </button>
          ))}
          <span className="text-xs text-slate-500">— mechanisms are not equivalent; choose the one you run.</span>
        </div>
      )}
      {f.reactions[0]?.config.modelId !== 'none' && (
        <button className="btn-ghost text-xs text-slate-500" onClick={() => apply({ ...f, reactions: [...f.reactions, newReactionSystem('none', `Network ${f.reactions.length + 1}`, f.reactions.length + 1)] })}>
          <Plus size={13} /> Add a second network or cure stage (IPN, dual cure)
        </button>
      )}
      {multi && <p className="text-xs text-slate-500">Assign materials to a network from the material's properties (click its name).</p>}
    </div>
  );
}

// ------------------------------------------------------------------------------------------

const TONE: Record<string, { cls: string; icon: typeof Info }> = {
  ok: { cls: 'text-emerald-800', icon: CheckCircle2 },
  info: { cls: 'border border-sky-200 bg-sky-50 text-sky-900', icon: Info },
  warn: { cls: 'border border-amber-200 bg-amber-50 text-amber-900', icon: AlertTriangle },
  error: { cls: 'border border-red-200 bg-red-50 text-red-900', icon: XCircle },
};

function StatusBox({ status, onAction }: { status: FriendlyStatus; onAction: (a: StatusAction) => void }) {
  const t = TONE[status.tone];
  return (
    <div className="mt-5 space-y-2" aria-live="polite">
      <div role="status" className={`flex gap-2.5 rounded-lg ${status.tone === 'ok' ? 'px-0 py-1' : 'px-4 py-3'} ${t.cls}`}>
        <t.icon size={18} className="mt-0.5 shrink-0" />
        <div className="min-w-0 text-sm">
          <div className="font-semibold">{status.title}</div>
          {status.detail && status.tone !== 'ok' && <div className="mt-0.5 opacity-90">{status.detail}</div>}
          {status.actions.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {status.actions.map((a, i) => (
                <button key={i} className="rounded-md border border-current/20 bg-white/70 px-2.5 py-1 text-xs font-medium hover:bg-white" onClick={() => onAction(a)}>
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {status.notes.map((n, i) => (
        <div key={i} className={`flex gap-2.5 rounded-lg px-4 py-2.5 text-sm ${TONE[n.tone].cls}`}>
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <div>
            {n.text}
            {n.actions.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-2">
                {n.actions.map((a, k) => (
                  <button key={k} className="rounded-md border border-current/20 bg-white/70 px-2.5 py-1 text-xs font-medium hover:bg-white" onClick={() => onAction(a)}>
                    {a.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function KeyResults({ f, res }: { f: Formulation; res: CalculationResult }) {
  const { db } = useStore();
  const ev = res.evaluation!;
  const unit = db.settings.massUnit === 'auto' ? 'g' : db.settings.massUnit;
  const dec = unit === 'mg' ? Math.max(db.settings.massDecimals - 3, 1) : unit === 'kg' ? db.settings.massDecimals + 3 : db.settings.massDecimals;
  const items: { label: string; value: string; sub?: string }[] = [];
  items.push({ label: 'Total batch', value: `${fromBase(ev.totals.total, unit).toFixed(dec)} ${unit}`, sub: ev.totals.volume !== undefined && ev.totals.volumeComplete ? `≈ ${formatSig(ev.totals.volume, 4)} mL (additive volumes)` : undefined });
  for (const r of f.reactions) {
    const m = getReactionModel(r.config);
    const t = ev.reactions[r.id];
    if (m.mechanism === 'step' && t?.ratio !== undefined) {
      const lim = t.limiting === 'balanced' ? 'balanced' : `${(t.limiting === 'A' ? m.sideA?.label : m.sideB?.label) ?? t.limiting} limiting`;
      items.push({ label: `${t.ratioName ?? 'Ratio'}${f.reactions.length > 1 ? ` · ${r.name}` : ''}`, value: formatSig(t.ratio, 4), sub: lim });
    }
  }
  if (ev.totals.solvent > 1e-12) items.push({ label: 'Dry solids', value: `${((ev.totals.solids / ev.totals.total) * 100).toFixed(2)} wt%`, sub: `${ev.totals.solids.toFixed(dec)} g solids` });
  if (f.reactions.every((r) => r.config.modelId === 'none')) {
    const reg = groupRegistry(db.customGroups);
    const groups = [...new Set(f.lines.flatMap((l) => l.chemical.groups.map((g) => g.group)))];
    for (const g of groups.slice(0, 4)) {
      const v = groupInventory(f, ev, g);
      if (v !== undefined && v > 0) items.push({ label: `${reg.get(g)?.name ?? g} groups`, value: `${formatSig(v * 1000, 4)} mmol`, sub: 'present (no reaction chosen)' });
    }
  }
  return (
    <div className="mt-5 flex flex-wrap gap-x-12 gap-y-4">
      {items.map((it, i) => (
        <div key={i}>
          <div className="text-xs text-slate-500">{it.label}</div>
          <div className="num text-xl font-semibold text-slate-900">{it.value}</div>
          {it.sub && <div className="text-xs text-slate-500">{it.sub}</div>}
        </div>
      ))}
    </div>
  );
}

function Assumptions({ items, f, onEdit }: { items: { text: string; lineIds: string[]; warn?: boolean }[]; f: Formulation; onEdit: (lineId: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-5 text-sm text-slate-600">
      <div className="flex items-start gap-2">
        {items[0].warn ? <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-700" /> : <Info size={15} className="mt-0.5 shrink-0 text-slate-500" />}
        <div>
          <span className="font-medium text-slate-700">{items[0].warn ? 'Check: ' : 'Assumptions: '}</span>
          {items[0].text}
          {items.length > 1 && !open && ` (+${items.length - 1} more)`}{' '}
          <button className="text-teal-800 underline-offset-2 hover:underline" onClick={() => setOpen(!open)}>
            {open ? 'Hide' : 'Review'}
          </button>
        </div>
      </div>
      {open && (
        <ul className="mt-2 space-y-1.5 pl-6">
          {items.map((a, i) => (
            <li key={i} className={a.warn ? 'text-amber-800' : undefined}>
              {a.text}
              {a.lineIds.length > 0 && (
                <span className="ml-1">
                  {a.lineIds.map((id) => (
                    <button key={id} className="ml-1 rounded border border-slate-200 px-1.5 text-xs text-teal-800 hover:bg-slate-50" onClick={() => onEdit(id)}>
                      edit {lineName(f, id)}
                    </button>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------

function Analysis({ f, res, apply, sig }: { f: Formulation; res: CalculationResult; apply: (f: Formulation) => void; sig: number }) {
  const setR = (id: string, p: Partial<ReactionSystem>) => apply({ ...f, reactions: f.reactions.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  if (!res.evaluation) return <p className="text-sm text-slate-500">Available once all amounts are determined.</p>;
  return (
    <div className="space-y-10">
      {res.reactions?.map((ra) => {
        const r = f.reactions.find((x) => x.id === ra.reactionId)!;
        const m = ra.model;
        if (m.mechanism === 'none') return null;
        return (
          <div key={ra.reactionId}>
            <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
              <h3 className="text-base font-semibold text-slate-900">{m.name}</h3>
              <span className="text-xs text-slate-500">model status: {m.status}</span>
            </div>
            {isPredictive(m) && (
              <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-slate-600">
                <span>Evaluate at a stated conversion</span>
                <NumberField className="field w-24" value={r.conversion} onCommit={(v) => setR(r.id, { conversion: v })} placeholder="none" ariaLabel="Stated conversion" />
                {m.mechanism === 'step' && (
                  <select className="field w-auto" value={r.conversionOf ?? 'limiting'} onChange={(e) => setR(r.id, { conversionOf: e.target.value as 'limiting' })} aria-label="Conversion of">
                    <option value="limiting">of the limiting groups</option>
                    <option value="A">of {m.sideA?.label} groups</option>
                    <option value="B">of {m.sideB?.label} groups</option>
                  </select>
                )}
                {m.byproduct && (
                  <>
                    <span>· extent for retained mass</span>
                    <NumberField className="field w-24" value={r.byproductExtent} onCommit={(v) => setR(r.id, { byproductExtent: v })} placeholder="none" ariaLabel="Byproduct extent" />
                  </>
                )}
                <span className="text-xs text-slate-500">(0–1; without it, limits at complete conversion are shown)</span>
              </div>
            )}
            {ra.warnings.length > 0 && (
              <ul className="mb-4 space-y-1">
                {ra.warnings.map((w, i) => (
                  <li key={i} className="flex gap-2 text-sm text-amber-800">
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                    {w}
                  </li>
                ))}
              </ul>
            )}
            <ResultList sections={ra.sections} sig={sig} />
          </div>
        );
      })}
      {res.composition && res.composition.length > 0 && (
        <div>
          <h3 className="mb-3 text-base font-semibold text-slate-900">Composition</h3>
          <ResultList sections={res.composition} sig={sig} />
        </div>
      )}
      {(res.reactions ?? []).some((r) => r.gelCurve?.some((p) => p.pc !== null)) && (
        <div>
          <h3 className="mb-3 text-base font-semibold text-slate-900">Ideal gel point versus ratio</h3>
          <GelTab res={res} />
        </div>
      )}
      <div className="text-sm text-slate-500">
        <span className="text-indigo-600">model</span> = idealised theoretical prediction under the stated assumptions · <span className="text-amber-700">empirical</span> = uses your empirical parameters ·{' '}
        <span className="text-rose-700">needs experiment</span> = cannot be predicted from the formulation. Unmarked values are exact arithmetic.
      </div>
      <FormulationSettings f={f} set={(p) => apply({ ...f, ...p })} />
    </div>
  );
}

function Traceability({ f, res }: { f: Formulation; res: CalculationResult }) {
  const { db, navigate } = useStore();
  const [tab, setTab] = useState<'props' | 'ledger' | 'eq' | 'models'>('props');
  const reg = groupRegistry(db.customGroups);
  const d = res.solve.degreesOfFreedom;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-1 text-sm">
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Calculation details">
        {(
          [
            ['props', 'Properties used'],
            ['ledger', 'Functional-group ledger'],
            ['eq', 'Equations & solver'],
            ['models', 'Models & references'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`rounded-md px-3 py-1.5 ${tab === id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <button className="ml-auto text-sm text-teal-800 hover:underline" onClick={() => navigate({ page: 'methods' })}>
          Scientific methods →
        </button>
        
      </div>
      {tab === 'props' && <Details f={f} res={res} />}
      {tab === 'ledger' && <LedgerTab res={res} reg={reg} />}
      {tab === 'models' && <ModelTab res={res} f={f} />}
      {tab === 'eq' && (
        <div className="space-y-4 text-sm">
          <div>
            <h4 className="mb-1 font-semibold">Equations solved (one per entry or target)</h4>
            <ol className="list-decimal space-y-0.5 pl-5 text-slate-700">
              {f.constraints.map((c) => (
                <li key={c.id}>{describeConstraint(c, f)}</li>
              ))}
            </ol>
            <p className="mt-2 text-slate-500">
              Unknowns (dispensed masses): {d.unknowns} · equations: {d.constraints} · independent: {d.independent} · degrees of freedom left: {d.unknowns - d.independent} · solver status: {res.solve.status}
            </p>
          </div>
          <div>
            <h4 className="mb-1 font-semibold">Solver messages</h4>
            {res.diagnostics.length === 0 ? (
              <p className="text-slate-500">None.</p>
            ) : (
              <ul className="space-y-1">
                {res.diagnostics.map((x, i) => (
                  <li key={i} className="text-slate-700">
                    <span className="mr-2 font-mono text-xs text-slate-500">
                      {x.severity}/{x.code}
                    </span>
                    {x.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {res.evaluation && (
            <p className="text-slate-500">
              Mass balance: Σ lines = {res.evaluation.massBalance.sumLines.toFixed(9)} g; solids + solvent = {res.evaluation.massBalance.solidsPlusSolvent.toFixed(9)} g ({res.evaluation.massBalance.ok ? 'closed' : 'NOT closed'}).
            </p>
          )}
        </div>
      )}
    </div>
  );
}
