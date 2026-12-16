import { useEffect } from 'react';
import { FlaskConical, AlertTriangle, X, Check, Download, FolderOpen, Database, Settings, BookOpen } from 'lucide-react';
import { backupReminder } from '../storage/db';
import { WHERE } from './platform';
import { useStore, exportBackup, type Route } from './store';
import { HomePage } from './pages/Home';
import { LibraryPage } from './pages/Library';
import { WorkspacePage } from './pages/Workspace';
import { ComparePage } from './pages/Compare';
import { MethodsPage } from './pages/Methods';
import { SettingsPage } from './pages/Settings';

export function App() {
  const { db, route, navigate, notices, dismissNotice, saveError, savedAt, storageFraction, setSettings, fileWorkspace } = useStore();
  const reminder = backupReminder(db);
  // The backup reminder is shown on the overview pages, not while working in a formulation.
  const showReminder = reminder.due && (route.page === 'home' || route.page === 'settings');
  const density = db.settings.density ?? 'compact';
  useEffect(() => {
    document.documentElement.classList.toggle('density-comfortable', density === 'comfortable');
  }, [density]);
  const storageHigh = storageFraction >= 0.7;
  // A new page starts at the top (switching tabs within a formulation keeps the position).
  const pageKey = route.page === 'workspace' ? `w:${route.id}` : route.page === 'compare' ? `c:${route.ids.join(',')}` : route.page;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pageKey]);
  const nav: { label: string; r: Route; active: boolean; icon: typeof FlaskConical }[] = [
    { label: 'Workspace', icon: FolderOpen, r: { page: 'home' }, active: route.page === 'home' || route.page === 'workspace' || route.page === 'compare' },
    { label: 'Materials', icon: Database, r: { page: 'library' }, active: route.page === 'library' },
    { label: 'Theory', icon: BookOpen, r: { page: 'methods' }, active: route.page === 'methods' },
    { label: 'Settings', icon: Settings, r: { page: 'settings' }, active: route.page === 'settings' },
  ];
  return (
    <div className="app-shell min-h-full">
      <header className="app-header no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-[1400px] items-center gap-6 px-4 sm:px-6">
          <button className="flex shrink-0 items-center gap-1.5 text-[15px] font-semibold tracking-tight text-slate-900" aria-label="KPA Formulation and Calculation" title="KPA Formulation and Calculation" onClick={() => navigate({ page: 'home' })}>
            <FlaskConical className="shrink-0 text-teal-700" size={20} />
            <span className="flex flex-col items-start leading-tight">
              <span>KPA</span>{' '}{/* Keep the two visible lines separated in DOM text. */}
              <span className="hidden text-[10px] font-medium sm:block">Formulation and Calculation</span>
            </span>
          </button>
          <nav className="app-nav flex h-full items-stretch gap-1 overflow-x-auto" aria-label="Main">
            {nav.map((n) => (
              <button
                key={n.label}
                onClick={() => navigate(n.r)}
                aria-current={n.active ? 'page' : undefined}
                className={`app-nav-item whitespace-nowrap border-b-2 px-2.5 text-sm ${n.active ? 'border-teal-700 font-medium text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900'}`}
              >
                <n.icon className="app-nav-icon" size={21} aria-hidden="true" />
                {n.label}
              </button>
            ))}
          </nav>
          <span className="app-save-state ml-auto whitespace-nowrap text-xs" data-testid="save-state" title={fileWorkspace?fileWorkspace.file:`Data are stored only ${WHERE}; nothing is sent anywhere.`}>
            {saveError ? (
              <span className="font-medium text-red-700">Not saved</span>
            ) : savedAt ? (
              <span className="text-slate-500">
                <Check size={12} className="mr-0.5 inline text-teal-700" />
                {fileWorkspace?'Saved to workspace':'Saved '+WHERE}
              </span>
            ) : null}
          </span>
        </div>
      </header>
      <main className="min-w-0" id="main">
        {(saveError || notices.length > 0 || showReminder || storageHigh) && (
          <div className="no-print mx-auto max-w-[1400px] space-y-1 px-4 pt-3 sm:px-6">
            {saveError && (
              <div className="flex items-start gap-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {saveError}
              </div>
            )}
            {storageHigh && !saveError && (
              <div className="flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span className="flex-1">
                  Local storage is {Math.round(storageFraction * 100)} % full. Export a backup, then delete formulations you no longer need (old versions are kept inside each formulation).
                </span>
              </div>
            )}
            {showReminder && (
              <div className="flex flex-wrap items-center gap-2 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900" data-testid="backup-reminder">
                <span className="flex-1">
                  {reminder.changed} formulation{reminder.changed === 1 ? '' : 's'} changed since {db.settings.lastBackupAt ? 'your last backup' : 'you started (no backup yet)'}. Data live only {WHERE} — keep a backup file elsewhere.
                </span>
                <button className="btn !py-1" onClick={() => exportBackup(db, setSettings)}>
                  <Download size={14} /> Back up now
                </button>
                <button className="btn-ghost !py-1" onClick={() => setSettings({ backupReminderSnoozedUntil: new Date(Date.now() + 7 * 864e5).toISOString() })}>
                  Remind me in a week
                </button>
              </div>
            )}
            {notices.map((n, i) => (
              <div key={i} className="flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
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
        {route.page === 'workspace' && <WorkspacePage key={route.id} id={route.id} tab={route.tab ?? 'recipe'} />}
        {route.page === 'compare' && <ComparePage ids={route.ids} />}
        {route.page === 'methods' && <MethodsPage key={route.topic??'all'} />}
        {route.page === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
}
