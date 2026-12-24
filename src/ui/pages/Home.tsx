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
  Folder,
  FlaskConical,
  ArrowUpRight,
  Home,
  PanelLeftClose,
  PanelLeftOpen,
  Star,
} from 'lucide-react';
import { useStore } from '../store';
import { TEMPLATES } from '../../engine/templates';
import { newFormulation, newLine, calculate, C, getReactionModel, REACTION_MODELS, isPredictive, uid, nowIso } from '../../engine';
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

/** Workspace landing page: entry points, recent work, and every formulation organised by project and series. */
export function HomePage() {
  const { db, navigate, createFormulation, duplicate, deleteFormulation, updateFormulation, importFormulation, setSettings } = useStore();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [scope, setScope] = useState<string>('all');
  const showArchived = scope === 'archived';
  const sidebarCollapsed = !!db.settings.sidebarCollapsed;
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

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const cmp = (a: Formulation, b: Formulation) =>
      sort === 'name' ? a.name.localeCompare(b.name) : sort === 'sample' ? (a.sampleId ?? '￿').localeCompare(b.sampleId ?? '￿') || a.name.localeCompare(b.name) : b.updatedAt.localeCompare(a.updatedAt);
    return db.formulations
      .filter((f) => (showArchived ? !!f.archived : !f.archived))
      .filter((f) => (scope === 'all' || scope === 'archived' ? true : scope === 'none' ? !f.project?.trim() : f.project?.trim() === scope.slice(2)))
      .filter((f) => !s || [f.name, f.sampleId, f.description, f.project, f.seriesName, f.seriesVariable, reactionLabel(f)].some((x) => x?.toLowerCase().includes(s)))
      .sort(cmp);
  }, [db.formulations, q, sort, showArchived, scope]);

  const groups: Group[] = useMemo(() => {
    const keyOf = (f: Formulation) => (groupBy === 'project' ? f.project?.trim() || '' : groupBy === 'reaction' ? reactionLabel(f) : '');
    const map = new Map<string, Group>();
    const seriesItem = new Map<string, Item & { kind: 'series' }>();
    for (const f of list) {
      const k = keyOf(f);
      if (!map.has(k)) map.set(k, { key: k, label: groupBy === 'project' ? k || 'No project' : groupBy === 'reaction' ? k : 'All formulations', items: [], count: 0 });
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

  const statuses = useMemo(() => new Map(list.map((f) => [f.id, statusWord(f)])), [list]);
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
    setMsg(`${ids.length} formulation${ids.length === 1 ? '' : 's'} ${archived ? 'archived (hidden; “Show archived” lists them)' : 'restored'}.`);
    setSel([]);
  };
  const remove = (ids: string[]) => {
    const names = db.formulations.filter((f) => ids.includes(f.id)).map((f) => f.name);
    if (!confirm(`Delete ${ids.length === 1 ? `“${names[0]}”` : `${ids.length} formulations`} with their versions and lab records? This cannot be undone.\n\nTip: Archive hides formulations without deleting them.`)) return;
    ids.forEach(deleteFormulation);
    setSel([]);
    setMsg(`Deleted ${ids.length} formulation${ids.length === 1 ? '' : 's'}.`);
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

  const row = (f: Formulation, inSeries: boolean) => (
    <tr key={f.id} className={`group hover:bg-slate-50 ${f.archived ? 'text-slate-400' : ''}`}>
      <td className="td w-8">
        <input type="checkbox" checked={sel.includes(f.id)} onChange={(e) => toggleSel([f.id], e.target.checked)} aria-label={`Select ${f.name}`} />
      </td>
      <td className={`td ${inSeries ? 'pl-8' : ''}`}>
        <button className="text-left font-medium text-slate-900 hover:text-teal-800 hover:underline" onClick={() => navigate({ page: 'workspace', id: f.id })}>
          {f.name}
        </button>
        {f.archived && <span className="ml-2 rounded bg-slate-100 px-1 text-[11px] text-slate-500">archived</span>}
      </td>
      <td className="td num whitespace-nowrap text-slate-600">{inSeries ? fmtValue(f.seriesValue) : ''}</td>
      <td className="td whitespace-nowrap text-slate-600">{f.sampleId ?? ''}</td>
      {groupBy !== 'reaction' && <td className="td text-slate-600">{reactionLabel(f)}</td>}
      {groupBy !== 'project' && <td className="td text-slate-600">{f.project ?? ''}</td>}
      <td className={`td whitespace-nowrap ${statuses.get(f.id)?.cls}`}>{statuses.get(f.id)?.text}</td>
      <td className="td num text-center text-slate-600">{f.actuals.length || ''}</td>
      <td className="td whitespace-nowrap text-xs text-slate-500" title={new Date(f.updatedAt).toLocaleString()}>
        {shortDate(f.updatedAt)}
      </td>
      <td className="td w-10 text-right">{rowMenu(f)}</td>
    </tr>
  );

  const hasData = db.formulations.length > 0;
  const active = db.formulations.filter((f) => !f.archived);
  const archivedCount = db.formulations.length - active.length;
  const countIn = (p: string) => active.filter((f) => f.project?.trim() === p).length;
  const noProject = active.filter((f) => !f.project?.trim()).length;
  const scopeLabel = scope === 'all' ? 'All formulations' : scope === 'none' ? 'No project' : scope === 'archived' ? 'Archived' : scope.slice(2);
  const name = db.settings.displayName?.trim();
  const hour = new Date().getHours();
  const greeting = `${hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}${name ? `, ${name}` : ''}.`;

  // Materials the user works with: favourites first, then the most frequently used in formulations.
  const myMaterials = useMemo(() => {
    const freq = new Map<string, number>();
    for (const f of db.formulations) for (const l of f.lines) if (l.libraryId) freq.set(l.libraryId, (freq.get(l.libraryId) ?? 0) + 1);
    const favs = (db.settings.favorites ?? []).filter((id) => db.library.some((c) => c.id === id));
    const used = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id).filter((id) => !favs.includes(id));
    return [...favs.map((id) => ({ id, fav: true })), ...used.map((id) => ({ id, fav: false }))]
      .map((x) => ({ ...x, chem: db.library.find((c) => c.id === x.id) }))
      .filter((x): x is { id: string; fav: boolean; chem: NonNullable<typeof x.chem> } => !!x.chem)
      .slice(0, 8);
  }, [db.formulations, db.library, db.settings.favorites]);
  const quickWith = (id: string) => {
    const chem = db.library.find((c) => c.id === id);
    if (!chem) return;
    const f = newFormulation(`Quick calculation — ${chem.abbreviation || chem.name}`, 'none');
    f.lines.push({ ...newLine(structuredClone(chem)), libraryId: chem.id });
    open(f);
  };

  const next = (f: Formulation): string => {
    const s = statuses.get(f.id) ?? statusWord(f);
    const open = f.actuals.filter((a) => a.status !== 'final').length;
    if (open) return 'Weighing in progress';
    if (s.text === 'Calculated') return f.actuals.length ? `${f.actuals.length} lab record${f.actuals.length === 1 ? '' : 's'}` : s.toCheck ? `Check ${s.toCheck} material${s.toCheck > 1 ? 's' : ''}, then weigh` : 'Ready to weigh';
    return s.text === 'Incomplete' ? 'Needs more amounts or targets' : 'Needs attention';
  };

  return (
    <div className="mx-auto flex max-w-[1440px] gap-6 px-4 pb-16 pt-5 sm:px-6">
      {hasData && (
        <aside className={`no-print hidden shrink-0 lg:block ${sidebarCollapsed ? 'w-9' : 'w-56'}`} aria-label="Projects">
          <div className="sticky top-16 rounded-xl border border-slate-200 bg-white p-2">
            <button
              className="icon-btn mb-1"
              onClick={() => setSettings({ sidebarCollapsed: !sidebarCollapsed })}
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Show projects' : 'Hide projects'}
              title={sidebarCollapsed ? 'Show projects' : 'Hide projects'}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
            {!sidebarCollapsed && (
              <nav className="space-y-0.5" aria-label="Filter by project" data-project-sidebar>
                <button className="sidebar-item" aria-current={scope === 'all'} onClick={() => setScope('all')}>
                  <Home size={15} className="text-slate-500" /> <span className="flex-1 truncate">All formulations</span> <span className="num text-xs text-slate-500">{active.length}</span>
                </button>
                <div className="eyebrow px-2.5 pb-1 pt-3">Projects</div>
                {projects.map((p) => (
                  <button key={p} className="sidebar-item" aria-current={scope === `p:${p}`} onClick={() => setScope(`p:${p}`)}>
                    <Folder size={15} className="text-teal-600" /> <span className="flex-1 truncate">{p}</span> <span className="num text-xs text-slate-500">{countIn(p)}</span>
                  </button>
                ))}
                <button className="sidebar-item" aria-current={scope === 'none'} onClick={() => setScope('none')}>
                  <Folder size={15} className="text-slate-400" /> <span className="flex-1 truncate">No project</span> <span className="num text-xs text-slate-500">{noProject}</span>
                </button>
                {projects.length === 0 && <p className="px-2.5 pt-1 text-xs text-slate-500">Projects appear here when you set one in a formulation or use “Move to project…”.</p>}
                {archivedCount > 0 && (
                  <button className="sidebar-item mt-3" aria-current={scope === 'archived'} onClick={() => setScope('archived')}>
                    <Archive size={15} className="text-slate-500" /> <span className="flex-1">Archived</span> <span className="num text-xs text-slate-500">{archivedCount}</span>
                  </button>
                )}
              </nav>
            )}
          </div>
        </aside>
      )}
      <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <p className="text-sm font-medium text-teal-700" data-greeting>
            {greeting}
          </p>
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-slate-900">Workspace</h1>
          <p className="mt-1 text-sm text-slate-600">Pick up your research or design something new.</p>
        </div>
        <label className="relative min-w-0 basis-full sm:order-none sm:basis-auto sm:flex-1 sm:max-w-xs">
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="field pl-8" placeholder="Search name, sample ID, project, series…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search formulations" />
        </label>
        <button className="btn" onClick={quick} title="Materials and amounts only — no reaction needed (mixtures, dilutions)">
          <Calculator size={15} /> Quick calculation
        </button>
        <NewMenu onCreate={open} onTemplate={fromTemplate} />
        <button className="btn-ghost" onClick={() => fileRef.current?.click()} title="Import a formulation exported as JSON">
          <Upload size={15} /> Import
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
      </div>
      {msg && (
        <div className="msg msg-info mt-3" role="status">
          {msg}
        </div>
      )}

      {!hasData ? (
        <><GettingStarted onQuick={quick} onTemplate={fromTemplate} onCreate={open} /><div className="mt-4 rounded-lg border border-slate-200 bg-white p-3 flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-semibold">Already have saved formulation data?</h2><p className="text-xs text-slate-600">Restore your saved material library and research projects from a backup.</p></div><button className="btn" onClick={()=>navigate({page:'settings'})}>Restore research data…</button></div></>
      ) : (
        <>
          {!q && scope === 'all' && recent.length > 0 && (
            <section className="mt-5" aria-labelledby="recent-h">
              <h2 id="recent-h" className="eyebrow mb-2">
                Continue where you left off
              </h2>
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
                {recent.map((f, index) => {
                  const st = statuses.get(f.id) ?? statusWord(f);
                  const primary = index === 0;
                  const weighing = f.actuals.some((a) => a.status !== 'final');
                  return (
                    <button
                      key={f.id}
                      className={primary ? 'workspace-resume workspace-resume-primary lg:row-span-3' : 'workspace-resume workspace-resume-secondary'}
                      onClick={() => navigate({ page: 'workspace', id: f.id, ...(weighing ? { tab: 'weigh' as const } : {}) })}
                      title={f.name}
                    >
                      {primary && <span className="workspace-resume-kicker"><FlaskConical size={18} /> Most recent</span>}
                      <span className="flex w-full items-start gap-3">
                        <span className="min-w-0 flex-1 whitespace-normal break-words font-semibold leading-snug">{f.name}</span>
                        <ArrowUpRight size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                      </span>
                      <span className="w-full break-words text-xs opacity-85">{[f.project, reactionLabel(f), f.sampleId].filter(Boolean).join(' · ')}</span>
                      <span className="mt-auto flex w-full flex-wrap items-center gap-x-3 gap-y-1 pt-2 text-xs">
                        <span className="flex items-center gap-1.5">
                          <span className={`inline-block h-1.5 w-1.5 rounded-full ${primary ? 'bg-current' : st.text === 'Calculated' ? (st.toCheck ? 'bg-amber-500' : 'bg-emerald-600') : st.text === 'Incomplete' ? 'bg-slate-400' : 'bg-amber-500'}`} />
                          {next(f)}
                        </span>
                        <span className="opacity-80">{shortDate(f.updatedAt)}</span>
                      </span>
                      {primary && <span className="workspace-resume-action">{weighing ? 'Continue weighing' : 'Open formulation'} <ChevronRight size={16} aria-hidden="true" /></span>}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {!q && scope === 'all' && (
            <div className="mt-6 grid gap-4 rounded-xl border border-slate-200 bg-white p-4 lg:grid-cols-2">
              <section aria-labelledby="mat-h" data-my-materials>
                <h2 id="mat-h" className="eyebrow mb-2">
                  Your materials
                </h2>
                {myMaterials.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {myMaterials.map((m) => (
                      <button key={m.id} className="chip bg-white" onClick={() => quickWith(m.id)} title={`Start a quick calculation with ${m.chem.name}`}>
                        {m.fav && <Star size={12} className="fill-[var(--color-warm)] text-[var(--color-warm)]" />}
                        {m.chem.abbreviation || m.chem.name}
                      </button>
                    ))}
                    <button className="btn-ghost text-xs text-teal-800" onClick={() => navigate({ page: 'library' })}>
                      All materials
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">Materials you use or star in Materials appear here, one click from a quick calculation.</p>
                )}
              </section>
              <section aria-labelledby="tpl-h">
                <h2 id="tpl-h" className="eyebrow mb-2">
                  Start from a template
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {TEMPLATES.slice(0, 4).map((t) => (
                    <button key={t.id} className="chip bg-white" onClick={() => fromTemplate(t.id)} title={t.description}>
                      {t.title}
                    </button>
                  ))}
                  {TEMPLATES.length > 4 && <span className="self-center text-xs text-slate-500">more under New formulation</span>}
                </div>
              </section>
            </div>
          )}

          <section className="mt-7" aria-labelledby="all-h">
            <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
              <h2 id="all-h" className="section-title mr-auto">
                {scopeLabel} <span className="text-sm font-normal text-slate-500">({list.length})</span>
              </h2>
              <label className="flex items-center gap-1.5 text-sm text-slate-600 lg:hidden">
                Project
                <select className="field-sm" value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Show project">
                  <option value="all">All</option>
                  {projects.map((p) => (
                    <option key={p} value={`p:${p}`}>
                      {p}
                    </option>
                  ))}
                  <option value="none">No project</option>
                  <option value="archived">Archived</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-sm text-slate-600">
                Group by
                <select className="field-sm" value={groupBy} onChange={(e) => setSettings({ savedGroupBy: e.target.value as typeof groupBy })}>
                  <option value="project">Project</option>
                  <option value="reaction">Reaction system</option>
                  <option value="none">Nothing</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-sm text-slate-600">
                Sort
                <select className="field-sm" value={sort} onChange={(e) => setSettings({ savedSort: e.target.value as typeof sort })}>
                  <option value="updated">Last changed</option>
                  <option value="name">Name</option>
                  <option value="sample">Sample ID</option>
                </select>
              </label>
            </div>
            {sel.length > 0 && (
              <div className="sticky top-12 z-20 mb-2 flex flex-wrap items-center gap-2 rounded-md border border-teal-700/30 bg-teal-50 px-3 py-1.5 text-sm" role="region" aria-label="Selection actions">
                <span className="mr-2 font-medium text-teal-900">{sel.length} selected</span>
                <button className="btn-primary !py-1" disabled={sel.length < 2} onClick={() => navigate({ page: 'compare', ids: sel })} title="Compare the selected formulations side by side">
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

            {list.length === 0 ? (
              <p className="msg msg-info">{q ? `No formulations match “${q}”.` : scope === 'archived' ? 'Nothing is archived.' : 'No formulations here yet.'}</p>
            ) : (
              <div className="relative overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50">
                    <tr>
                      <th className="th w-8">
                        <span className="sr-only">Select</span>
                      </th>
                      <th className="th min-w-[16rem]">Name</th>
                      <th className="th whitespace-nowrap" title="Value of the varied target for series members">
                        Series value
                      </th>
                      <th className="th">Sample ID</th>
                      {groupBy !== 'reaction' && <th className="th">Reaction</th>}
                      {groupBy !== 'project' && <th className="th">Project</th>}
                      <th className="th">Status</th>
                      <th className="th text-center" title="Laboratory records">
                        Records
                      </th>
                      <th className="th">Changed</th>
                      <th className="th">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {groups.map((g) => {
                      const ck = `g:${g.key}`;
                      const isOpen = !collapsed[ck];
                      const ids = g.items.flatMap((it) => (it.kind === 'f' ? [it.f.id] : it.members.map((m) => m.id)));
                      return (
                        <Fragment key={ck}>
                          {groupBy !== 'none' && !(groupBy === 'project' && scope !== 'all') && (
                            <tr className="bg-white">
                              <td className="td">
                                <input type="checkbox" checked={ids.every((id) => sel.includes(id))} onChange={(e) => toggleSel(ids, e.target.checked)} aria-label={`Select all in ${g.label}`} />
                              </td>
                              <td colSpan={9} className="py-2 pr-2">
                                <button className="flex items-center gap-1 font-semibold text-slate-900" onClick={() => setCollapsed((c) => ({ ...c, [ck]: isOpen }))} aria-expanded={isOpen}>
                                  {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                                  {g.label} <span className="font-normal text-slate-500">· {g.count}</span>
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
                                    <td className="td">
                                      <input type="checkbox" checked={mids.every((id) => sel.includes(id))} onChange={(e) => toggleSel(mids, e.target.checked)} aria-label={`Select series ${it.name}`} />
                                    </td>
                                    <td colSpan={9} className="py-1.5 pr-2">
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
            <p className="mt-2 text-xs text-slate-500">Saved automatically {WHERE}. Projects are optional: set one in a formulation (next to its name) or select formulations and use “Move to project…”.</p>
          </section>
        </>
      )}
      </div>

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
            setMsg(`${move.length} formulation${move.length === 1 ? '' : 's'} moved to ${p ? `“${p}”` : 'No project'}.`);
            setMove(null);
            setSel([]);
          }}
        />
      )}
    </div>
  );
}

/** "New formulation" menu: blank formulation with name / reaction / batch size, or an example. */
function NewMenu({ onCreate, onTemplate }: { onCreate: (f: Formulation) => void; onTemplate: (id: string) => void }) {
  return (
    <Popover
      button={
        <>
          <Plus size={15} /> New formulation
        </>
      }
      className="btn-primary"
      align="right"
      panelClass="w-[min(22rem,calc(100vw-2rem))] p-3"
      label="New formulation"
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
    const f = newFormulation(name.trim() || 'New formulation', model || 'none');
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
      <input className="field" placeholder="Name (optional)" aria-label="Formulation name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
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
        <div className="font-semibold text-slate-900">New formulation</div>
        <p className="mb-2 mt-1 text-sm text-slate-600">Set targets — batch size, functional-group ratio, crosslinker share, catalyst loading — and KPA calculates how much to weigh.</p>
        <NewForm onCreate={onCreate} />
      </section>
      <section className="lg:col-span-2">
        <h2 className="eyebrow">Examples — complete formulations to explore and modify</h2>
        <ExampleList onTemplate={onTemplate} />
      </section>
    </div>
  );
}

function RenameDialog({ f, onClose, onSave }: { f: Formulation; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(f.name);
  return (
    <Modal
      title="Rename formulation"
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
      title={`Move ${count} formulation${count === 1 ? '' : 's'} to a project`}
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
