const {contextBridge,ipcRenderer}=require('electron');
const sync=(channel,...args)=>{
  const reply=ipcRenderer.sendSync(channel,...args);
  if(!reply?.ok)throw Error(reply?.error||'Native workspace operation failed');
  return reply.value;
};
// Only expose the bridge in the packaged main document, never in about:blank print windows or subframes.
if(process.isMainFrame && location.href.startsWith('app://polylab/index.html')) contextBridge.exposeInMainWorld('polylabFiles',{
  workspaceBootstrap:()=>sync('polylab:workspace-bootstrap'),
  workspaceReadSource:()=>sync('polylab:workspace-read-source'),
  workspaceSelect:mode=>ipcRenderer.invoke('polylab:workspace-select',mode),
  workspaceActivate:(token,data)=>sync('polylab:workspace-activate',token,data),
  workspaceSave:data=>sync('polylab:workspace-save',data),
  workspaceDetach:()=>sync('polylab:workspace-detach'),
  workspaceKeepUndo:data=>sync('polylab:workspace-keep-undo',data),
  workspaceReadUndo:()=>sync('polylab:workspace-read-undo'),
  backupToFolder: data => ipcRenderer.invoke('polylab:backup-folder',data),
  openBackup: () => ipcRenderer.invoke('polylab:open-backup'),
});
