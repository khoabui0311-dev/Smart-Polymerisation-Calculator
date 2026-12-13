import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { WHERE } from './platform';
import type { Chemical, CustomGroupDef, Formulation } from '../engine/types';
import {
  duplicateFormulation,
  loadDatabase,
  saveDatabase,
  upsertFormulation,
  type Database,
  type Settings,
} from '../storage/db';
import { nowIso } from '../engine';

export type Route =
  | { page: 'home' }
  | { page: 'workspace'; id: string }
  | { page: 'weigh'; id: string }
  | { page: 'library' }
  | { page: 'saved' }
  | { page: 'methods' }
  | { page: 'settings' };

export function parseHash(hash: string): Route {
  const p = hash.replace(/^#\/?/, '').split('/');
  switch (p[0]) {
    case 'workspace':
      return p[1] ? { page: 'workspace', id: decodeURIComponent(p[1]) } : { page: 'home' };
    case 'weigh':
      return p[1] ? { page: 'weigh', id: decodeURIComponent(p[1]) } : { page: 'home' };
    case 'library':
      return { page: 'library' };
    case 'screening':
      // Screening now lives inside each formulation ("Create series"); keep old links working.
      return p[1] ? { page: 'workspace', id: decodeURIComponent(p[1]) } : { page: 'saved' };
    case 'saved':
      return { page: 'saved' };
    case 'methods':
      return { page: 'methods' };
    case 'settings':
      return { page: 'settings' };
    default:
      return { page: 'home' };
  }
}

export function routeHash(r: Route): string {
  switch (r.page) {
    case 'workspace':
      return `#/workspace/${encodeURIComponent(r.id)}`;
    case 'weigh':
      return `#/weigh/${encodeURIComponent(r.id)}`;
    default:
      return `#/${r.page}`;
  }
}

interface StoreValue {
  db: Database;
  notices: string[];
  dismissNotice: (i: number) => void;
  saveError?: string;
  route: Route;
  navigate: (r: Route) => void;
  // library
  upsertChemical: (c: Chemical) => void;
  deleteChemical: (id: string) => void;
  setCustomGroups: (g: CustomGroupDef[]) => void;
  // formulations
  getFormulation: (id: string) => Formulation | undefined;
  /** Autosave the working state (no revision snapshot). */
  updateFormulation: (f: Formulation) => void;
  /** Explicit "save version": creates a revision snapshot of the previous state. */
  commitVersion: (f: Formulation, note?: string) => void;
  createFormulation: (f: Formulation) => void;
  addFormulations: (fs: Formulation[]) => void;
  duplicate: (id: string) => string | undefined;
  deleteFormulation: (id: string) => void;
  setSettings: (s: Partial<Settings>) => void;
  replaceDatabase: (db: Database) => void;
}

const Ctx = createContext<StoreValue | null>(null);

const kv = typeof window !== 'undefined' ? window.localStorage : undefined;

export function StoreProvider({ children }: { children: ReactNode }) {
  const initial = useMemo(() => (kv ? loadDatabase(kv) : { db: undefined as unknown as Database, notices: [] }), []);
  const [db, setDb] = useState<Database>(initial.db);
  const [notices, setNotices] = useState<string[]>(initial.notices);
  const [saveError, setSaveError] = useState<string>();
  const [route, setRoute] = useState<Route>(() => parseHash(typeof window !== 'undefined' ? window.location.hash : ''));
  const first = useRef(true);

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
    if (!kv) return;
    const r = saveDatabase(kv, db);
    setSaveError(r.ok ? undefined : `Could not save ${WHERE}: ${r.error}. Export a backup now (Settings → Backup).`);
  }, [db]);

  const navigate = useCallback((r: Route) => {
    const h = routeHash(r);
    if (window.location.hash !== h) window.location.hash = h;
    setRoute(r);
  }, []);

  const value: StoreValue = {
    db,
    notices,
    dismissNotice: (i) => setNotices((n) => n.filter((_, k) => k !== i)),
    saveError,
    route,
    navigate,
    upsertChemical: (c) =>
      setDb((d) => {
        const idx = d.library.findIndex((x) => x.id === c.id);
        const lib = [...d.library];
        if (idx >= 0) lib[idx] = { ...c, revision: (d.library[idx].revision ?? 0) + 1, updatedAt: nowIso() };
        else lib.unshift(c);
        return { ...d, library: lib };
      }),
    deleteChemical: (id) => setDb((d) => ({ ...d, library: d.library.filter((c) => c.id !== id) })),
    setCustomGroups: (g) => setDb((d) => ({ ...d, customGroups: g })),
    getFormulation: (id) => db.formulations.find((f) => f.id === id),
    updateFormulation: (f) =>
      setDb((d) => {
        const idx = d.formulations.findIndex((x) => x.id === f.id);
        const fs = [...d.formulations];
        const g = { ...f, updatedAt: nowIso() };
        if (idx >= 0) fs[idx] = g;
        else fs.unshift(g);
        return { ...d, formulations: fs };
      }),
    commitVersion: (f, note) => setDb((d) => upsertFormulation(d, f, note)),
    createFormulation: (f) => setDb((d) => upsertFormulation(d, f)),
    addFormulations: (fs) => setDb((d) => fs.reduce((acc, f) => upsertFormulation(acc, f), d)),
    duplicate: (id) => {
      const f = db.formulations.find((x) => x.id === id);
      if (!f) return undefined;
      const g = duplicateFormulation(f);
      setDb((d) => upsertFormulation(d, g));
      return g.id;
    },
    deleteFormulation: (id) => setDb((d) => ({ ...d, formulations: d.formulations.filter((f) => f.id !== id) })),
    setSettings: (s) => setDb((d) => ({ ...d, settings: { ...d.settings, ...s } })),
    replaceDatabase: (nd) => setDb(nd),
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
  w.document.write(html);
  w.document.close();
  setTimeout(() => w.print(), 300);
}

