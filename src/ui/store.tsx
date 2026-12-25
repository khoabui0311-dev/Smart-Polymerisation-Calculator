import { flushSync } from 'react-dom';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { WHERE } from './platform';
import { nativeFiles, parseWorkspace, serializeWorkspace, type FileWorkspace } from './fileWorkspace';
import type { Bottle, Chemical, CustomGroupDef, Formulation } from '../engine/types';
import {
  duplicateFormulation,
  databaseIdentityErrors,
  databaseValueErrors,
  formulationValueError,
  importFormulationTransaction,
  importMaterialsTransaction,
  loadDatabase,
  saveDatabase,
  keepBeforeRestore,
  BEFORE_RESTORE_KEY,
  readBeforeRestore,
  storageUsage,
  upsertFormulation,
  type Database,
  type Settings,
} from '../storage/db';
import { nowIso, reconcileSources } from '../engine';

/** Views of one formulation (architecture v2). */
export type WorkspaceTab = 'recipe' | 'analysis' | 'weigh' | 'series';
const TABS: WorkspaceTab[] = ['recipe', 'analysis', 'weigh', 'series'];

export type Route =
  | { page: 'home' }
  | { page: 'workspace'; id: string; tab?: WorkspaceTab }
  | { page: 'compare'; ids: string[] }
  | { page: 'library' }
  | { page: 'methods'; topic?: string; formulationId?: string; reactionId?: string }
  | { page: 'settings' };

/** Parses the URL hash. Links from earlier versions (#/saved, #/weigh/<id>, #/screening/<id>) still resolve. */
export function parseHash(hash: string): Route {
  const p = hash.replace(/^#\/?/, '').split('/');
  const id = p[1] ? decodeURIComponent(p[1]) : undefined;
  switch (p[0]) {
    case 'workspace':
    case 'f': {
      if (!id) return { page: 'home' };
      const tab = TABS.find((t) => t === p[2]);
      return tab && tab !== 'recipe' ? { page: 'workspace', id, tab } : { page: 'workspace', id };
    }
    case 'weigh':
      return id ? { page: 'workspace', id, tab: 'weigh' } : { page: 'home' };
    case 'screening':
      // Screening lives inside each formulation (Series view); keep old links working.
      return id ? { page: 'workspace', id, tab: 'series' } : { page: 'home' };
    case 'compare':
      return { page: 'compare', ids: (id ?? '').split(',').filter(Boolean) };
    case 'library':
    case 'materials':
      return { page: 'library' };
    case 'methods':
      return { page: 'methods', ...(id ? {topic:id} : {}), ...(p[2] ? {formulationId:decodeURIComponent(p[2])} : {}), ...(p[3] ? {reactionId:decodeURIComponent(p[3])} : {}) };
    case 'settings':
      return { page: 'settings' };
    default:
      // '', 'home', 'saved' (Saved Projects merged into the Workspace landing page)
      return { page: 'home' };
  }
}

export function routeHash(r: Route): string {
  switch (r.page) {
    case 'workspace':
      return `#/workspace/${encodeURIComponent(r.id)}${r.tab && r.tab !== 'recipe' ? `/${r.tab}` : ''}`;
    case 'compare':
      return `#/compare/${r.ids.map(encodeURIComponent).join(',')}`;
    case 'methods':
      return '#/methods'+(r.topic?'/'+encodeURIComponent(r.topic)+(r.formulationId?'/'+encodeURIComponent(r.formulationId)+(r.reactionId?'/'+encodeURIComponent(r.reactionId):''):''):'');
    case 'home':
      return '#/';
    default:
      return `#/${r.page}`;
  }
}

interface StoreValue {
  db: Database;
  notices: string[];
  dismissNotice: (i: number) => void;
  saveError?: string;
  /** When the database was last written to storage (ISO). */
  savedAt?: string;
  /** Fraction of the local-storage budget in use (0–1). */
  storageFraction: number;
  fileWorkspace?: FileWorkspace;
  selectWorkspace: (mode:'create'|'open'|'fork')=>Promise<string|undefined>;
  returnToLocalStorage:()=>boolean;
  /** Is there a copy from before the last restore/reset that can be put back? */
  canUndoRestore: boolean;
  undoRestore: () => boolean;
  route: Route;
  navigate: (r: Route) => void;
  // library
  upsertChemical: (c: Chemical) => void;
  setBottles: (id: string, bottles: Bottle[]) => void;
  importMaterials: (materials:Chemical[])=>void;
  deleteChemical: (id: string) => void;
  setCustomGroups: (g: CustomGroupDef[]) => void;
  // formulations
  getFormulation: (id: string) => Formulation | undefined;
  /**
   * Autosave the working state (no revision snapshot). A recipe that could not be opened again is refused: the previous
   * one stays, in the app and in storage, and the reason is returned.
   */
  updateFormulation: (f: Formulation) => string | undefined;
  /** Explicit "save version": creates a revision snapshot of the previous state. */
  commitVersion: (f: Formulation, note?: string) => void;
  createFormulation: (f: Formulation) => void;
  /** Add all of them, or none and return the reason if one could not be opened again. */
  addFormulations: (fs: Formulation[]) => string | undefined;
  /** Add a formulation file; throws, with nothing changed, unless it is valid and saved. */
  importFormulation: (f: Formulation) => void;
  duplicate: (id: string) => string | undefined;
  deleteFormulation: (id: string) => void;
  setSettings: (s: Partial<Settings>) => void;
  /** Replace everything (restore/reset). The previous database is kept so the step can be undone. */
  replaceDatabase: (db: Database) => { kept: boolean };
}

const Ctx = createContext<StoreValue | null>(null);

function localKV() {
  try { return typeof window !== 'undefined' ? window.localStorage : undefined; }
  catch { return undefined; }
}

export function StoreProvider({ children, fileInitial, localInitial }: { children: ReactNode; fileInitial?: {db:Database;workspace:FileWorkspace}; localInitial?: ReturnType<typeof loadDatabase> }) {
  const kv = useMemo(localKV, []);
  const initial = useMemo(() => {
    if (fileInitial) return {db:fileInitial.db,notices:[]};
    if (localInitial) return localInitial;
    if (!kv) throw Error('Local storage unavailable.');
    return loadDatabase(kv);
  }, []);
  const [fileWorkspace,setFileWorkspace]=useState(fileInitial?.workspace);
  const workspaceRef=useRef(fileInitial?.workspace);
  const saveCurrent=(data:Database)=>{
    const errors=[...databaseIdentityErrors(data),...databaseValueErrors(data)];
    if(errors.length)return {ok:false,error:errors.join('; ')};
    if(workspaceRef.current){try{nativeFiles()!.workspaceSave(serializeWorkspace(data));return {ok:true}}catch(e){return {ok:false,error:String(e)}}}
    return kv?saveDatabase(kv,data):{ok:false,error:'Storage unavailable'};
  };
  const [db, setDb] = useState<Database>(initial.db);
  const [notices, setNotices] = useState<string[]>(initial.notices);
  const [saveError, setSaveError] = useState<string>();
  const [route, setRoute] = useState<Route>(() => parseHash(typeof window !== 'undefined' ? window.location.hash : ''));
  const first = useRef(true);
  const [savedAt, setSavedAt] = useState<string>();
  const [storageFraction, setStorageFraction] = useState(0);
  const [canUndoRestore, setCanUndoRestore] = useState(() => fileInitial ? fileInitial.workspace.hasUndo : (kv ? !!kv.getItem(BEFORE_RESTORE_KEY) : false));
  // Latest database, for the save-on-close handler below.
  const dbRef = useRef(db);
  dbRef.current = db;

  useEffect(() => {
    // Closing the window/tab or reloading: commit the cell being edited (blur) and write synchronously,
    // so a value typed but not yet confirmed with Enter/Tab is not lost.
    const flush = (event:Event) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && el !== document.body && typeof el.blur === 'function') {
        try {
          flushSync(() => el.blur());
        } catch {
          /* ignore */
        }
      }
      const saved=saveCurrent(dbRef.current);
      if(!saved.ok && event.type==='beforeunload'){
        event.preventDefault();(event as BeforeUnloadEvent).returnValue='Unsaved database changes';
      }
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, []);

  useEffect(() => {
    // Ask the browser not to evict our storage (best effort).
    navigator.storage?.persist?.().catch(() => undefined);
    const onHash = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      // still write once so migrated legacy data is persisted
    }
    const r = saveCurrent(db);
    setSaveError(r.ok ? undefined : `Could not save ${workspaceRef.current?.file??WHERE}: ${r.error}. Your latest changes are NOT stored — export a backup now (Settings → Backup). Do not close the app until you have a copy.`);
    if (r.ok) setSavedAt(nowIso());
    setStorageFraction(workspaceRef.current?0:kv?storageUsage(kv).fraction:0);
  }, [db]);

  const navigate = useCallback((r: Route) => {
    const h = routeHash(r);
    if (window.location.hash !== h) window.location.hash = h;
    setRoute(r);
  }, []);

  const selectWorkspace=async(mode:'create'|'open'|'fork')=>{
    const n=nativeFiles();if(!n?.workspaceSelect)throw Error('Live file workspaces require the desktop application.');
    const picked=await n.workspaceSelect(mode);if(!picked)return undefined;
    const data=mode==='open'?parseWorkspace(picked.data!):dbRef.current;
    if(!confirm(mode==='fork'?'Save the current in-memory data to a new workspace without modifying the original file? This switches to the new copy.':mode==='create'?'Create a live workspace using your current data? The existing database is kept.':'Open the selected database ('+data.formulations.length+' formulations)? The current database is kept at its existing location.'))return undefined;
    if(mode!=='fork'){const saved=saveCurrent(dbRef.current);if(!saved.ok)throw Error('Current data could not be saved: '+saved.error);}
    const errors=databaseIdentityErrors(data);
    if(errors.length)throw Error(errors.join('; '));
    const next=n.workspaceActivate(picked.token,serializeWorkspace(data));
    const ws={file:next.file,hasUndo:next.hasUndo};
    workspaceRef.current=ws;dbRef.current=data;
    // Native activation has succeeded. A fork may retain the identical React database reference.
    // Record the completed save explicitly; never clear errors before activation succeeds.
    flushSync(()=>{
      setFileWorkspace(ws);setDb(data);setCanUndoRestore(ws.hasUndo);setStorageFraction(0);
      setSaveError(undefined);setSavedAt(nowIso());
    });
    // If opening a different workspace, clear any recipe route from the previous database.
    navigate({page:'settings'});
    return ws.file;
  };
  const returnToLocalStorage=()=>{
    if(!workspaceRef.current||!kv)return false;
    if(!confirm('Return to the previous local application database? The live workspace file will be kept unchanged.'))return false;
    const local=loadDatabase(kv);
    if(local.notices.length)throw Error('The previous local database needs recovery: '+local.notices.join(' '));
    const saved=saveCurrent(dbRef.current);if(!saved.ok)throw Error('Current workspace could not be saved: '+saved.error);
    nativeFiles()!.workspaceDetach();workspaceRef.current=undefined;dbRef.current=local.db;
    flushSync(()=>{setFileWorkspace(undefined);setDb(local.db);setCanUndoRestore(!!kv.getItem(BEFORE_RESTORE_KEY));setStorageFraction(storageUsage(kv).fraction)});
    return true;
  };
  const keepUndo=(data:Database)=>{
    if(workspaceRef.current)return nativeFiles()!.workspaceKeepUndo(serializeWorkspace(data));
    return kv?keepBeforeRestore(kv,data):false;
  };
  /** Show a database that has already been written. */
  const publish=(next:Database)=>{
    if(next===dbRef.current)return;
    dbRef.current=next;flushSync(()=>{setDb(next);setSaveError(undefined);setSavedAt(nowIso());});
  };
  const value: StoreValue = {
    db,
    notices,
    dismissNotice: (i) => setNotices((n) => n.filter((_, k) => k !== i)),
    saveError,
    savedAt,
    storageFraction,
    fileWorkspace,
    selectWorkspace,
    returnToLocalStorage,
    canUndoRestore,
    undoRestore: () => {
      const raw=workspaceRef.current?nativeFiles()!.workspaceReadUndo():null;
      const prev=workspaceRef.current?(raw?{db:parseWorkspace(raw)}:undefined):kv?readBeforeRestore(kv):undefined;
      if (!prev) {
        if(!workspaceRef.current&&kv?.getItem(BEFORE_RESTORE_KEY))throw Error('The earlier data are damaged or have duplicate IDs. They were left unchanged and nothing was replaced.');
        return false;
      }
      if(!keepUndo(dbRef.current))throw Error('Cannot keep the current database as an undo copy. Export it and free storage or use a file workspace before undoing.');
      const saved=saveCurrent(prev.db);
      if(!saved.ok)throw Error('Undo could not be saved: '+saved.error+'; current database unchanged.');
      setDb(prev.db);
      return true;
    },
    route,
    navigate,
    upsertChemical: (c) =>
      setDb((d) => {
        const idx = d.library.findIndex((x) => x.id === c.id);
        const lib = [...d.library];
        const next = reconcileSources(d.library[idx], c);
        if (idx >= 0) lib[idx] = { ...next, revision: (d.library[idx].revision ?? 0) + 1, updatedAt: nowIso() };
        else lib.unshift(next);
        return { ...d, library: lib };
      }),
    // Opening or finishing a bottle changes no material value, so recipes made with this material are not out of date.
    setBottles: (id, bottles) => setDb((d) => ({ ...d, library: d.library.map((c) => (c.id === id ? { ...c, bottles: bottles.length ? bottles : undefined } : c)) })),
    importMaterials: (materials)=>publish(importMaterialsTransaction(dbRef.current,materials,saveCurrent)),
    importFormulation: (f)=>publish(importFormulationTransaction(dbRef.current,f,saveCurrent)),
    deleteChemical: (id) => setDb((d) => ({ ...d, library: d.library.filter((c) => c.id !== id) })),
    setCustomGroups: (g) => setDb((d) => ({ ...d, customGroups: g })),
    getFormulation: (id) => db.formulations.find((f) => f.id === id),
    updateFormulation: (f) => {
      const refused = formulationValueError(f);
      if (refused) return refused;
      setDb((d) => {
        const idx = d.formulations.findIndex((x) => x.id === f.id);
        const fs = [...d.formulations];
        const g = { ...f, updatedAt: nowIso() };
        if (idx >= 0) fs[idx] = g;
        else fs.unshift(g);
        return { ...d, formulations: fs };
      });
      return undefined;
    },
    commitVersion: (f, note) => setDb((d) => upsertFormulation(d, f, note)),
    createFormulation: (f) => setDb((d) => upsertFormulation(d, f)),
    addFormulations: (fs) => {
      const refused = fs.map(formulationValueError).find(Boolean);
      if (!refused) setDb((d) => fs.reduce((acc, f) => upsertFormulation(acc, f), d));
      return refused;
    },
    duplicate: (id) => {
      const f = db.formulations.find((x) => x.id === id);
      if (!f) return undefined;
      const g = duplicateFormulation(f);
      setDb((d) => upsertFormulation(d, g));
      return g.id;
    },
    deleteFormulation: (id) => setDb((d) => ({ ...d, formulations: d.formulations.filter((f) => f.id !== id) })),
    setSettings: (s) => setDb((d) => ({ ...d, settings: { ...d.settings, ...s } })),
    replaceDatabase: (nd) => {
      const kept = keepUndo(dbRef.current);
      if(!kept)throw Error('Cannot keep the previous database safely. Export a backup and free storage or use a file workspace; no data replaced.');
      const saved=saveCurrent(nd);
      if(!saved.ok){setCanUndoRestore(true);throw Error('Replacement could not be saved: '+saved.error+'; current database unchanged.');}
      setCanUndoRestore(kept);
      setDb(nd);
      return { kept };
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('StoreProvider missing');
  return v;
}

export function download(filename: string, data: string | Uint8Array, mime: string) {
  const blob = new Blob([data as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const safeFileName = (s: string) => s.replace(/[^\w\-. ]+/g, '_').trim().slice(0, 80) || 'polylab';

export function openPrint(html: string) {
  const w = window.open('', '_blank');
  if (!w) {
    download('recipe.html', html, 'text/html');
    return;
  }
  // The print document contains no scripts. Break its access to the parent before writing it.
  w.opener = null;
  w.document.write(html);
  w.document.close();
  setTimeout(() => w.print(), 300);
}

/** Download a full backup of the database and record the time of the backup. */
export function exportBackup(db: Database, setSettings: (s: Partial<Settings>) => void) {
  const t = nowIso();
  download(`polylab-backup-${t.slice(0, 10)}.json`, JSON.stringify({ ...db, savedAt: t }, null, 2), 'application/json');
  setSettings({ lastBackupAt: t, backupReminderSnoozedUntil: undefined });
}
