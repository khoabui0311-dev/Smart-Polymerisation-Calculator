import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Undo2, Redo2, Check, Layers, Save, Download, MoreHorizontal, Copy, Trash2, Printer, Scale, ChevronRight, CheckCircle2, AlertTriangle, XCircle, Info, Plus, X, FlaskConical, Microscope, History, Archive } from 'lucide-react';
import { useStore, download, safeFileName, openPrint, type WorkspaceTab } from '../store';
import type { Basis, Constraint, Formulation, FormulationLine, ReactionSystem } from '../../engine/types';
import { calculate, C, formatSig, fromBase, getReactionModel, groupInventory, groupRegistry, isPredictive, newLine, newReactionSystem, REACTION_MODELS, toBase, withoutInventory, describeConstraint, type CalculationResult } from '../../engine';
import { formulationJSON, formulationRows, recipeHTML, toCSV, toXLSX } from '../../io/export';
import { staleLines, withCurrentRecords } from '../../storage/db';
import { LibraryUpdate } from '../components/LibraryUpdate';
import { Empty, MenuItem, Modal, NumberField, Popover } from '../components/ui';
import { ResultList } from '../components/Results';
import { AdvancedConstraintEditor, LineSpecEditor } from '../components/ConstraintEditors';
import { ChemicalEditor, blankChemical } from './Library';
import { Details, GelTab, LedgerTab, ModelTab, HistoryTab } from '../components/BottomTabs';
import { FormulationSettings, LineEditor } from '../components/WorkspaceParts';
import { FormulationTable } from '../components/FormulationTable';
import { AddMaterial, withMaterials } from '../components/AddMaterial';
import { batchNumbers, groupBalance, reactionNumbers, stagedReason } from '../keyNumbers';
import { inSentence } from '../materialTags';
import { isBatchTarget } from '../rescale';
import { TargetsSection } from '../components/Targets';
import { BatchTargets, type BatchRequest } from '../components/BatchTargets';
import { SeriesView } from '../components/SeriesView';
import { WeighView } from '../components/WeighView';
import { Interpretation } from '../components/Interpretation';
import { assumptions, checkedLineIds, friendlyStatus, inputChecks, lineName, suggestReactions, type Assumption, type FriendlyStatus, type StatusAction } from '../friendly';
import type { SpecKind } from '../specs';

export function WorkspacePage({ id, tab }: { id: string; tab: WorkspaceTab }) {
  const { getFormulation, navigate } = useStore();
  const f = getFormulation(id);
  if (!f) {
    return (
      <div className="mx-auto max-w-3xl p-8">
        <Empty>
          This formulation does not exist (it may have been deleted).{' '}
          <button className="underline" onClick={() => navigate({ page: 'home' })}>
            Back to Recipes
          </button>
        </Empty>
      </div>
    );
  }
  return <Workspace f={f} tab={tab} />;
}

/** Undo/redo of recipe edits (in memory, per open workspace). Lab records and saved versions are never rolled back. */
function useUndo(f: Formulation, update: (f: Formulation) => boolean) {
  const past = useRef<Formulation[]>([]);
  const future = useRef<Formulation[]>([]);
  const [, bump] = useState(0);
  const cur = useRef(f);
  cur.current = f;
  const apply = useCallback(
    (g: Formulation) => {
      if (!update(g)) return; // refused: nothing changed, so there is nothing to undo
      past.current.push(cur.current);
      if (past.current.length > 100) past.current.shift();
      future.current = [];
      bump((x) => x + 1);
    },
    [update],
  );
  const undo = useCallback(() => {
    const p = past.current.pop();
    if (!p) return;
    future.current.push(cur.current);
    update(withCurrentRecords(p, cur.current));
    bump((x) => x + 1);
  }, [update]);
  const redo = useCallback(() => {
    const n = future.current.pop();
    if (!n) return;
    past.current.push(cur.current);
    update(withCurrentRecords(n, cur.current));
    bump((x) => x + 1);
  }, [update]);
  return { apply, undo, redo, canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
}


const TABS: { id: WorkspaceTab; label: string; icon: typeof Info; hint: string }[] = [
  { id: 'recipe', label: 'Recipe', icon: FlaskConical, hint: 'Materials, targets and amounts' },
  { id: 'weigh', label: 'Weigh', icon: Scale, hint: 'Record what you actually weigh' },
  { id: 'analysis', label: 'Analysis', icon: Microscope, hint: 'Every calculation: stoichiometry, gel point, network, composition, data used' },
  { id: 'series', label: 'Series', icon: Layers, hint: 'One-factor screening series' },
];

type Msg = { text: string; tone: 'info' | 'ok' | 'warn'; confirm?: { label: string; run: () => void } };

function Workspace({ f, tab }: { f: Formulation; tab: WorkspaceTab }) {
  const { db, updateFormulation: store, commitVersion, navigate, duplicate, deleteFormulation, upsertChemical, setSettings, savedAt, saveError } = useStore();
  const res = useMemo(() => calculate(f), [f]);
  const status = useMemo(() => friendlyStatus(f, res), [f, res]);
  const assum = useMemo(() => assumptions(f, res), [f, res]);
  const checks = useMemo(() => (res.solve.status === 'solved' ? inputChecks(f, res) : []), [f, res]);
  /** Store a change of this recipe; false, with a message, if it was refused and the recipe is as before. */
  const updateFormulation = useCallback((g: Formulation) => {
    const refused = store(g);
    if (refused) setMsg({ text: 'Not applied: a value is missing or too large to be stored. The recipe is as it was before.', tone: 'warn' });
    return !refused;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { apply, undo, redo, canUndo, canRedo } = useUndo(f, updateFormulation);
  const [target, setTarget] = useState<{ lineId: string; kind?: SpecKind } | null>(null);
  const [propsLine, setPropsLine] = useState<string | null>(null);
  const [purityLine, setPurityLine] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  /** Open the material at the value that is not stated. */
  const reviewInput = (lineId: string) => {
    if (tab !== 'recipe') setTab('recipe');
    if (checks.some((c) => c.unstated === 'purity' && c.lineIds.includes(lineId))) setPurityLine(lineId);
    else setPropsLine(lineId);
  };
  const [advanced, setAdvanced] = useState<{ c?: Constraint } | null>(null);
  const [createName, setCreateName] = useState<string | null>(null);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [versions, setVersions] = useState(false);
  const [msg, setMsg] = useState<Msg>();
  const [focusTarget, setFocusTarget] = useState<string>();
  const [subsystem, setSubsystem] = useState<string>('all');
  const [adding, setAdding] = useState(false);
  const addRef = useRef<HTMLInputElement>(null);
  const dec = db.settings.massDecimals;
  const sig = db.settings.sigFigs;
  // A message above the content moves everything below it. While the mouse button is down (a click that also leaves an
  // edited field), it waits, so that the click still reaches what was pressed.
  const pressed = useRef(false);
  const waiting = useRef<string>(undefined);
  const setNotice = useCallback((text: string) => {
    if (pressed.current) waiting.current = text;
    else setMsg({ text, tone: 'info' });
  }, []);
  useEffect(() => {
    const down = () => void (pressed.current = true);
    const up = () => {
      pressed.current = false;
      const text = waiting.current;
      waiting.current = undefined;
      if (text !== undefined) setTimeout(() => setMsg({ text, tone: 'info' }));
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, []);
  const [batchRequest, setBatchRequest] = useState<BatchRequest>();
  const askBatch = (basis: Basis) => setBatchRequest((x) => ({ basis, n: (x?.n ?? 0) + 1 }));
  // A request to focus a new target is for this visit of the recipe only.
  useEffect(() => {
    if (tab === 'recipe') return;
    setBatchRequest(undefined);
    setFocusTarget(undefined);
  }, [tab]);
  const setTab = (t: WorkspaceTab) => navigate({ page: 'workspace', id: f.id, tab: t });
  const addReaction = () => apply({ ...f, reactions: [...f.reactions, newReactionSystem('none', `Network ${f.reactions.length + 1}`, f.reactions.length + 1)] });
  const multi = f.reactions.length > 1;
  const sub = multi && f.reactions.some((r) => r.id === subsystem) ? subsystem : undefined;

  // Short confirmations clear themselves; warnings and questions stay until handled.
  useEffect(() => {
    if (!msg || msg.confirm || msg.tone === 'warn' || msg.text.length > 140) return;
    const t = setTimeout(() => setMsg(undefined), 8000);
    return () => clearTimeout(t);
  }, [msg]);

  // Recently opened (for the Workspace landing page)
  useEffect(() => {
    const prev = db.settings.recentIds ?? [];
    if (prev[0] !== f.id) setSettings({ recentIds: [f.id, ...prev.filter((x) => x !== f.id)].slice(0, 12) });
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
      if (tab !== 'recipe') setTab('recipe');
      askBatch('total');
    }
    if (a.kind === 'phr-reference' && a.id) setTarget({ lineId: a.id, kind: 'phr' });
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
  };
  const printRef = useRef(() => exportAs('print'));
  printRef.current = () => exportAs('print');

  const stale = staleLines(db, f);
  const solved = res.solve.status === 'solved';
  const openRecords = f.actuals.filter((a) => a.status !== 'final').length;
  const seriesCount = new Set(db.formulations.filter((x) => x.seriesId && (x.parentId === f.id || x.seriesId === f.seriesId)).map((x) => x.seriesId)).size;
  const ToneIcon = msg?.tone === 'warn' ? AlertTriangle : msg?.tone === 'ok' ? CheckCircle2 : Info;

  return (
    <div className="pb-16">
      {/* Formulation header: always visible */}
      <div className="recipe-header no-print sticky top-14 z-20 border-b border-slate-200 bg-[var(--color-canvas)]">
        <div className="mx-auto max-w-[1400px] px-4 pt-1.5 sm:px-6">
          <div className="recipe-title-row flex flex-wrap items-center gap-x-3 gap-y-1">
            <nav aria-label="Breadcrumb" className="flex min-w-0 max-w-[16rem] items-center gap-1 text-xs text-slate-500">
              <button className="hover:text-slate-900 hover:underline" onClick={() => navigate({ page: 'home' })}>
                Recipes
              </button>
              {f.seriesName && (
                <>
                  <ChevronRight size={12} className="shrink-0" />
                  <button className="truncate hover:text-slate-900 hover:underline" onClick={() => setTab('series')} title="Open the series">
                    {f.seriesName}
                  </button>
                </>
              )}
            </nav>
            <div className="min-w-0 max-w-full flex-1 basis-[15rem]">
              <h1 className="sr-only">{f.name}</h1>
              <TitleInput value={f.name} onCommit={(v) => apply({ ...f, name: v || 'Untitled formulation' })} />
            </div>
            <div className="recipe-metadata flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
            <label htmlFor="sample-id" className="shrink-0 whitespace-nowrap">
              Sample ID
            </label>
            <input
              id="sample-id"
              className="field-quiet w-24 min-w-0"
              defaultValue={f.sampleId ?? ''}
              placeholder="—"
              key={f.sampleId}
              onBlur={(e) => e.target.value !== (f.sampleId ?? '') && apply({ ...f, sampleId: e.target.value || undefined })}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            <label htmlFor="project" className="ml-1 shrink-0 whitespace-nowrap">
              Project
            </label>
            <input
              id="project"
              list="project-names"
              className="field-quiet w-32 min-w-0 xl:w-40"
              defaultValue={f.project ?? ''}
              placeholder="none (assign later)"
              key={`p-${f.project}`}
              onBlur={(e) => e.target.value.trim() !== (f.project ?? '') && apply({ ...f, project: e.target.value.trim() || undefined })}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            <datalist id="project-names">
              {[...new Set(db.formulations.map((x) => x.project).filter(Boolean))].map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
            {f.seriesVariable && (
              <span className="ml-2 whitespace-nowrap" title="This formulation is a member of a screening series">
                {f.seriesVariable} = <span className="num font-medium text-slate-700">{f.seriesValue !== undefined ? String(+f.seriesValue.toPrecision(6)) : '?'}</span>
              </span>
            )}
          </div>
            <div className="flex items-center gap-1 text-xs text-slate-500">
            <span className="whitespace-nowrap" aria-live="polite">
              {saveError ? <span className="font-medium text-red-700">Not saved</span> : savedAt ? <span className="hidden xl:inline">All changes saved</span> : ''}
              {f.archived && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">Archived</span>}
            </span>
            <button className="icon-btn" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
              <Undo2 size={16} />
            </button>
            <button className="icon-btn" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
              <Redo2 size={16} />
            </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"><div role="tablist" aria-label="Formulation views" className="recipe-tabs -mb-px flex max-w-full flex-[1_0_auto] gap-1 overflow-x-auto">
            {TABS.map((t) => (
              <button key={t.id} role="tab" id={`tab-${t.id}`} aria-controls="workspace-panel" aria-selected={tab === t.id} className="tab" title={t.hint} onClick={() => setTab(t.id)}>
                <t.icon size={15} />
                {t.label}
                {t.id === 'weigh' && f.actuals.length > 0 && <span className="text-xs text-slate-500">({f.actuals.length}{openRecords ? `, ${openRecords} open` : ''})</span>}
                {t.id === 'series' && seriesCount > 0 && <span className="text-xs text-slate-500">({seriesCount})</span>}
              </button>
            ))}
            {!solved && tab !== 'recipe' && res.solve.status !== 'empty' && (
              <span className={`ml-auto self-center whitespace-nowrap text-xs ${status.tone === 'error' ? 'text-red-700' : 'text-amber-800'}`} title={status.detail}>
                {status.title}
              </span>
            )}
          </div>
            <div className="recipe-actions flex flex-wrap items-center gap-2">
              <button
                className="btn"
                onClick={() => {
                  const nid = duplicate(f.id);
                  if (nid) navigate({ page: 'workspace', id: nid });
                }}
                aria-label="Duplicate"
                title="Duplicate: make a copy to modify (the original stays unchanged)"
              >
                <Copy size={15} /> <span className="hidden xl:inline">Duplicate</span>
              </button>
              <Popover
                button={
                  <>
                    <Download size={15} /> <span className="hidden xl:inline">Export</span>
                  </>
                }
                label="Export"
                className="btn"
                align="right"
                panelClass="w-60"
              >
                {(close) => (
                  <>
                    <MenuItem onClick={() => (close(), exportAs('print'))}>
                      <Printer size={14} /> Lab recipe (print / PDF) <span className="ml-auto text-xs text-slate-500">Ctrl+P</span>
                    </MenuItem>
                    <MenuItem onClick={() => (close(), exportAs('xlsx'))}>Excel workbook</MenuItem>
                    <MenuItem onClick={() => (close(), exportAs('csv'))}>CSV table</MenuItem>
                    <MenuItem onClick={() => (close(), exportAs('json'))}>JSON (complete record)</MenuItem>
                  </>
                )}
              </Popover>
              <Popover button={<MoreHorizontal size={18} />} label="More actions" className="icon-btn" align="right" panelClass="w-64">
                {(close) => (
                  <>
                    <MenuItem onClick={() => (close(), setSaveNote(''))}>
                      <Save size={14} /> Save version… <span className="ml-auto text-xs text-slate-500">Ctrl+S</span>
                    </MenuItem>
                    <MenuItem onClick={() => (close(), setVersions(true))}>
                      <History size={14} /> Version history ({f.history.length})
                    </MenuItem>
                    <MenuItem
                      onClick={() => {
                        close();
                        updateFormulation({ ...f, archived: f.archived ? undefined : true });
                        setMsg({ text: f.archived ? 'Restored from the archive.' : 'Archived. It is hidden from the Recipes list unless “Show archived” is on.', tone: 'ok' });
                      }}
                    >
                      <Archive size={14} /> {f.archived ? 'Restore from archive' : 'Archive'}
                    </MenuItem>
                    <MenuItem
                      danger
                      onClick={() => {
                        close();
                        if (confirm(`Delete "${f.name}", its version history and ${f.actuals.length} lab record(s)? This cannot be undone.`)) {
                          deleteFormulation(f.id);
                          navigate({ page: 'home' });
                        }
                      }}
                    >
                      <Trash2 size={14} /> Delete…
                    </MenuItem>
                  </>
                )}
              </Popover>
            </div>
          </div>
        </div>
        {msg && (
          <div className="mx-auto max-w-[1400px] px-4 pb-2 pt-2 sm:px-6">
            <div className={`msg ${msg.tone === 'warn' ? 'msg-warn' : msg.tone === 'ok' ? 'msg-ok' : 'msg-info'}`} role={msg.confirm ? 'alertdialog' : 'status'} aria-label={msg.confirm ? 'Confirm change' : undefined} data-testid="workspace-message">
              <ToneIcon size={16} className="mt-0.5 shrink-0" />
              <span className="flex-1">{msg.text}</span>
              {msg.confirm && (
                <>
                  <button
                    className="btn !py-0.5"
                    autoFocus
                    onClick={() => {
                      msg.confirm!.run();
                      setMsg(undefined);
                    }}
                  >
                    {msg.confirm.label}
                  </button>
                  <button className="btn-ghost !py-0.5" onClick={() => setMsg(undefined)}>
                    Keep the target
                  </button>
                </>
              )}
              {!msg.confirm && (
                <button className="icon-btn !p-0.5" onClick={() => setMsg(undefined)} aria-label="Dismiss message" title="Dismiss">
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="mx-auto max-w-[1400px] px-2 pt-1.5 sm:px-4">
      <div id="workspace-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className={`surface recipe-surface px-3 pb-4 sm:px-5 ${tab === 'recipe' ? 'recipe-editor' : ''}`}>
        {tab === 'recipe' && (
          <div className="recipe-layout" data-recipe-editor>
            <div className="recipe-main">
              {stale.length > 0 && (
                <div className="msg msg-info mb-3">
                  <Info size={16} className="mt-0.5 shrink-0" />
                  <span>
                    {stale.length} material{stale.length > 1 ? 's were' : ' was'} edited in the library after being added; this formulation keeps its own copy of the values it was made with.{' '}
                    <button className="font-medium text-teal-800 underline" onClick={() => setUpdating(true)}>
                      Compare with the library…
                    </button>
                  </span>
                </div>
              )}
              <div className="recipe-setup">
                {multi && <SubsystemBar f={f} res={res} value={sub ?? 'all'} onChange={setSubsystem} onAdd={addReaction} />}
                <div className="setup-row">
                  {(!multi || sub) && <ReactionControls f={f} apply={apply} onNotice={setNotice} only={sub} onAdd={addReaction} />}
                  <BatchTargets f={f} res={res} apply={apply} conflictIds={status.conflictConstraintIds} onNotice={setNotice} request={batchRequest} />
                  <LeadAmount f={f} apply={apply} conflictIds={status.conflictConstraintIds} />
                  <TargetsSection
                    f={f}
                    apply={apply}
                    conflictIds={status.conflictConstraintIds}
                    onLineTarget={(lineId, kind) => setTarget({ lineId, kind })}
                    onAdvanced={(c) => setAdvanced({ c })}
                    focusId={focusTarget}
                    onAdded={setFocusTarget}
                    onBatch={askBatch}
                    only={sub}
                  />
                </div>
                <ReactionSuggestions f={f} apply={apply} />
              </div>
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
                subsystem={sub}
                onConfirmReplace={(text, run) => setMsg({ text, tone: 'warn', confirm: { label: 'Replace the target', run } })}
                onBrowse={() => setAdding(true)}
              />
              {solved && <RecipeResults f={f} res={res} onAll={() => setTab('analysis')} />}
              {assum.length > 0 && <Assumptions items={assum} f={f} onEdit={setPropsLine} />}
            </div>
            <aside className="recipe-side" aria-label="Status of the recipe">
              <StatusBox status={status} toCheck={checkedLineIds(checks).length} onAction={onAction} onNext={setTab}>
                <button className="btn-primary recipe-start" onClick={() => setTab('weigh')} disabled={!solved} aria-describedby={checks.length ? 'input-checks' : undefined} title={!solved ? 'Available when every amount is determined' : checks.length ? 'Go to the Weigh view. Some material values are assumed, see below.' : 'Go to the Weigh view to record actual amounts'}>
                  <Scale size={16} /> Start weighing
                </button>
                {checks.length > 0 && <InputChecks f={f} checks={checks} onEdit={reviewInput} onWeigh={() => setTab('weigh')} />}
              </StatusBox>
              <BalanceBars f={f} res={res} only={sub} />
            </aside>
          </div>
        )}
        {tab === 'analysis' && <AnalysisView f={f} res={res} apply={apply} sig={sig} assum={assum} onEdit={(id) => (setTab('recipe'), setPropsLine(id))} />}
        {tab === 'weigh' && <WeighView f={f} res={res} save={updateFormulation} onReviewInput={reviewInput} />}
        {tab === 'series' && <SeriesView f={f} />}
      </div>
      </div>

      {/* Dialogs */}
      {target && (
        <LineSpecEditor
          f={f}
          lineId={target.lineId}
          initialKind={target.kind}
          onClose={() => setTarget(null)}
          onApply={(c, resinLineIds) => {
            const rest = f.constraints.filter((x) => x.ownerLineId !== target.lineId);
            apply({ ...f, constraints: c ? [...rest, c] : rest, ...(resinLineIds ? { resinLineIds } : {}) });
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
      {purityLine && <LineEditor key={purityLine} f={f} lineId={purityLine} setLine={setLine} onClose={() => setPurityLine(null)} purity />}
      {updating && (
        <LibraryUpdate
          items={stale.flatMap((s) => {
            const line = f.lines.find((l) => l.id === s.lineId)!;
            const lib = db.library.find((c) => c.id === line.libraryId);
            return lib ? [{ line, lib }] : [];
          })}
          records={f.actuals.filter((a) => a.recipe).length}
          onClose={() => setUpdating(false)}
          onApply={(ids) => {
            apply({
              ...f,
              lines: f.lines.map((l) => {
                const lib = ids.includes(l.id) ? db.library.find((c) => c.id === l.libraryId) : undefined;
                return lib ? { ...l, chemical: structuredClone(withoutInventory(lib)) } : l;
              }),
            });
            setUpdating(false);
            setMsg({ text: `Library values applied to ${ids.map((id) => lineName(f, id)).join(', ')}. Ctrl+Z restores the previous values.`, tone: 'ok' });
          }}
        />
      )}
      {adding && (
        <AddMaterial
          f={f}
          subsystem={sub}
          onClose={() => setAdding(false)}
          onCreate={(name) => (setAdding(false), setCreateName(name))}
          onAdd={(chemicals) => {
            const next = withMaterials(f, chemicals, sub);
            apply(next.f);
            if (next.notice) setNotice(next.notice);
            setAdding(false);
          }}
        />
      )}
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
      {versions && (
        <Modal title={`Version history (${f.history.length})`} onClose={() => setVersions(false)} wide>
          <HistoryTab f={f} commit={commitVersion} />
        </Modal>
      )}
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
                  setMsg({ text: 'Version saved. See More → Version history.', tone: 'ok' });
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
    </div>
  );
}

/** Multi-network summary and subsystem selector (All materials / each network). */
function SubsystemBar({ f, res, value, onChange, onAdd }: { f: Formulation; res: CalculationResult; value: string; onChange: (id: string) => void; onAdd: () => void }) {
  const ev = res.evaluation;
  const total = ev?.totals.total;
  const memberOf = (l: FormulationLine) => l.reactionIds ?? [f.reactions[0].id];
  const stages = new Set(f.reactions.map((r) => r.stage ?? 1));
  return (
    <div className="mb-1 space-y-1.5" data-subsystems>
      <div className="flex flex-wrap items-center gap-1.5">
      <div className="contents" role="tablist" aria-label="Show subsystem">
        <button role="tab" aria-selected={value === 'all'} className="chip" onClick={() => onChange('all')}>
          All materials
        </button>
        {f.reactions.map((r) => (
          <button key={r.id} role="tab" aria-selected={value === r.id} className="chip" onClick={() => onChange(r.id)}>
            {r.name}
          </button>
        ))}
      </div>
        <button className="btn-ghost text-xs text-slate-500" onClick={onAdd} title="Add an independently formulated network or a sequential cure stage">
          <Plus size={13} /> Add network or stage
        </button>
      </div>
      {value !== 'all' && (() => {
        const r = f.reactions.find((x) => x.id === value)!;
        const m = getReactionModel(r.config);
        const idx = f.lines.map((l, i) => (memberOf(l).includes(r.id) ? i : -1)).filter((i) => i >= 0);
        const mass = ev ? idx.reduce((s, i) => s + ev.lines[i].mass, 0) : undefined;
        const t = ev?.reactions[r.id];
        return (
          <p className="text-sm text-slate-600" data-subsystem-summary>
            Stage {r.stage ?? 1} · {idx.length} materials · {mass !== undefined ? `${mass.toFixed(3)} g` : '—'}
            {mass !== undefined && total ? ` (${((100 * mass) / total).toFixed(1)} wt% of batch)` : ''}
            {t?.ratio !== undefined ? ` · ${t.ratioName} ${formatSig(t.ratio, 4)}` : ''} · {r.conversion !== undefined ? `p = ${r.conversion}` : 'complete conversion assumed'}
            {m.byproduct ? ` · ${m.byproduct.name} ${r.byproductFate === 'retained' ? 'retained' : 'removed'}` : ''}. Rows of other networks are dimmed.
          </p>
        );
      })()}
      {value === 'all' && (<>
      <div className="relative overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500">
              <th className="py-0.5 pr-3 font-medium">Network</th>
              <th className="py-0.5 pr-3 font-medium">Stage</th>
              <th className="py-0.5 pr-3 font-medium">Mechanism</th>
              <th className="whitespace-nowrap py-0.5 pr-3 text-right font-medium" title="Sum of the masses weighed for this network's materials (before reaction, solvent and stock-solution liquid included)">
                Weighed (g)
              </th>
              <th className="whitespace-nowrap py-0.5 pr-3 font-medium" title="Precursor mass as a percentage of everything weighed — not the composition of the cured, dry material">
                Share of total weighed
              </th>
              <th className="py-0.5 pr-3 font-medium">Group ratio</th>
              <th className="py-0.5 font-medium">Conversion / byproduct</th>
            </tr>
          </thead>
          <tbody>
            {f.reactions.map((r) => {
              const m = getReactionModel(r.config);
              const idx = f.lines.map((l, i) => (memberOf(l).includes(r.id) ? i : -1)).filter((i) => i >= 0);
              const mass = ev ? idx.reduce((s, i) => s + ev.lines[i].mass, 0) : undefined;
              const t = ev?.reactions[r.id];
              return (
                <tr key={r.id} className={`border-t border-slate-100 ${value === r.id ? 'bg-teal-50/60' : ''}`}>
                  <td className="py-0.5 pr-3">
                    <button className="whitespace-nowrap text-left font-medium text-slate-900 hover:text-teal-800 hover:underline" onClick={() => onChange(r.id)}>
                      {r.name}
                    </button>
                  </td>
                  <td className="num py-0.5 pr-3">{r.stage ?? 1}</td>
                  <td className="max-w-[18rem] truncate py-0.5 pr-3 text-slate-700" title={m.name}>{m.id === 'none' ? 'No reaction chosen' : m.name}</td>
                  <td className="num py-0.5 pr-3 text-right">{mass !== undefined ? mass.toFixed(3) : '—'}</td>
                  <td className="py-0.5 pr-3">
                    {mass !== undefined && total ? (
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <span className="h-2 w-14 rounded-full bg-slate-100" aria-hidden>
                          <span className="block h-2 rounded-full" style={{ width: `${Math.min(100, (100 * mass) / total)}%`, background: 'var(--color-sage)' }} />
                        </span>
                        <span className="num">{((100 * mass) / total).toFixed(1)} wt%</span>
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="whitespace-nowrap py-0.5 pr-3">{t?.ratio !== undefined ? `${t.ratioName} ${formatSig(t.ratio, 4)}` : '—'}</td>
                  <td className="whitespace-nowrap py-0.5 text-slate-600">
                    {[r.conversion !== undefined ? `p = ${r.conversion}` : 'complete conversion assumed', m.byproduct ? `${m.byproduct.name} ${r.byproductFate === 'retained' ? 'retained' : 'removed'}` : ''].filter(Boolean).join(' · ')}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        {stages.size > 1 ? 'Different stage numbers are cured sequentially. ' : 'All networks are formulated in the same stage. '}
        Shares: as-weighed precursors; shared materials may count in multiple networks. Dry mass and composition: Analysis. Composition does not establish morphology.
      </p>
      </>)}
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
      className="-ml-1.5 w-full rounded-md border border-transparent bg-transparent px-1.5 py-0 text-lg font-semibold tracking-tight text-slate-900 hover:border-slate-200 focus:border-teal-600 focus:bg-white focus:outline-none"
      value={t}
      onChange={(e) => setT(e.target.value)}
      onBlur={() => t !== value && onCommit(t.trim())}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}



// ------------------------------------------------------------------------------------------

function ReactionControls({ f, apply, onNotice, only, onAdd }: { f: Formulation; apply: (f: Formulation) => void; onNotice: (s: string) => void; only?: string; onAdd: () => void }) {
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
  const multi = f.reactions.length > 1;
  return (
    <div className="setup-field">
      <span className="setup-label">
        Reaction
        {!multi && f.reactions[0]?.config.modelId !== 'none' && (
          <button className="ml-3 text-teal-800 hover:underline" onClick={onAdd} title="Add a second network or cure stage (IPN, dual cure)">
            Add a second network
          </button>
        )}
      </span>
      {f.reactions.map((r, idx) => {
        if (only && r.id !== only) return null;
        const m = getReactionModel(r.config);
        return (
          <div key={r.id} className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            {multi && (
              <input
                className="w-56 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm font-medium hover:border-slate-200 focus:border-teal-600 focus:outline-none"
                defaultValue={r.name}
                key={r.name}
                aria-label="Network / stage name"
                onBlur={(e) => e.target.value.trim() && e.target.value !== r.name && setR(r.id, { name: e.target.value.trim() })}
              />
            )}
            <select
              className="field w-[13rem] max-w-full"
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
    </div>
  );
}

function ReactionSuggestions({ f, apply }: { f: Formulation; apply: (f: Formulation) => void }) {
  const suggestions = f.reactions.every((r) => r.config.modelId === 'none') ? suggestReactions(f) : [];
  if (!suggestions.length) return null;
  const first = f.reactions[0];
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-slate-600">
      <span>Reactive groups found. They could react by:</span>
      {suggestions.slice(0, 4).map((s) => (
        <button key={s.id} className="rounded-full border border-slate-300 px-2.5 py-0.5 text-sm hover:border-teal-600 hover:text-teal-800" onClick={() => apply({ ...f, reactions: f.reactions.map((r) => (r === first ? { ...r, config: { ...r.config, modelId: s.id } } : r)) })}>
          {s.name}
        </button>
      ))}
      <span className="text-xs text-slate-500">The mechanisms are not equivalent; choose the one you run.</span>
    </div>
  );
}

/** The amount the recipe is built on, when exactly one reactive material was given a mass and no batch size is set. */
function LeadAmount({ f, apply, conflictIds }: { f: Formulation; apply: (f: Formulation) => void; conflictIds: string[] }) {
  if (f.constraints.some(isBatchTarget)) return null;
  const given = f.constraints.filter((c) => c.type === 'value' && c.target.type === 'line' && c.quantity === 'mass' && f.lines.some((l) => l.id === c.ownerLineId && l.role === 'reactive'));
  const c = given[0];
  if (given.length !== 1 || c.type !== 'value') return null;
  const unit = ['mg', 'g', 'kg'].includes(c.displayUnit ?? '') ? c.displayUnit! : 'g';
  const name = lineName(f, c.ownerLineId!);
  return (
    <label className={`setup-field ${conflictIds.includes(c.id) ? 'setup-conflict' : ''}`} data-lead-amount>
      <span className="setup-label">{name} ({unit})</span>
      <NumberField className="field w-24 text-right font-semibold" value={fromBase(c.value, unit)} min={0} ariaLabel={`Amount of ${name} (${unit})`} onCommit={(v) => v !== undefined && apply({ ...f, constraints: f.constraints.map((x) => (x.id === c.id ? { ...c, value: toBase(v, unit) } : x)) })} />
    </label>
  );
}

/** Reactive equivalents of both sides, drawn on one scale. */
function BalanceBars({ f, res, only }: { f: Formulation; res: CalculationResult; only?: string }) {
  const rows = f.reactions.filter((r) => !only || r.id === only).flatMap((r) => {
    const b = groupBalance(f, res, r.id);
    return b ? [{ r, b }] : [];
  });
  if (!rows.length) return null;
  return (
    <div className="recipe-balance" data-balance-bars>
      <h2>Group balance (meq)</h2>
      {rows.map(({ r, b }) => {
        const top = Math.max(b.eqA, b.eqB);
        return (
          <div key={r.id} className="mt-2">
            {f.reactions.length > 1 && <div className="text-[13px] text-slate-600">{r.name}</div>}
            <div className="balance-rows">
              {(['A', 'B'] as const).map((s) => {
                const eq = s === 'A' ? b.eqA : b.eqB;
                return (
                  <div key={s} className="contents">
                    <span>{b.labels[s]}</span>
                    <span className="balance-track" aria-hidden="true"><span className={`balance-${s.toLowerCase()}`} style={{ width: `${top > 0 ? (100 * eq) / top : 0}%` }} /></span>
                    <span className="num text-right">{formatSig(eq * 1000, 4)}</span>
                  </div>
                );
              })}
            </div>
            <p className="mt-1.5 text-[13px] text-slate-600" data-balance-text>
              {!b.both ? `${b.eqA > 0 ? b.labels.B : b.labels.A} groups are missing.` : b.balanced ? 'The groups are balanced.' : <><strong>{b.limiting}</strong> limiting, {inSentence(b.other)} in {formatSig(b.excess!, 3)} % excess</>}
            </p>
          </div>
        );
      })}
    </div>
  );
}

/** The results a formulator reads first, right under the table. */
function RecipeResults({ f, res, onAll }: { f: Formulation; res: CalculationResult; onAll: () => void }) {
  const { db } = useStore();
  const blocks = (res.reactions ?? []).filter((ra) => ra.model.mechanism !== 'none');
  const batch = batchNumbers(f, res, groupRegistry(db.customGroups));
  if (!blocks.length && !batch.length) return null;
  const list = (items: ReturnType<typeof batchNumbers>) => (
    <dl className="key-results">
      {items.map((k) => (
        <div key={k.key} data-key-result={k.key}>
          <dt>{k.label}{k.sub && <small>{k.sub}</small>}</dt>
          <dd className="num">{k.value}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <section className="recipe-results" aria-labelledby="key-results-h" data-recipe-results>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 id="key-results-h">Key results</h2>
        <button className="btn" onClick={onAll}>All calculations</button>
      </div>
      {blocks.map((ra) => (
        <div key={ra.reactionId} className="mb-1">
          {blocks.length > 1 && <h3 className="mt-2 text-sm font-semibold text-slate-700">{ra.name}</h3>}
          {list(reactionNumbers(f, res, ra))}
          {stagedReason(ra) && <p className="mt-1 text-sm text-slate-600">{stagedReason(ra)}</p>}
        </div>
      ))}
      {batch.length > 0 && list(batch)}
    </section>
  );
}

// ------------------------------------------------------------------------------------------

const TONE: Record<string, { cls: string; icon: typeof Info }> = {
  ok: { cls: 'border border-emerald-200/80 bg-emerald-50/60 text-emerald-900', icon: CheckCircle2 },
  info: { cls: 'border border-teal-200 bg-teal-50/70 text-teal-900', icon: Info },
  warn: { cls: 'border border-amber-200 bg-amber-50 text-amber-900', icon: AlertTriangle },
  error: { cls: 'border border-red-200 bg-red-50 text-red-900', icon: XCircle },
};

/**
 * Values the calculation had to assume, next to "Start weighing": what they are, a direct way to each input, and
 * the choice to go on with them. Nothing is filled in or marked as accepted.
 */
function InputChecks({ f, checks, onEdit, onWeigh }: { f: Formulation; checks: Assumption[]; onEdit: (lineId: string) => void; onWeigh: () => void }) {
  const n = checkedLineIds(checks).length;
  const label = `${n} material${n > 1 ? 's' : ''} to check before weighing`;
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} data-input-checks>
      <Popover
        button={
          <span id="input-checks" className="flex items-center gap-1.5">
            <AlertTriangle size={15} className="shrink-0" /> <span>{label}</span>
          </span>
        }
        className="w-full rounded-lg bg-[#fdf1dd] px-3 py-2 text-left text-sm font-medium text-[#7a4a0c] hover:bg-[#fbe7c6]"
        align="right"
        panelClass="w-80"
        panelRole="dialog"
        label={label}
      >
        {(close) => (
          <div className="space-y-3 p-2 text-sm">
            {checks.map((c, i) => (
              <div key={i}>
                <p className="text-slate-800">{c.text}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {c.lineIds.map((id) => (
                    <button key={id} type="button" className="btn !px-2 !py-0.5 text-xs" onClick={() => (close(), ref.current?.querySelector('button')?.focus(), onEdit(id))}>
                      {c.unstated === 'purity' ? 'Enter purity of' : 'Open'} {lineName(f, id)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div className="border-t border-slate-200 pt-2">
              <p className="mb-1.5 text-xs text-slate-600">If these assumptions suit this preparation, you can go on. They stay marked as not stated.</p>
              <button type="button" className="btn" onClick={() => (close(), onWeigh())}>
                <Scale size={14} /> Weigh with these assumptions
              </button>
            </div>
          </div>
        )}
      </Popover>
    </div>
  );
}

function StatusBox({ status, toCheck, onAction, onNext, children }: { status: FriendlyStatus; children?: ReactNode; toCheck: number; onAction: (a: StatusAction) => void; onNext?: (tab: 'analysis' | 'weigh' | 'series') => void }) {
  const t = TONE[status.tone];
  const ok = status.tone === 'ok';
  return (
    <div className="space-y-3" aria-live="polite" data-testid="calc-status-box">
      <div role="status" data-testid="calc-status" className={`flex gap-2.5 rounded-lg px-3 py-2.5 ${t.cls}`}>
        <t.icon size={18} className="mt-0.5 shrink-0" />
        <div className="min-w-0 text-sm">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <span className="font-semibold">{status.title}</span>
            {ok && status.satisfied && status.satisfied.length > 0 && (
              <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-slate-700" aria-label="Satisfied targets" data-satisfied title={status.satisfied.join('\n')}>
                <li className="text-slate-600">{status.satisfied.length > 2 ? `All ${status.satisfied.length} targets and entries above are satisfied.` : 'Satisfied:'}</li>
                {status.satisfied.length <= 2 && status.satisfied.map((x, i) => (
                  <li key={i} className="flex items-center gap-1">
                    <Check size={13} className="text-emerald-700" /> {x}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {status.detail && !ok && <div className="mt-0.5 opacity-90">{status.detail}</div>}
          {status.why && <div className="mt-0.5 text-[13px] opacity-80" data-status-why>Why: {status.why}</div>}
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
      {children}
      {ok && (
        <div className="recipe-next-actions flex flex-wrap items-center gap-2 text-[13px] text-slate-600" data-next-steps data-readiness={toCheck ? 'check' : 'ready'}>
          {onNext && (
            <>
              {!toCheck && <b className="basis-full font-semibold text-emerald-900">Ready to weigh.</b>}
              <button className="btn !px-2.5 !py-1 text-[13px]" onClick={() => onNext('analysis')}>
                Check the analysis
              </button>
              <button className="btn !px-2.5 !py-1 text-[13px]" onClick={() => onNext('series')}>
                <Layers size={13} /> Plan a series
              </button>
            </>
          )}
          <span className="text-xs text-slate-500" data-solved-disclaimer>
            Solved = consistent arithmetic, not a prediction of experimental success or safety.
          </span>
        </div>
      )}
      {status.notes.map((n, i) => (
        <div key={i} className={`flex gap-2.5 rounded-md px-3 py-2 text-sm ${TONE[n.tone].cls}`}>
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
      const fn = res.reactions?.find(ra => ra.reactionId === r.id)?.sections.flatMap(s => s.items).find(x => x.key === 'fnAll');
      if (fn?.value !== undefined && Number.isFinite(fn.value)) items.push({label: `Average functionality${f.reactions.length > 1 ? ` · ${r.name}` : ''}`, value: formatSig(fn.value,4), sub:'Molecule-number average · reactive species'});
    }
  }
  if (ev.totals.solvent > 1e-12) items.push({ label: ev.totals.retainedLiquid > 0 ? 'Matrix precursor fraction' : 'Dry solids', value: `${((ev.totals.solids / ev.totals.total) * 100).toFixed(2)} wt%`, sub: `${ev.totals.solids.toFixed(dec)} g ${ev.totals.retainedLiquid > 0 ? 'matrix' : 'solids'}` });
  if(ev.totals.retainedLiquid > 0 && Number.isFinite(ev.totals.retained) && ev.totals.retained > 0) items.push({label:'Designated liquid in final material',value:`${(100*ev.totals.retainedLiquid/ev.totals.retained).toFixed(2)} wt%`,sub:`${ev.totals.retainedLiquid.toFixed(dec)} g retained liquid`});
  if (f.reactions.every((r) => r.config.modelId === 'none')) {
    const reg = groupRegistry(db.customGroups);
    const groups = [...new Set(f.lines.flatMap((l) => l.chemical.groups.map((g) => g.group)))];
    for (const g of groups.slice(0, 4)) {
      const v = groupInventory(f, ev, g);
      if (v !== undefined && v > 0) items.push({ label: `${reg.get(g)?.name ?? g} groups`, value: `${formatSig(v * 1000, 4)} mmol`, sub: 'present (no reaction chosen)' });
    }
  }
  return (
    <div className="analysis-key-results grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
      {items.map((it, i) => (
        <div key={i} className="analysis-key-result">
          <div className="text-sm font-medium text-slate-600">{it.label}</div>
          <div className="num text-2xl font-semibold tracking-tight text-slate-900">{it.value}</div>
          {it.sub && <div className="text-xs text-slate-500">{it.sub}</div>}
        </div>
      ))}
    </div>
  );
}

function Assumptions({ items, f, onEdit }: { items: { text: string; lineIds: string[]; warn?: boolean }[]; f: Formulation; onEdit: (lineId: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="text-sm text-slate-600">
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

function ASection({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <details className="analysis-detail">
      <summary className="cursor-pointer font-semibold text-slate-900">{title}</summary>
      {note && <p className="mt-2 text-xs text-slate-600">{note}</p>}
      <div className="mt-3">{children}</div>
    </details>
  );
}

function AnalysisView({
  f,
  res,
  apply,
  sig,
  assum,
  onEdit,
}: {
  f: Formulation;
  res: CalculationResult;
  apply: (f: Formulation) => void;
  sig: number;
  assum: { text: string; lineIds: string[]; warn?: boolean }[];
  onEdit: (lineId: string) => void;
}) {
  const { db } = useStore();
  const setR = (id: string, p: Partial<ReactionSystem>) => apply({ ...f, reactions: f.reactions.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  if (!res.evaluation)
    return (
      <div className="msg msg-warn mt-4" role="status">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
        No analysis is shown while the recipe is not solved — results would not correspond to a real formulation. Complete the recipe in the Recipe tab.
      </div>
    );
  const reg = groupRegistry(db.customGroups);
  const hasRx = f.reactions.some((r) => r.config.modelId !== 'none');
  const mb = res.evaluation.massBalance;
  return (
    <div className="space-y-4 pt-4" data-analysis>
      <section aria-labelledby="interpretation-heading">
        <h2 id="interpretation-heading" className="text-xl font-semibold tracking-tight text-slate-900">Key formulation parameters</h2>
        <p className="mb-3 mt-1 text-sm text-slate-600">Calculated from your formulation. Ideal-model results are not experimental measurements.</p>
        <div className="mb-4">
          <Interpretation f={f} res={res} onReactionChange={setR} />
        </div>
        <KeyResults f={f} res={res} />
        {((res.reactions ?? []).some(ra => ra.warnings.length > 0) || assum.some(a => a.warn)) && (
          <details className="analysis-warning mt-3" open>
            <summary className="cursor-pointer font-medium">Review model limitations</summary>
            {(res.reactions ?? []).flatMap(ra => ra.warnings.map((w, i) => <p key={ra.reactionId + i} className="mt-1 text-sm">{ra.name}: {w}</p>))}
            {assum.filter(a => a.warn).map((a,i) => <p key={i} className="mt-1 text-sm">{a.text}</p>)}
          </details>
        )}

        <details className="mt-3 text-xs text-slate-600">
          <summary className="cursor-pointer font-medium">How to read these results</summary>
          <p className="mt-2"><span className="text-indigo-700">Model</span> = idealised theoretical prediction under stated assumptions · <span className="text-amber-800">empirical</span> = uses your empirical parameters · <span className="text-rose-700">needs experiment</span> = cannot be predicted from the formulation. Unmarked values are arithmetic from the supplied recipe. A balanced recipe does not guarantee experimental success or safety.</p>
        </details>
      </section>
      {(res.reactions ?? []).some(ra => ra.gelCurve?.some(p => p.pc !== null)) && <ASection title="Gel conversion versus stoichiometry" note="Flory–Stockmayer ideal curve; the marker indicates the current recipe."><GelTab res={res}/></ASection>}
      {hasRx && (
        <ASection title="Functional-group ledger" note="Ideal line-resolved staged inventory at the stated or complete limiting conversion. Intact chemical groups are withheld when selectivity is unknown; generated-group reuse is not modeled.">
          <LedgerTab res={res} reg={reg} />
        </ASection>
      )}
      <ASection title="Composition and mass balance">
        {res.composition && res.composition.length > 0 && <ResultList sections={res.composition} sig={sig} />}
        <p className="mt-2 text-sm text-slate-600">
          Mass balance: Σ materials = {mb.sumLines.toFixed(6)} g; matrix + removed solvent + designated retained liquid = {mb.accountedMass.toFixed(6)} g ({mb.ok ? 'closed' : 'NOT closed'}).
        </p>
      </ASection>
      {hasRx && (
        <ASection title="Network and polymerization predictions" note="Ideal-model predictions: they assume equal reactivity, no side reactions and no intramolecular cyclization unless stated.">
          <div className="space-y-8">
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
            {isPredictive(m) && (!['step','self'].includes(m.mechanism) || m.byproduct) && (
              <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-slate-600">
                {!['step','self'].includes(m.mechanism) && <>
                <span>Evaluate at a stated conversion</span>
                <NumberField className="field w-24" value={r.conversion} onCommit={(v) => setR(r.id, { conversion: v })} placeholder="none" ariaLabel="Stated conversion" />
                <span className="text-xs text-slate-500">(0–1; without it, limits at complete conversion are shown)</span>
                </>}
                {m.byproduct && (
                  <>
                    <span>· extent for retained mass</span>
                    <NumberField className="field w-24" value={r.byproductExtent} onCommit={(v) => setR(r.id, { byproductExtent: v })} placeholder="none" ariaLabel="Byproduct extent" />
                  </>
                )}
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
          </div>
        </ASection>
      )}
      <ASection title="Model assumptions">
        {assum.length ? (
          <ul className="space-y-1.5 text-sm text-slate-700">
            {assum.map((a, i) => (
              <li key={i} className={`flex gap-2 ${a.warn ? 'text-amber-800' : ''}`}>
                {a.warn ? <AlertTriangle size={15} className="mt-0.5 shrink-0" /> : <Info size={15} className="mt-0.5 shrink-0 text-slate-400" />}
                <span>
                  {a.text}
                  {a.lineIds.map((id) => (
                    <button key={id} className="ml-1.5 rounded border border-slate-200 px-1.5 text-xs text-teal-800 hover:bg-slate-50" onClick={() => onEdit(id)}>
                      edit {lineName(f, id)}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No special assumptions beyond those stated with each result.</p>
        )}
      </ASection>
      <details className="border-t border-slate-200 pt-4">
        <summary className="cursor-pointer text-base font-semibold text-slate-900">Calculation traceability</summary>
        <p className="mb-3 mt-1 text-xs text-slate-500">Properties used, equations solved, solver diagnostics, models and references.</p>
        <Traceability f={f} res={res} />
      </details>
      <details className="border-t border-slate-200 pt-4">
        <summary className="cursor-pointer text-base font-semibold text-slate-900">Analysis settings</summary>
        <div className="mt-3">
          <FormulationSettings f={f} set={(p) => apply({ ...f, ...p })} />
        </div>
      </details>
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
            <h3 className="mb-1 font-semibold">Equations solved (one per entry or target)</h3>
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
            <h3 className="mb-1 font-semibold">Solver messages</h3>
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
              Mass balance: Σ lines = {res.evaluation.massBalance.sumLines.toFixed(9)} g; matrix + removed solvent + designated retained liquid = {res.evaluation.massBalance.accountedMass.toFixed(9)} g ({res.evaluation.massBalance.ok ? 'closed' : 'NOT closed'}).
            </p>
          )}
        </div>
      )}
    </div>
  );
}
