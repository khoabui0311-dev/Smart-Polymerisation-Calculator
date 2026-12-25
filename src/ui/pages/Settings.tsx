import { useRef, useState } from 'react';
import { WHERE, IS_DESKTOP, APP_VERSION } from '../platform';
import { nativeFiles } from '../fileWorkspace';
import { Download, Upload, Plus, Trash2, AlertTriangle } from 'lucide-react';
import { useStore, download, exportBackup } from '../store';
import { BUILTIN_GROUPS } from '../../engine';
import { describeRecovery, emptyDatabase, migrate, planIdentityRecovery, planValueRecovery, recoveryOriginals, validateDatabase, SCHEMA_VERSION } from '../../storage/db';
import { Hint, NumberField, PageHeader, TextField } from '../components/ui';
import { OPTIONAL_COLUMNS } from '../components/FormulationTable';

export function SettingsPage() {
  const { db, setSettings, setCustomGroups, replaceDatabase, navigate, storageFraction, canUndoRestore, undoRestore, fileWorkspace, selectWorkspace, returnToLocalStorage, saveError } = useStore();
  const s = db.settings;
  const [msg, setMsg] = useState<string>();
  const [gName, setGName] = useState('');
  const [gSym, setGSym] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const backup = () => exportBackup(db, setSettings);
  const native = nativeFiles();
  const [fileBusy,setFileBusy] = useState(false);
  const changeWorkspace=async(mode:'create'|'open'|'fork')=>{
    setFileBusy(true);
    try{const file=await selectWorkspace(mode);if(file)setMsg('Live workspace opened: '+file)}
    catch(e){setMsg('Workspace not switched: '+String(e))}
    finally{setFileBusy(false)}
  };
  const backupFolder = async () => {
    if (!native) return;
    setFileBusy(true);
    try {
      const t = new Date().toISOString();
      const saved = await native.backupToFolder(JSON.stringify({...db,savedAt:t},null,2));
      if(saved){setSettings({lastBackupAt:t,backupReminderSnoozedUntil:undefined});setMsg('Backup saved: '+saved.file);}
    } catch(e){setMsg('Backup failed: '+String(e));} finally{setFileBusy(false);}
  };
  const openFolderBackup = async () => {
    if (!native) return;
    setFileBusy(true);
    try {
      const selected=await native.openBackup();
      if(selected) await restoreText(selected.data);
    } catch(e){setMsg('Could not open backup: '+String(e));} finally{setFileBusy(false);}
  };
  const restoreText = async (text: string) => {
    try {
      const data = JSON.parse(text);
      const v = validateDatabase(data);
      if (!v.ok) {
        const plan = planIdentityRecovery(text) ?? planValueRecovery(text);
        if (!plan) throw new Error(v.error);
        if (!confirm(`This backup has ${plan.withoutValue ? 'entries without a number' : 'duplicate IDs'}. Replace the current database with a repaired copy? The backup file is not changed.\n\n${describeRecovery(plan)}`)) return;
        replaceDatabase(plan.db);
        setMsg(`Repaired copy of the backup restored (${plan.changes.length} changes, ${plan.setAside.length} recipes left out${plan.withoutValue ? `, ${plan.withoutValue.length} entries without a number left out` : ''}). Keep the backup file. “Undo restore/reset” below puts the previous data back.`);
        return;
      }
      if (!confirm(`Replace the current database (${db.formulations.length} formulations, ${db.library.length} chemicals) with the backup (${v.db.formulations.length} formulations, ${v.db.library.length} chemicals)?`)) return;
      const { kept } = replaceDatabase(migrate(v.db));
      setMsg(kept ? 'Backup restored. The previous data were kept — “Undo restore/reset” below puts them back.' : 'Backup restored. (There was not enough space to keep a copy of the previous data.)');
    } catch (e) {
      setMsg(`Restore failed — nothing was changed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const restore = async (file: File) => {
    try { await restoreText(await file.text()); } catch(e){setMsg('Could not read backup: '+String(e));}
  };

  const originals = (() => { try { return recoveryOriginals(window.localStorage); } catch { return []; } })();

  const used = (id: string) => db.library.some((c) => c.groups.some((g) => g.group === id)) || db.formulations.some((f) => f.lines.some((l) => l.chemical.groups.some((g) => g.group === id)));

  return (
    <div className="mx-auto max-w-[900px] space-y-6 px-4 pb-20 pt-6 sm:px-6">
      <PageHeader title="Settings" subtitle="Preferences, backup, custom functional groups, scientific methods and application information." />
      {msg && <div className="rounded-md bg-slate-50 px-3 py-2 text-sm">{msg}</div>}

      <section className="space-y-3 border-b border-slate-200 pb-6" data-personal>
        <h2 className="font-semibold">Personal</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="display-name">
              Your name (optional)
            </label>
            <TextField id="display-name" value={s.displayName ?? ''} placeholder="for the Workspace greeting" onCommit={(v) => setSettings({ displayName: v.trim() || undefined })} />
          </div>
          <div>
            <label className="label" htmlFor="mass-unit">
              Mass unit
            </label>
            <select id="mass-unit" className="field" value={s.massUnit === 'auto' ? 'g' : s.massUnit} onChange={(e) => setSettings({ massUnit: e.target.value as 'mg' | 'g' | 'kg' })}>
              <option value="mg">mg</option>
              <option value="g">g</option>
              <option value="kg">kg</option>
            </select>
          </div>
        </div>
        <fieldset>
          <legend className="label">Columns shown in new and existing recipe tables</legend>
          <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {OPTIONAL_COLUMNS.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={s.columns?.[c.id] ?? c.def} onChange={(e) => setSettings({ columns: { ...s.columns, [c.id]: e.target.checked } })} /> {c.label}
              </label>
            ))}
          </div>
        </fieldset>
        <Hint>Favourite materials are starred in Materials; they and your most used materials appear on the Workspace page and at the top of the add-material list. Everything stays on this device; there is no account.</Hint>
      </section>

      <section className="space-y-3 border-b border-slate-200 pb-6">
        <h2 className="font-semibold">Display</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label">Mass decimals (g)</label>
            <NumberField value={s.massDecimals} onCommit={(v) => setSettings({ massDecimals: Math.max(0, Math.min(8, Math.round(v ?? 4))) })} />
          </div>
          <div>
            <label className="label">Significant figures (results)</label>
            <NumberField value={s.sigFigs} onCommit={(v) => setSettings({ sigFigs: Math.max(2, Math.min(10, Math.round(v ?? 4))) })} />
          </div>
          <div>
            <label className="label" htmlFor="density">
              Table density
            </label>
            <select id="density" className="field" value={s.density ?? 'compact'} onChange={(e) => setSettings({ density: e.target.value as 'compact' | 'comfortable' })}>
              <option value="compact">Compact (fits more rows)</option>
              <option value="comfortable">Comfortable (taller rows)</option>
            </select>
          </div>
        </div>
        <Hint>Calculations always use full double precision; these settings affect display and exports only.</Hint>
      </section>

      <section className="space-y-3 border-b border-slate-200 pb-6">
        <h2 className="font-semibold">Backup & restore</h2>
        {native?.workspaceSelect && <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2" data-live-workspace>
          <h3 className="font-semibold">Live research workspace</h3>
          <p className="text-sm text-slate-700" data-workspace-location>{fileWorkspace?fileWorkspace.file:'Current database: local application storage'}</p>
          <p className="text-xs text-slate-600">{fileWorkspace?'Every committed change is saved directly to this file. The previous revision and restore/undo copy are separate sidecar files. A dated pre-change snapshot is kept on the first changed save each UTC day. The remembered file opens on restart.':'Create a workspace from your current data, or open an existing workspace. The original local database is kept, not overwritten.'} Use a local disk supporting atomic rename and exclusive hard-link creation (e.g. NTFS). FAT/exFAT and network/cloud-synced folders are not supported. Simultaneous editing is not supported.</p>
          <div className="flex flex-wrap gap-2"><button className="btn-primary" disabled={fileBusy} onClick={()=>changeWorkspace('create')}>Create live workspace…</button><button className="btn" disabled={fileBusy} onClick={()=>changeWorkspace('open')}>Open live workspace…</button>{fileWorkspace&&<button className="btn" disabled={fileBusy} onClick={()=>{try{if(returnToLocalStorage())setMsg('Returned to local application storage. Workspace file preserved.')}catch(e){setMsg('Could not switch: '+String(e))}}}>Return to local storage</button>}</div>
          {saveError&&<div className="rounded border border-amber-300 p-2 text-sm"><p>Autosave failed. Keep the current edits by saving a recovery copy in an empty folder on a supported local disk. The original database and any existing write lock are left unchanged. If another writer may be active, do not delete the lock.</p><button className="btn-primary mt-2" disabled={fileBusy} onClick={()=>changeWorkspace('fork')}>Save recovery copy…</button></div>}
        </div>}
        {native && <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2"><h3 className="font-semibold">Research data folder</h3><p className="text-sm text-slate-600">Save a dated complete database snapshot in a separate folder. A backup is not the active database.</p><div className="flex flex-wrap gap-2"><button className="btn-primary" disabled={fileBusy} onClick={backupFolder}>Back up to folder…</button><button className="btn" disabled={fileBusy} onClick={openFolderBackup}>Open saved backup…</button></div></div>}
        <p className="text-sm text-slate-600">
          {fileWorkspace?'File-based workspace (schema v'+SCHEMA_VERSION+'). Last backup: '+(s.lastBackupAt?new Date(s.lastBackupAt).toLocaleString():'never')+'.':<>Data are stored only {WHERE} (local storage, schema v{SCHEMA_VERSION}). {IS_DESKTOP ? 'Uninstalling keeps them; deleting the data folder (File → Open data folder) removes them.' : 'Clearing browser data deletes them.'} Last backup: {s.lastBackupAt ? new Date(s.lastBackupAt).toLocaleString() : 'never'}. Storage used: {Math.max(1, Math.round(storageFraction * 100))} % of an indicative 5-million-character budget
          {storageFraction >= 0.7 && <strong className="text-amber-700"> — nearly full; export a backup or use a desktop file workspace before adding more records</strong>}.</>}
        </p>
        {!fileWorkspace && <p className="text-xs text-slate-600">Browser/local application storage is quota-limited; a 10,000-material library is not supported as a guaranteed capacity in this mode. Use a desktop live file workspace for larger databases (100 MB file limit). Export a full backup regularly.</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={backup}>
            <Download size={15} /> Export full backup (JSON)
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            <Upload size={15} /> Restore from backup…
          </button>
          {canUndoRestore && (
            <button
              className="btn"
              onClick={() => {
                if (confirm('Put back the data from before the last restore/reset? The current data are kept as the new undo copy.')) {try{setMsg(undoRestore() ? 'Previous data put back.' : 'No earlier data found.')}catch(e){setMsg('Undo failed: '+String(e))}}
              }}
            >
              Undo restore/reset
            </button>
          )}
          {originals.map((o, i) => (
            <button key={o.key} className="btn" onClick={() => download(`polylab-original-${i + 1}.json`, o.raw, 'application/octet-stream')}>
              <Download size={15} /> Export original data kept by recovery {i + 1}
            </button>
          ))}
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) restore(f);
              e.target.value = '';
            }}
          />
        </div>
      </section>

      <section className="space-y-3 border-b border-slate-200 pb-6">
        <h2 className="font-semibold">Custom functional groups</h2>
        <p className="text-sm text-slate-600">
          Define groups that are not built in, then use them in chemicals and in the generic A + B reaction. {BUILTIN_GROUPS.length} built-in groups are available.
        </p>
        <table className="w-full text-sm">
          <tbody className="divide-y divide-slate-100">
            {db.customGroups.map((g) => (
              <tr key={g.id}>
                <td className="td">
                  <TextField value={g.name} onCommit={(v) => setCustomGroups(db.customGroups.map((x) => (x.id === g.id ? { ...x, name: v || x.name } : x)))} />
                </td>
                <td className="td w-28">
                  <TextField value={g.symbol} onCommit={(v) => setCustomGroups(db.customGroups.map((x) => (x.id === g.id ? { ...x, symbol: v || x.symbol } : x)))} />
                </td>
                <td className="td text-xs text-slate-500">{g.id}</td>
                <td className="td text-right">
                  <button
                    className="btn-ghost text-red-600"
                    disabled={used(g.id)}
                    title={used(g.id) ? 'In use by a chemical or formulation' : 'Delete'}
                    onClick={() => setCustomGroups(db.customGroups.filter((x) => x.id !== g.id))}
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex gap-2">
          <input className="field" placeholder="Group name (e.g. Cyclic carbonate, 6-ring)" value={gName} onChange={(e) => setGName(e.target.value)} />
          <input className="field w-32" placeholder="Symbol" value={gSym} onChange={(e) => setGSym(e.target.value)} />
          <button
            className="btn"
            disabled={!gName.trim()}
            onClick={() => {
              const slug = gName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
              let id = `custom_${slug || 'group'}`;
              let k = 2;
              while (db.customGroups.some((x) => x.id === id) || BUILTIN_GROUPS.some((x) => x.id === id)) id = `custom_${slug}_${k++}`;
              setCustomGroups([...db.customGroups, { id, name: gName.trim(), symbol: gSym.trim() || gName.trim().slice(0, 6) }]);
              setGName('');
              setGSym('');
            }}
          >
            <Plus size={15} /> Add
          </button>
        </div>
      </section>

      <section className="card space-y-3 border-red-200 p-4">
        <h2 className="flex items-center gap-2 font-semibold text-red-800">
          <AlertTriangle size={16} /> Reset
        </h2>
        <p className="text-sm text-slate-600">Deletes all formulations, custom chemicals and groups {WHERE} and restores the built-in library. Export a backup first.</p>
        <button
          className="btn-danger"
          onClick={() => {
            if (confirm('Delete ALL local data? A copy is kept until the next restore or reset, but export a backup first.')) {
              try{const { kept } = replaceDatabase(emptyDatabase());
              setMsg(kept ? 'Database reset. “Undo restore/reset” in Backup & restore brings the previous data back.' : 'Database reset.');}catch(e){setMsg('Reset failed: '+String(e))}
            }
          }}
        >
          Reset local database
        </button>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Documentation</h2>
        <p className="text-sm text-slate-600">Equations, assumptions, applicability limits and validation status of every reaction model and calculation.</p>
        <button className="btn" onClick={() => navigate({ page: 'methods' })}>
          Open scientific methods
        </button>
      </section>
      <section className="space-y-1 text-sm text-slate-600">
        <h2 className="font-semibold text-slate-900">About</h2>
        <p>
          KPA Formulation and Calculation {APP_VERSION} · {IS_DESKTOP ? 'desktop app' : 'browser version'} · works offline · no account, no cloud, no API key.
        </p>
      </section>
    </div>
  );
}
