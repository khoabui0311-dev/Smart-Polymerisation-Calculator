const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('polylabFiles',{
  backupToFolder: data => ipcRenderer.invoke('polylab:backup-folder',data),
  openBackup: () => ipcRenderer.invoke('polylab:open-backup'),
});
