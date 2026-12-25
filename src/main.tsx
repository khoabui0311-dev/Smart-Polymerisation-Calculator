import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { App } from './ui/App';
import { StoreProvider, download } from './ui/store';
import { describeRecovery, loadDatabase, LocalDatabaseRecoveryError, planIdentityRecovery, planValueRecovery, recoverLocalDatabase } from './storage/db';
import { bootstrapWorkspace, nativeFiles, parseWorkspace, serializeWorkspace } from './ui/fileWorkspace';

const root=ReactDOM.createRoot(document.getElementById('root')!);
try{
  const initial=bootstrapWorkspace();
  // Preflight synchronously before mounting StoreProvider or any save/unload effect.
  const localInitial = initial ? undefined : loadDatabase(window.localStorage);
  root.render(<React.StrictMode><StoreProvider fileInitial={initial} localInitial={localInitial}><App/></StoreProvider></React.StrictMode>);
}catch(e){
  // A missing, corrupted or newer-schema workspace must not silently open an empty database.
  const local = e instanceof LocalDatabaseRecoveryError ? e.raw : undefined;
  let file: {file:string;data:string}|null = null;
  if (local === undefined) { try { file = nativeFiles()?.workspaceReadSource?.() ?? null; } catch { /* missing or unreadable file: nothing to export */ } }
  root.render(<Recovery error={String(e)} raw={local ?? file?.data} file={file?.file}/>);
}
function Recovery({error, raw, file}:{error:string;raw?:string;file?:string}){
  const [message,setMessage]=React.useState(error);
  const [busy,setBusy]=React.useState(false);
  const plan=React.useMemo(()=>raw===undefined?undefined:planIdentityRecovery(raw)??planValueRecovery(raw),[raw]);
  const openRepaired=async()=>{setBusy(true);try{
    const kept=file?'The original file is not changed: '+file+'. Choose a different folder for the copy.':'The original data are kept unchanged next to the copy; Settings can export them.';
    if(!confirm('Open a repaired copy?\n\n'+describeRecovery(plan!)+'\n\n'+kept))return;
    if(file){
      const n=nativeFiles()!,p=await n.workspaceSelect('fork');if(!p)return;
      n.workspaceActivate(p.token,serializeWorkspace(plan!.db));
    }else recoverLocalDatabase(window.localStorage,raw!,plan!.db);
    location.reload();
  }catch(e){setMessage(String(e))}finally{setBusy(false)}};
  return <main className="mx-auto max-w-xl p-8 space-y-4">
    <h1 className="text-xl font-semibold">Workspace could not be opened</h1>
    <p role="alert" className="text-sm text-red-800">{message}</p>
    <p className="text-sm">No database has been replaced. Editing is disabled until a valid database is opened. Export the original data if available, then use a compatible version or recover from a valid backup.</p>
    {plan && <div className="msg msg-info whitespace-pre-line text-sm" data-recovery-plan>{(plan.withoutValue?'Some targets or weighed amounts have no number. A repaired copy can be opened without them.':'Some records share an ID. A repaired copy can be opened without choosing between them.')+'\n\n'+describeRecovery(plan)}</div>}
    <div className="flex flex-wrap gap-2">
      <button className="btn-primary" onClick={()=>location.reload()}>Retry original workspace</button>
      {raw !== undefined && <button className="btn" onClick={()=>download('polylab-original-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json',raw,'application/octet-stream')}>Export original data</button>}
      {plan && <button className="btn" disabled={busy} onClick={openRepaired}>Open repaired copy…</button>}
      {nativeFiles()?.workspaceSelect && <button className="btn" disabled={busy} onClick={async()=>{setBusy(true);try{
        const n=nativeFiles()!,p=await n.workspaceSelect('open');if(!p)return;
        const db=parseWorkspace(p.data!);
        if(!confirm('Open this existing database instead? The original file is not overwritten.'))return;
        n.workspaceActivate(p.token,serializeWorkspace(db));location.reload();
      }catch(e){setMessage(String(e))}finally{setBusy(false)}}}>Open another valid workspace…</button>}
    </div>
  </main>;
}
