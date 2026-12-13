import { FlaskConical, AlertTriangle, X, Check, Download } from 'lucide-react';
import { backupReminder } from '../storage/db';
import { WHERE } from './platform';
import { useStore, exportBackup, type Route } from './store';
import { HomePage } from './pages/Home';
import { LibraryPage } from './pages/Library';
import { WorkspacePage } from './pages/Workspace';
import { WeighPage } from './pages/Weigh';
import { SavedPage } from './pages/Saved';
import { MethodsPage } from './pages/Methods';
import { SettingsPage } from './pages/Settings';

export function App() {
  const { db, route, navigate, notices, dismissNotice, saveError, savedAt, storageFraction, setSettings } = useStore();
  const reminder = backupReminder(db);
  // The backup reminder is shown on the overview pages, not while working in a formulation.
  const showReminder = reminder.due && (route.page === 'home' || route.page === 'saved' || route.page === 'settings');
  const storageHigh = storageFraction >= 0.7;
  const nav: { label: string; r: Route; active: boolean }[] = [
    { label: 'Formulations', r: { page: 'home' }, active: route.page === 'home' || route.page === 'workspace' || route.page === 'weigh' },
    { label: 'Chemical Library', r: { page: 'library' }, active: route.page === 'library' },
    { label: 'Saved Projects', r: { page: 'saved' }, active: route.page === 'saved' },
    { label: 'Settings', r: { page: 'settings' }, active: route.page === 'settings' || route.page === 'methods' },
  ];
  return (
    <div className="min-h-full">
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-[1400px] items-center gap-6 px-4 sm:px-8">
          <button className="flex items-center gap-1.5 text-[15px] font-semibold tracking-tight text-slate-900" onClick={() => navigate({ page: 'home' })}>
            <FlaskConical className="text-teal-700" size={20} />
            PolyLab <span className="text-teal-700">AI</span>
          </button>
          <nav className="flex h-full items-stretch gap-1 overflow-x-auto" aria-label="Main">
            {nav.map((n) => (
              <button
                key={n.label}
                onClick={() => navigate(n.r)}
                aria-current={n.active ? 'page' : undefined}
                className={`whitespace-nowrap border-b-2 px-2.5 text-sm ${n.active ? 'border-teal-700 font-medium text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900'}`}
              >
                {n.label}
              </button>
            ))}
          </nav>
          <span className="ml-auto whitespace-nowrap text-xs" role="status" aria-live="polite" title={`Data are stored only ${WHERE}; nothing is sent anywhere.`}>
            {saveError ? (
              <span className="font-medium text-red-700">Not saved</span>
            ) : savedAt ? (
              <span className="text-slate-500">
                <Check size={12} className="mr-0.5 inline text-teal-700" />
                Saved {WHERE}
              </span>
            ) : null}
          </span>
        </div>
      </header>
      <main className="min-w-0" id="main">
        {(saveError || notices.length > 0 || showReminder || storageHigh) && (
          <div className="no-print mx-auto max-w-[1180px] space-y-1 px-4 pt-3 sm:px-8">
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
        {route.page === 'workspace' && <WorkspacePage key={route.id} id={route.id} />}
        {route.page === 'weigh' && <WeighPage key={route.id} id={route.id} />}
        {route.page === 'saved' && <SavedPage />}
        {route.page === 'methods' && <MethodsPage />}
        {route.page === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
}
