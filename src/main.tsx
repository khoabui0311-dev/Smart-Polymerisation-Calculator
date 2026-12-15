import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { App } from './ui/App';
import { StoreProvider, download } from './ui/store';
import { loadDatabase, LocalDatabaseRecoveryError } from './storage/db';
import { bootstrapWorkspace, nativeFiles, parseWorkspace, serializeWorkspace } from './ui/fileWorkspace';

const root=ReactDOM.createRoot(document.getElementById('root')!);
try{
  const initial=bootstrapWorkspace();
  // Preflight synchronously before mounting StoreProvider or any save/unload effect.
  const localInitial = initial ? undefined : loadDatabase(window.localStorage);
  root.render(<React.StrictMode><StoreProvider fileInitial={initial} localInitial={localInitial}><App/></StoreProvider></React.StrictMode>);
}catch(e){
  // A missing, corrupted or newer-schema workspace must not silently open an empty database.
  root.render(<Recovery error={String(e)} raw={e instanceof LocalDatabaseRecoveryError ? e.raw : undefined}/>);
}
function Recovery({error, raw}:{error:string;raw?:string}){
  const [message,setMessage]=React.useState(error);
  const [busy,setBusy]=React.useState(false);
  return <main className="mx-auto max-w-xl p-8 space-y-4">
    <h1 className="text-xl font-semibold">Workspace could not be opened</h1>
    <p role="alert" className="text-sm text-red-800">{message}</p>
    <p className="text-sm">No database has been replaced. Editing is disabled until a valid database is opened. Export the original data if available, then use a compatible version or recover from a valid backup.</p>
    <div className="flex flex-wrap gap-2">
      <button className="btn-primary" onClick={()=>location.reload()}>Retry original workspace</button>
      {raw !== undefined && <button className="btn" onClick={()=>download('polylab-original-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json',raw,'application/octet-stream')}>Export original data</button>}
      {nativeFiles()?.workspaceSelect && <button className="btn" disabled={busy} onClick={async()=>{setBusy(true);try{
        const n=nativeFiles()!,p=await n.workspaceSelect('open');if(!p)return;
        const db=parseWorkspace(p.data!);
        if(!confirm('Open this existing database instead? The original file is not overwritten.'))return;
        n.workspaceActivate(p.token,serializeWorkspace(db));location.reload();
      }catch(e){setMessage(String(e))}finally{setBusy(false)}}}>Open another valid workspace…</button>}
    </div>
  </main>;
}
