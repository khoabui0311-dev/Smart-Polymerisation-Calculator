import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { App } from './ui/App';
import { StoreProvider } from './ui/store';
import { bootstrapWorkspace, nativeFiles, parseWorkspace, serializeWorkspace } from './ui/fileWorkspace';

const root=ReactDOM.createRoot(document.getElementById('root')!);
try{
  const initial=bootstrapWorkspace();
  root.render(<React.StrictMode><StoreProvider fileInitial={initial}><App/></StoreProvider></React.StrictMode>);
}catch(e){
  // A missing, corrupted or newer-schema workspace must not silently open an empty database.
  root.render(<Recovery error={String(e)}/>);
}
function Recovery({error}:{error:string}){
  const [message,setMessage]=React.useState(error);
  const [busy,setBusy]=React.useState(false);
  return <main className="mx-auto max-w-xl p-8 space-y-4">
    <h1 className="text-xl font-semibold">Workspace could not be opened</h1>
    <p role="alert" className="text-sm text-red-800">{message}</p>
    <p className="text-sm">No database has been replaced. Reconnect the original drive or restore a valid workspace file. Editing is disabled until a valid database is opened.</p>
    <div className="flex flex-wrap gap-2">
      <button className="btn-primary" onClick={()=>location.reload()}>Retry original workspace</button>
      <button className="btn" disabled={busy} onClick={async()=>{setBusy(true);try{
        const n=nativeFiles()!,p=await n.workspaceSelect('open');if(!p)return;
        const db=parseWorkspace(p.data!);
        if(!confirm('Open this existing database instead? The original file is not overwritten.'))return;
        n.workspaceActivate(p.token,serializeWorkspace(db));location.reload();
      }catch(e){setMessage(String(e))}finally{setBusy(false)}}}>Open another valid workspace…</button>
    </div>
  </main>;
}
