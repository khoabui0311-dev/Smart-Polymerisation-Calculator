import { Fragment, useMemo, useRef, useState } from 'react';
import { WHERE } from '../platform';
import {
  Archive,
  ArchiveRestore,
  Calculator,
  ChevronDown,
  ChevronRight,
  Copy,
  FolderInput,
  GitCompare,
  Layers,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStore } from '../store';
import { TEMPLATES } from '../../engine/templates';
import { newFormulation, calculate, C, getReactionModel, REACTION_MODELS, isPredictive, uid, nowIso } from '../../engine';
import type { Basis, Formulation } from '../../engine/types';
import { BATCH_BASES } from '../components/BatchTargets';
import { formulationFileSchema } from '../../storage/db';
import { checkedLineIds, inputChecks } from '../friendly';
import { MenuItem, Modal, NumberField, Popover } from '../components/ui';

/** `toCheck`: materials with values the calculation had to assume (see inputChecks). */
export function statusWord(f: Formulation): { text: string; cls: string; toCheck?: number } {
  const res = calculate(f);
  const s = res.solve.status;
  if (s === 'solved') return { text: 'Calculated', cls: 'text-emerald-700', toCheck: checkedLineIds(inputChecks(f, res)).length };
  if (s === 'underdetermined' || s === 'empty') return { text: 'Incomplete', cls: 'text-slate-500' };
  return { text: 'Needs attention', cls: 'text-amber-700' };
}

const SHORT_EXAMPLE: Record<string, string> = { epoxy_amine: 'Epoxy–amine', thiol_acrylate_inverse: 'Thiol–acrylate', vu_vitrimer: 'Vitrimer', rubber: 'Rubber (phr)', raft: 'RAFT', ipn: 'Two networks' };

export interface RecipeState { key: 'weighing' | 'ready' | 'open' | 'final'; text: string; sub?: string; tone: 'ok' | 'info' | 'warn' | 'none' }
/** Where a recipe is on its way from amounts to a finished record. */
export function recipeState(f: Formulation): RecipeState {
  const open = f.actuals.filter((a) => a.status !== 'final').at(-1);
  if (open) {
    const done = new Set(open.entries.filter((e) => e.mass !== undefined || e.volume !== undefined).map((e) => e.lineId));
    const lines = (open.recipe?.snapshot ?? f).lines;
    return { key: 'weighing', text: `Weighing, ${lines.filter((l) => done.has(l.id)).length} of ${lines.length}`, tone: 'info' };
  }
  if (f.actuals.length) return { key: 'final', text: 'Finalized', sub: f.actuals.length > 1 ? `${f.actuals.length} lab records` : undefined, tone: 'none' };
  const s = statusWord(f);
  if (s.text === 'Calculated') return { key: 'ready', text: 'Ready to weigh', sub: s.toCheck ? `${s.toCheck} material${s.toCheck > 1 ? 's' : ''} to check` : undefined, tone: 'ok' };
  return { key: 'open', text: s.text === 'Incomplete' ? 'Needs an amount' : 'Needs attention', tone: 'warn' };
}

export function reactionLabel(f: Formulation): string {
  const names = f.reactions.filter((r) => r.config.modelId !== 'none').map((r) => getReactionModel(r.config).name);
  return names.length ? names.join(' + ') : 'Mixture';
}

/** "Today 14:05", "3 Dec 14:05" this year, otherwise "3 Dec 2025". */
export function shortDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `Today ${time}`;
  if (d.getFullYear() === now.getFullYear()) return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${time}`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

const fmtValue = (v: number | undefined) => (v === undefined ? '' : String(+v.toPrecision(6)));

type Item = { kind: 'f'; f: Formulation } | { kind: 'series'; id: string; name: string; variable?: string; members: Formulation[] };
type Group = { key: string; label: string; items: Item[]; count: number };

/** Start page: entry points, recent work, and every formulation organised by project and series. */
export function HomePage() {
  const { db, navigate, createFormulation, duplicate, deleteFormulation, updateFormulation, importFormulation, setSettings } = useStore();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [scope, setScope] = useState<string>('all');
  const showArchived = scope === 'archived';
  const [status, setStatus] = useState<'any' | RecipeState['key']>('any');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [rename, setRename] = useState<Formulation | null>(null);
  const [move, setMove] = useState<string[] | null>(null);
  const [msg, setMsg] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const groupBy = db.settings.savedGroupBy === 'series' ? 'project' : (db.settings.savedGroupBy ?? 'project');
  const sort = db.settings.savedSort ?? 'updated';
  const projects = useMemo(() => [...new Set(db.formulations.map((f) => f.project?.trim()).filter(Boolean) as string[])].sort(), [db.formulations]);

  const open = (f: Formulation) => {
    createFormulation(f);
    navigate({ page: 'workspace', id: f.id });
  };
  const quick = () => open(newFormulation('Quick calculation', 'none'));
  const fromTemplate = (id: string) => open(TEMPLATES.find((x) => x.id === id)!.build(db.library));

  // Recent: formulations opened most recently (falls back to last changed).
  const recent = useMemo(() => {
    const byId = new Map(db.formulations.map((f) => [f.id, f]));
    const opened = (db.settings.recentIds ?? []).map((id) => byId.get(id)).filter((f): f is Formulation => !!f && !f.archived);
    const rest = [...db.formulations].filter((f) => !f.archived && !opened.includes(f)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return [...opened, ...rest].slice(0, 4);
  }, [db.formulations, db.settings.recentIds]);

  const states = useMemo(() => new Map(db.formulations.map((f) => [f.id, recipeState(f)])), [db.formulations]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const cmp = (a: Formulation, b: Formulation) =>
      sort === 'name' ? a.name.localeCompare(b.name) : sort === 'sample' ? (a.sampleId ?? '￿').localeCompare(b.sampleId ?? '￿') || a.name.localeCompare(b.name) : b.updatedAt.localeCompare(a.updatedAt);
    return db.formulations
      .filter((f) => (showArchived ? !!f.archived : !f.archived))
      .filter((f) => (scope === 'all' || scope === 'archived' ? true : scope === 'none' ? !f.project?.trim() : f.project?.trim() === scope.slice(2)))
      .filter((f) => !s || [f.name, f.sampleId, f.description, f.project, f.seriesName, f.seriesVariable, reactionLabel(f)].some((x) => x?.toLowerCase().includes(s)))
      .filter((f) => status === 'any' || states.get(f.id)?.key === status)
      .sort(cmp);
  }, [db.formulations, q, sort, showArchived, scope, status, states]);

  const groups: Group[] = useMemo(() => {
    const keyOf = (f: Formulation) => (groupBy === 'project' ? f.project?.trim() || '' : groupBy === 'reaction' ? reactionLabel(f) : '');
    const map = new Map<string, Group>();
    const seriesItem = new Map<string, Item & { kind: 'series' }>();
    for (const f of list) {
      const k = keyOf(f);
      if (!map.has(k)) map.set(k, { key: k, label: groupBy === 'project' ? k || 'No project' : groupBy === 'reaction' ? k : 'All recipes', items: [], count: 0 });
      const g = map.get(k)!;
      g.count++;
      if (f.seriesId) {
        const sk = `${k}|${f.seriesId}`;
        let it = seriesItem.get(sk);
        if (!it) {
          it = { kind: 'series', id: f.seriesId, name: f.seriesName ?? 'Series', variable: f.seriesVariable, members: [] };
          seriesItem.set(sk, it);
          g.items.push(it);
        }
        it.members.push(f);
      } else g.items.push({ kind: 'f', f });
    }
    for (const it of seriesItem.values()) it.members.sort((a, b) => (a.seriesIndex ?? 0) - (b.seriesIndex ?? 0) || (a.seriesValue ?? 0) - (b.seriesValue ?? 0));
    // named projects first (alphabetical), then "No project"
    return [...map.values()].sort((a, b) => (a.key === '' ? 1 : b.key === '' ? -1 : a.label.localeCompare(b.label)));
  }, [list, groupBy]);

  const toggleSel = (ids: string[], on: boolean) => setSel((s) => (on ? [...new Set([...s, ...ids])] : s.filter((x) => !ids.includes(x))));
  const selected = db.formulations.filter((f) => sel.includes(f.id));

  const importFile = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      const parsed = formulationFileSchema.safeParse(data);
      if (!parsed.success) throw new Error('Not a KPA formulation file (expected kind "polylab-formulation").');
      const f = parsed.data.formulation as unknown as Formulation;
      const exists = db.formulations.some((x) => x.id === f.id);
      const g: Formulation = exists ? { ...f, id: uid('f'), name: `${f.name} (imported)`, updatedAt: nowIso() } : f;
      importFormulation(g);
      setMsg(`Imported “${g.name}”.`);
    } catch (e) {
      setMsg(`Import failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const setArchived = (ids: string[], archived: boolean) => {
    for (const f of db.formulations.filter((x) => ids.includes(x.id))) updateFormulation({ ...f, archived: archived || undefined });
    setMsg(`${ids.length} recipe${ids.length === 1 ? '' : 's'} ${archived ? 'archived (hidden; choose Archived under projects to see them)' : 'restored'}.`);
    setSel([]);
  };
  const remove = (ids: string[]) => {
    const names = db.formulations.filter((f) => ids.includes(f.id)).map((f) => f.name);
    if (!confirm(`Delete ${ids.length === 1 ? `“${names[0]}”` : `${ids.length} recipes`} with their versions and lab records? This cannot be undone.\n\nTip: Archive hides recipes without deleting them.`)) return;
    ids.forEach(deleteFormulation);
    setSel([]);
    setMsg(`Deleted ${ids.length} recipe${ids.length === 1 ? '' : 's'}.`);
  };

  const rowMenu = (f: Formulation) => (
    <Popover button={<MoreHorizontal size={16} />} label={`Actions for ${f.name}`} className="icon-btn" align="right" panelClass="w-52">
      {(close) => (
        <>
          <MenuItem onClick={() => (close(), navigate({ page: 'workspace', id: f.id }))}>Open</MenuItem>
          <MenuItem
            onClick={() => {
              close();
              const id = duplicate(f.id);
              if (id) navigate({ page: 'workspace', id });
            }}
          >
            <Copy size={14} /> Duplicate
          </MenuItem>
          <MenuItem onClick={() => (close(), setRename(f))}>
            <Pencil size={14} /> Rename…
          </MenuItem>
          <MenuItem onClick={() => (close(), setMove([f.id]))}>
            <FolderInput size={14} /> Move to project…
          </MenuItem>
          <MenuItem onClick={() => (close(), setArchived([f.id], !f.archived))}>
            {f.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />} {f.archived ? 'Restore from archive' : 'Archive'}
          </MenuItem>
          <MenuItem danger onClick={() => (close(), remove([f.id]))}>
            <Trash2 size={14} /> Delete…
          </MenuItem>
        </>
      )}
    </Popover>
  );

  const row = (f: Formulation, inSeries: boolean) => {
    const st = states.get(f.id) ?? recipeState(f);
    return (
    <tr key={f.id} className={f.archived ? 'text-slate-600' : ''}>
      <td className="w-8">
        <input type="checkbox" checked={sel.includes(f.id)} onChange={(e) => toggleSel([f.id], e.target.checked)} aria-label={`Select ${f.name}`} />
      </td>
      <th scope="row" className={inSeries ? '!pl-9' : ''}>
        <button className="text-left font-semibold text-slate-900 hover:text-teal-800 hover:underline" onClick={() => navigate({ page: 'workspace', id: f.id })}>
          {f.name}
        </button>
        <div className="text-[13px] text-slate-600">{[inSeries && f.seriesValue !== undefined ? `Series value ${fmtValue(f.seriesValue)}` : '', f.sampleId ? `Sample ${f.sampleId}` : '', groupBy !== 'project' ? f.project : '', f.archived ? 'Archived' : ''].filter(Boolean).join(', ')}</div>
      </th>
      <td>{reactionLabel(f)}</td>
      <td className="whitespace-nowrap"><span className={'tag tag-' + st.tone}>{st.text}</span>{st.sub && <div className="mt-0.5 text-[13px] text-slate-600">{st.sub}</div>}</td>
      <td className="whitespace-nowrap text-slate-600" title={new Date(f.updatedAt).toLocaleString()}>
        {shortDate(f.updatedAt)}
      </td>
      <td className="w-10 text-right">{rowMenu(f)}</td>
    </tr>
    );
  };

  const hasData = db.formulations.length > 0;
  const active = db.formulations.filter((f) => !f.archived);
  const archivedCount = db.formulations.length - active.length;
  const countIn = (p: string) => active.filter((f) => f.project?.trim() === p).length;
  const noProject = active.filter((f) => !f.project?.trim()).length;
  const name = db.settings.displayName?.trim();
  const hour = new Date().getHours();
  const greeting = `${hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}${name ? `, ${name}` : ''}.`;

  const latest = recent[0];
  const latestState = latest && (states.get(latest.id) ?? recipeState(latest));
  const shown = groups.reduce((n, g) => n + g.count, 0);
  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-16 pt-6 sm:px-7">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="mr-auto">
          {name && <p className="text-sm text-slate-600" data-greeting>{greeting}</p>}
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-slate-900">Recipes</h1>
        </div>
        <button className="btn" onClick={() => fileRef.current?.click()} title="Open a recipe that was exported as a file">
          <Upload size={15} /> Open a file
        </button>
        <button className="btn" onClick={quick} title="Materials and amounts only — no reaction needed (mixtures, dilutions)">
          <Calculator size={15} /> Quick calculation
        </button>
        <NewMenu onCreate={open} onTemplate={fromTemplate} />
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-label="Recipe file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) importFile(file);
            e.target.value = '';
          }}
        />
      </div>
      {msg && (
        <div className="msg msg-info mt-3" role="status">
          {msg}
        </div>
      )}

      {!hasData ? (
        <><GettingStarted onQuick={quick} onTemplate={fromTemplate} onCreate={open} /><div className="surface mt-4 flex flex-wrap items-center justify-between gap-2 p-4"><div><h2 className="font-semibold">Do you already have saved data?</h2><p className="text-sm text-slate-600">Bring back your recipes and materials from a backup file.</p></div><button className="btn" onClick={()=>navigate({page:'settings'})}>Restore a backup…</button></div></>
      ) : (
        <>
          {latest && latestState && (
            <section className="surface mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4" aria-labelledby="recent-h">
              <div className="min-w-0 flex-[1_1_320px]">
                <h2 id="recent-h" className="text-sm font-normal text-slate-600">Continue</h2>
                <div className="break-words text-[19px] font-semibold text-slate-900">{latest.name}</div>
                <div className="text-sm text-slate-600">{[latestState.text, latestState.sub, reactionLabel(latest), latest.project].filter(Boolean).join(', ')}</div>
              </div>
              <button className="btn-primary" title={latest.name} onClick={() => navigate({ page: 'workspace', id: latest.id, ...(latestState.key === 'weighing' ? { tab: 'weigh' as const } : {}) })}>
                {latestState.key === 'weighing' ? 'Continue weighing' : 'Open recipe'}
              </button>
            </section>
          )}

          <section className="mt-5" aria-labelledby="all-h">
            <h2 id="all-h" className="sr-only">All recipes</h2>
            <div className="mb-3 flex flex-wrap items-center gap-2.5">
              <label className="relative min-w-0 flex-[1_1_280px]">
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input className="field pl-9" placeholder="Name, sample ID, project or reaction" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search recipes" />
              </label>
              <select className="field w-auto max-w-[240px]" value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Project">
                <option value="all">All projects ({active.length})</option>
                {projects.map((p) => <option key={p} value={`p:${p}`}>{p} ({countIn(p)})</option>)}
                <option value="none">No project ({noProject})</option>
                {(archivedCount > 0 || scope === 'archived') && <option value="archived">Archived ({archivedCount})</option>}
              </select>
              <select className="field w-auto" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Status">
                <option value="any">Any status</option>
                <option value="weighing">Weighing</option>
                <option value="ready">Ready to weigh</option>
                <option value="open">Not complete</option>
                <option value="final">Finalized</option>
              </select>
              <Popover button={<>Order <ChevronDown size={14} /></>} className="btn" align="right" panelClass="w-60 p-3" panelRole="dialog" label="Order and groups">
                {() => <div className="grid gap-3">
                  <label className="block"><span className="label">Group by</span>
                    <select className="field" value={groupBy} onChange={(e) => setSettings({ savedGroupBy: e.target.value as typeof groupBy })}>
                      <option value="project">Project</option>
                      <option value="reaction">Reaction system</option>
                      <option value="none">Nothing</option>
                    </select>
                  </label>
                  <label className="block"><span className="label">Sort</span>
                    <select className="field" value={sort} onChange={(e) => setSettings({ savedSort: e.target.value as typeof sort })}>
                      <option value="updated">Last changed</option>
                      <option value="name">Name</option>
                      <option value="sample">Sample ID</option>
                    </select>
                  </label>
                </div>}
              </Popover>
            </div>
            {sel.length > 0 && (
              <div className="sticky top-14 z-20 mb-2 flex flex-wrap items-center gap-2 rounded-md border border-teal-700/30 bg-teal-50 px-3 py-1.5 text-sm" role="region" aria-label="Selection actions">
                <span className="mr-2 font-medium text-teal-900">{sel.length} selected</span>
                <button className="btn-primary !py-1" disabled={sel.length < 2} onClick={() => navigate({ page: 'compare', ids: sel })} title="Compare the selected recipes side by side">
                  <GitCompare size={14} /> Compare
                </button>
                <button className="btn !py-1" onClick={() => setMove(sel)}>
                  <FolderInput size={14} /> Move to project…
                </button>
                {selected.every((f) => f.archived) ? (
                  <button className="btn !py-1" onClick={() => setArchived(sel, false)}>
                    <ArchiveRestore size={14} /> Restore
                  </button>
                ) : (
                  <button className="btn !py-1" onClick={() => setArchived(sel, true)}>
                    <Archive size={14} /> Archive
                  </button>
                )}
                <button className="btn-danger !py-1" onClick={() => remove(sel)}>
                  <Trash2 size={14} /> Delete…
                </button>
                <button className="btn-ghost ml-auto" onClick={() => setSel([])}>
                  Clear selection
                </button>
              </div>
            )}

            {shown === 0 ? (
              <p className="msg msg-info">{q ? `No recipe matches “${q}”.` : scope === 'archived' ? 'Nothing is archived.' : 'No recipe here. Change the filters above.'}</p>
            ) : (
              <div className="surface relative overflow-x-auto">
                <table className="list-table w-full min-w-[680px]" data-recipe-list>
                  <thead>
                    <tr>
                      <th scope="col" className="w-8"><span className="sr-only">Select</span></th>
                      <th scope="col">Recipe</th>
                      <th scope="col">Reaction</th>
                      <th scope="col">Status</th>
                      <th scope="col">Changed</th>
                      <th scope="col" className="w-10"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((g) => {
                      const ck = `g:${g.key}`;
                      const isOpen = !collapsed[ck];
                      const ids = g.items.flatMap((it) => (it.kind === 'f' ? [it.f.id] : it.members.map((m) => m.id)));
                      return (
                        <Fragment key={ck}>
                          {groupBy !== 'none' && !(groupBy === 'project' && (scope !== 'all' || projects.length === 0)) && (
                            <tr className="bg-white">
                              <td>
                                <input type="checkbox" checked={ids.every((id) => sel.includes(id))} onChange={(e) => toggleSel(ids, e.target.checked)} aria-label={`Select all in ${g.label}`} />
                              </td>
                              <td colSpan={5}>
                                <button className="flex items-center gap-1 font-semibold text-slate-900" onClick={() => setCollapsed((c) => ({ ...c, [ck]: isOpen }))} aria-expanded={isOpen}>
                                  {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                                  {g.label} <span className="font-normal text-slate-600">({g.count})</span>
                                </button>
                              </td>
                            </tr>
                          )}
                          {isOpen &&
                            g.items.map((it) => {
                              if (it.kind === 'f') return row(it.f, false);
                              const sk = `s:${g.key}:${it.id}`;
                              const sOpen = !collapsed[sk];
                              const vals = it.members.map((m) => m.seriesValue).filter((v): v is number => v !== undefined);
                              const mids = it.members.map((m) => m.id);
                              return (
                                <Fragment key={sk}>
                                  <tr className="bg-slate-50/60" data-series={it.id}>
                                    <td>
                                      <input type="checkbox" checked={mids.every((id) => sel.includes(id))} onChange={(e) => toggleSel(mids, e.target.checked)} aria-label={`Select series ${it.name}`} />
                                    </td>
                                    <td colSpan={5}>
                                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                        <button className="flex items-center gap-1 text-left font-medium text-slate-800" onClick={() => setCollapsed((c) => ({ ...c, [sk]: sOpen }))} aria-expanded={sOpen}>
                                          {sOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                                          <Layers size={14} className="text-teal-700" /> {it.name}
                                        </button>
                                        <span className="text-xs text-slate-500">
                                          Series · {it.members.length} samples{it.variable ? ` · ${it.variable}` : ''}
                                          {vals.length ? ` ${fmtValue(Math.min(...vals))}–${fmtValue(Math.max(...vals))}` : ''}
                                        </span>
                                        <button className="btn-ghost text-xs text-teal-800" onClick={() => navigate({ page: 'compare', ids: mids })}>
                                          <GitCompare size={13} /> Compare all
                                        </button>
                                        <button className="btn-ghost text-xs text-teal-800" onClick={() => navigate({ page: 'workspace', id: it.members[0].id, tab: 'series' })}>
                                          Open series
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                  {sOpen && it.members.map((m) => row(m, true))}
                                </Fragment>
                              );
                            })}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-2" data-examples>
              <span className="mr-1 text-sm text-slate-600">Start from an example:</span>
              {TEMPLATES.map((t) => <button key={t.id} className="btn" onClick={() => fromTemplate(t.id)} title={t.description}>{SHORT_EXAMPLE[t.id] ?? t.title}</button>)}
            </div>
            <p className="mt-4 text-[13px] text-slate-600">Saved automatically {WHERE}. Select recipes to compare them, archive them or put them in a project.</p>
          </section>
        </>
      )}

      {rename && (
        <RenameDialog
          f={rename}
          onClose={() => setRename(null)}
          onSave={(name) => {
            updateFormulation({ ...rename, name });
            setRename(null);
          }}
        />
      )}
      {move && (
        <MoveDialog
          count={move.length}
          projects={projects}
          initial={move.length === 1 ? (db.formulations.find((f) => f.id === move[0])?.project ?? '') : ''}
          onClose={() => setMove(null)}
          onSave={(p) => {
            for (const f of db.formulations.filter((x) => move.includes(x.id))) updateFormulation({ ...f, project: p || undefined });
            setMsg(`${move.length} recipe${move.length === 1 ? '' : 's'} moved to ${p ? `“${p}”` : 'No project'}.`);
            setMove(null);
            setSel([]);
          }}
        />
      )}
    </div>
  );
}

/** "New recipe" menu: blank formulation with name / reaction / batch size, or an example. */
function NewMenu({ onCreate, onTemplate }: { onCreate: (f: Formulation) => void; onTemplate: (id: string) => void }) {
  return (
    <Popover
      button={
        <>
          <Plus size={15} /> New recipe
        </>
      }
      className="btn-primary"
      align="right"
      panelClass="w-[min(22rem,calc(100vw-2rem))] p-3"
      label="New recipe"
      panelRole="dialog"
    >
      {() => (
        <>
          <NewForm onCreate={onCreate} />
          <div className="eyebrow mb-1 mt-3 border-t border-slate-200 pt-2">From an example</div>
          {TEMPLATES.map((t) => (
            <MenuItem key={t.id} onClick={() => onTemplate(t.id)}>
              {t.title}
            </MenuItem>
          ))}
        </>
      )}
    </Popover>
  );
}

function NewForm({ onCreate }: { onCreate: (f: Formulation) => void }) {
  const [name, setName] = useState('');
  const [model, setModel] = useState('');
  const [batch, setBatch] = useState<number | undefined>(5);
  const [chosen, setBasis] = useState<Basis>();
  const basis = chosen ?? (model && model !== 'none' ? 'reactive' : 'total');
  const families = [...new Set(REACTION_MODELS.filter((m) => m.id !== 'none').map((m) => m.family))];
  const create = () => {
    const f = newFormulation(name.trim() || 'New recipe', model || 'none');
    if (batch && batch > 0) f.constraints.push(C.batch(basis, batch));
    const m = getReactionModel(f.reactions[0].config);
    if (m.mechanism === 'step') f.constraints.push(C.stoich(f.reactions[0].id, m.ratioNumerator ?? 'B', 1));
    onCreate(f);
  };
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
    >
      <input className="field" placeholder="Name (optional)" aria-label="Recipe name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <select className="field" aria-label="Reaction" value={model} onChange={(e) => setModel(e.target.value)}>
        <option value="">Reaction (optional)…</option>
        <option value="none">No reaction (mixture)</option>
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
      <div className="flex items-center gap-1.5 text-sm text-slate-600">
        <label className="flex items-center gap-1.5">
          Prepare
          <NumberField className="field w-16" value={batch} onCommit={setBatch} ariaLabel="Batch size (g)" />g
        </label>
        <select className="field min-w-0 flex-1" aria-label="What the batch size refers to" value={basis} onChange={(e) => setBasis(e.target.value as Basis)} title={BATCH_BASES.find((b) => b.id === basis)!.title}>
          {BATCH_BASES.filter((b) => b.id === 'total' || b.id === 'reactive').map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
        </select>
      </div>
      <div className="flex justify-end">
        <button type="submit" className="btn-primary">
          Create
        </button>
      </div>
    </form>
  );
}

function ExampleList({ onTemplate }: { onTemplate: (id: string) => void }) {
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {TEMPLATES.map((t) => (
        <button key={t.id} className="rounded-md border border-slate-200 px-3 py-2 text-left hover:border-teal-700 hover:bg-slate-50" onClick={() => onTemplate(t.id)}>
          <div className="text-sm font-medium text-slate-900">{t.title}</div>
          <div className="mt-0.5 line-clamp-2 text-xs text-slate-500">{t.description}</div>
        </button>
      ))}
    </div>
  );
}

/** First start: the two entry points and the examples, briefly explained. */
function GettingStarted({ onQuick, onTemplate, onCreate }: { onQuick: () => void; onTemplate: (id: string) => void; onCreate: (f: Formulation) => void }) {
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <section className="card p-4">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <Calculator size={17} className="text-teal-700" /> Quick calculation
        </div>
        <p className="mt-1 text-sm text-slate-600">Enter materials and the amounts you know: mass fractions, moles and ratios are calculated as you type. No reaction needed for mixtures and dilutions.</p>
        <button className="btn-primary mt-3" onClick={onQuick}>
          Start quick calculation
        </button>
      </section>
      <section className="card p-4">
        <div className="font-semibold text-slate-900">New recipe</div>
        <p className="mb-2 mt-1 text-sm text-slate-600">Set the batch size, the ratio of groups or a share, and the amounts to weigh are calculated.</p>
        <NewForm onCreate={onCreate} />
      </section>
      <section className="lg:col-span-2">
        <h2 className="eyebrow">Examples, complete recipes to try and change</h2>
        <ExampleList onTemplate={onTemplate} />
      </section>
    </div>
  );
}

function RenameDialog({ f, onClose, onSave }: { f: Formulation; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(f.name);
  return (
    <Modal
      title="Rename recipe"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={!name.trim()} onClick={() => onSave(name.trim())}>
            Rename
          </button>
        </>
      }
    >
      <label className="label" htmlFor="rename-input">
        Name
      </label>
      <input id="rename-input" className="field" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && onSave(name.trim())} autoFocus />
    </Modal>
  );
}

function MoveDialog({ count, projects, initial, onClose, onSave }: { count: number; projects: string[]; initial: string; onClose: () => void; onSave: (p: string) => void }) {
  const [p, setP] = useState(initial);
  return (
    <Modal
      title={`Move ${count} recipe${count === 1 ? '' : 's'} to a project`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={() => onSave(p.trim())}>
            Move
          </button>
        </>
      }
    >
      <label className="label" htmlFor="move-input">
        Project (type a new name, choose one, or leave empty for “No project”)
      </label>
      <input id="move-input" className="field" list="move-projects" value={p} onChange={(e) => setP(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onSave(p.trim())} autoFocus />
      <datalist id="move-projects">
        {projects.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
      {projects.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {projects.map((x) => (
            <button key={x} className="chip" aria-pressed={p === x} onClick={() => setP(x)}>
              {x}
            </button>
          ))}
          <button className="chip" aria-pressed={p === ''} onClick={() => setP('')}>
            No project
          </button>
        </div>
      )}
    </Modal>
  );
}
