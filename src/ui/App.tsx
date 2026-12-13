import { FlaskConical, Home as HomeIcon, FilePlus2, Beaker, Layers, FolderOpen, BookOpen, Settings as SettingsIcon, AlertTriangle, X } from 'lucide-react';
import { useStore, type Route } from './store';
import { HomePage } from './pages/Home';
import { LibraryPage } from './pages/Library';
import { WorkspacePage } from './pages/Workspace';
import { ScreeningPage } from './pages/Screening';
import { SavedPage } from './pages/Saved';
import { MethodsPage } from './pages/Methods';
import { SettingsPage } from './pages/Settings';
import { newFormulation } from '../engine';

export function App() {
  const { route, navigate, notices, dismissNotice, saveError, createFormulation } = useStore();
  const newF = () => {
    const f = newFormulation('Untitled formulation', 'none');
    createFormulation(f);
    navigate({ page: 'workspace', id: f.id });
  };
  const nav: { label: string; icon: typeof HomeIcon; r?: Route; onClick?: () => void; active: boolean }[] = [
    { label: 'Home', icon: HomeIcon, r: { page: 'home' }, active: route.page === 'home' },
    { label: 'New formulation', icon: FilePlus2, onClick: newF, active: false },
    { label: 'Chemical library', icon: Beaker, r: { page: 'library' }, active: route.page === 'library' },
    { label: 'Screening', icon: Layers, r: { page: 'screening' }, active: route.page === 'screening' },
    { label: 'Saved formulations', icon: FolderOpen, r: { page: 'saved' }, active: route.page === 'saved' || route.page === 'workspace' },
    { label: 'Scientific methods', icon: BookOpen, r: { page: 'methods' }, active: route.page === 'methods' },
    { label: 'Settings & backup', icon: SettingsIcon, r: { page: 'settings' }, active: route.page === 'settings' },
  ];
  return (
    <div className="flex h-full">
      <aside className="no-print flex w-14 shrink-0 flex-col border-r border-slate-800 bg-slate-900 text-slate-300 lg:w-52">
        <div className="flex items-center gap-2 px-3 py-3.5 text-white">
          <FlaskConical className="shrink-0 text-teal-400" size={24} />
          <div className="hidden leading-tight lg:block">
            <div className="text-[15px] font-bold tracking-tight">
              PolyLab <span className="text-teal-400">AI</span>
            </div>
            <div className="text-[10px] text-slate-400">Formulation & Reaction Design</div>
          </div>
        </div>
        <nav className="mt-1 flex flex-col gap-0.5 px-2" aria-label="Main">
          {nav.map((n) => (
            <button
              key={n.label}
              title={n.label}
              onClick={() => (n.onClick ? n.onClick() : navigate(n.r!))}
              className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm ${n.active ? 'bg-teal-700 text-white' : 'hover:bg-slate-800 hover:text-white'}`}
              aria-current={n.active ? 'page' : undefined}
            >
              <n.icon size={17} className="shrink-0" />
              <span className="hidden truncate lg:inline">{n.label}</span>
            </button>
          ))}
        </nav>
        <div className="mt-auto hidden px-3 py-3 text-[10px] text-slate-500 lg:block">Local-first · data stays in this browser. v1.0.0</div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto">
        {(saveError || notices.length > 0) && (
          <div className="no-print space-y-1 p-3 pb-0">
            {saveError && (
              <div className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {saveError}
              </div>
            )}
            {notices.map((n, i) => (
              <div key={i} className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span className="flex-1">{n}</span>
                <button className="btn-ghost" onClick={() => dismissNotice(i)} aria-label="Dismiss">
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        {route.page === 'home' && <HomePage />}
        {route.page === 'library' && <LibraryPage />}
        {route.page === 'workspace' && <WorkspacePage key={route.id} id={route.id} />}
        {route.page === 'screening' && <ScreeningPage initialId={route.id} />}
        {route.page === 'saved' && <SavedPage />}
        {route.page === 'methods' && <MethodsPage />}
        {route.page === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
}
