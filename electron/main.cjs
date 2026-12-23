/**
 * KPA Formulation and Calculation desktop shell (Electron).
 *
 * Loads the unchanged production web build (dist/) from a private `app://` origin, fully offline.
 * Data stay in the browser storage of that origin, which Electron keeps in the per-user
 * application-data folder (on Windows: %APPDATA%\PolyLab AI). Exports and backups go through the
 * normal "Save as" dialog. No network access, no Node.js in the page, no telemetry.
 */
'use strict';
const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, screen, session, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');

const DIST = path.join(__dirname, '..', 'dist');
const DIST_URL = pathToFileURL(DIST).toString() + '/';
const ORIGIN = 'app://polylab';
const PRODUCT = 'KPA Formulation and Calculation';
// The displayed brand is independent of the legacy application profile.
// Keep the original data and Chromium session directory, the app:// origin,
// and the installer appId. Never create an empty profile just because of a rename.
const LEGACY_PROFILE_NAME = 'PolyLab AI';
// The installed renderer is offline. Inline styles are used for dynamic graph/layout
// geometry; scripts must be packaged, and no plugins or nested frames are required.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

// Preserve the existing profile before acquiring the single-instance lock,
// creating the native workspace manager or accessing any Electron session.
app.setName(PRODUCT);
const profile = process.env.POLYLAB_TEST_USER_DATA || path.join(app.getPath('appData'), LEGACY_PROFILE_NAME);
require('node:fs').mkdirSync(profile,{recursive:true});
app.setPath('userData',profile);
app.setPath('sessionData',profile);
// Automated tests only: isolated profile and save folder (never set in normal use).
const TEST_SAVE_DIR = process.env.POLYLAB_TEST_SAVE_DIR;

// One window, one instance: a second launch focuses the running app (avoids two writers to one store).
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

// No background network traffic from Chromium itself (component updates, etc.).
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-background-networking');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let win = null;

function serveDist() {
  protocol.handle('app', async (req) => {
    const url = new URL(req.url);
    if(url.hostname!=='polylab'||url.username||url.password||url.port) return new Response('Not found',{status:404});
    let rel;
    try{rel=decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';}
    catch{return new Response('Bad path',{status:400});}
    const file = path.normalize(path.join(DIST, rel));
    if (!file.startsWith(DIST + path.sep) || rel.includes('\0')) return new Response('Not found', { status: 404 });
    const response=await net.fetch(pathToFileURL(file).toString());
    const headers=new Headers(response.headers);
    headers.set('Content-Security-Policy',CSP);
    headers.set('X-Content-Type-Options','nosniff');
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  });
}

function createWindow() {
  // Fit the screen: 1440 × 900 where possible, smaller on laptops and remote-desktop sessions.
  const area = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1440, area.width),
    height: Math.min(900, area.height),
    minWidth: Math.min(800, area.width),
    minHeight: Math.min(600, area.height),
    show: false,
    title: `${PRODUCT} ${app.getVersion()}`,
    icon: path.join(__dirname, '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    backgroundColor: '#ffffff',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  win.once('ready-to-show', () => {
    if (area.width < 1280 || area.height < 800) win.maximize();
    win.show();
  });
  // Keep the version in the window title (the page sets its own document title).
  win.on('page-title-updated', (e) => {
    e.preventDefault();
    win.setTitle(`${PRODUCT} ${app.getVersion()}`);
  });
  // Only the app itself may be shown inside the window; web links open in the default browser.
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN + '/')) {
      e.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    // The printable recipe / lab record opens in a blank child window and calls print().
    if (url === '' || url === 'about:blank') return { action: 'allow', overrideBrowserWindowOptions: {
      autoHideMenuBar: true, title: `${PRODUCT} — print`,
      webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}
    } };
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Print children may contain only the generated blank document; no navigation or nested popups.
  win.webContents.on('did-create-window',child=>{
    child.webContents.on('will-navigate',e=>e.preventDefault());
    child.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  });
  // A file-mode save failure blocks normal closing/reload until the user explicitly discards.
  win.webContents.on('will-prevent-unload',(event)=>{
    const choice=dialog.showMessageBoxSync(win,{type:'warning',title:'Unsaved workspace changes',message:'The latest changes could not be saved.',detail:'Stay in KPA and export a full backup from Settings. Closing or reloading may lose unsaved changes.',buttons:['Stay and back up','Discard unsaved changes'],defaultId:0,cancelId:0});
    if(choice===1)event.preventDefault();
  });
  win.loadURL(`${ORIGIN}/index.html`);
}

function buildMenu() {
  const about = () =>
    dialog.showMessageBox(win, {
      type: 'info',
      title: `About ${PRODUCT}`,
      message: `${PRODUCT} ${app.getVersion()}`,
      detail:
        'Polymer formulation & reaction design studio.\n\n' +
        'Works offline. Your formulations and chemicals are stored on this computer in:\n' +
        app.getPath('userData') +
        '\n\nUse Settings → Backup to export a backup file regularly.\n\n' +
        `Electron ${process.versions.electron} · Chromium ${process.versions.chrome}`,
    });
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'Open data folder', click: () => shell.openPath(workspace.currentFile()?path.dirname(workspace.currentFile()):app.getPath('userData')) },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }],
    },
    { label: 'Help', submenu: [{ label: `About ${PRODUCT}`, click: about }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

// Only the trusted main window can request user-authorized backup file operations.
function trusted(event) {
  if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame || !event.senderFrame.url.startsWith(ORIGIN + '/')) throw new Error('Untrusted backup request');
}
// Only native dialogs select paths; all subsequent operations use the manager's active file.
const {createWorkspaceManager,checked}=require('./workspace.cjs');
const workspace=createWorkspaceManager(app.getPath('userData'));
const syncWorkspace=(channel,fn)=>ipcMain.on(channel,(event,...args)=>{
  try{trusted(event);event.returnValue={ok:true,value:fn(...args)}}catch(e){event.returnValue={ok:false,error:String(e.message||e)}}
});
syncWorkspace('polylab:workspace-bootstrap',()=>workspace.bootstrap());
syncWorkspace('polylab:workspace-read-source',()=>workspace.readSource());
syncWorkspace('polylab:workspace-activate',(token,data)=>workspace.activate(token,data));
syncWorkspace('polylab:workspace-save',data=>workspace.save(data));
syncWorkspace('polylab:workspace-detach',()=>workspace.detach());
syncWorkspace('polylab:workspace-keep-undo',data=>workspace.keepUndo(data));
syncWorkspace('polylab:workspace-read-undo',()=>workspace.readUndo());
ipcMain.handle('polylab:workspace-select',async(event,mode)=>{
  trusted(event);
  if(!['open','create','fork'].includes(mode))throw Error('Invalid workspace selection');
  const choice=await dialog.showOpenDialog(win,mode!=='open'?{title:mode==='fork'?'Save recovery copy in a new folder':'Create live KPA workspace in folder',properties:['openDirectory','createDirectory']}:{title:'Open live KPA workspace JSON',filters:[{name:'KPA JSON workspace',extensions:['json']}],properties:['openFile']});
  if(choice.canceled)return null;
  return workspace.prepare(mode!=='open'?path.join(choice.filePaths[0],'polylab-workspace.json'):choice.filePaths[0],mode);
});
let lastBackupDirectory;
const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
ipcMain.handle('polylab:backup-folder', async (event, data) => {
  trusted(event);
  if (typeof data !== 'string' || Buffer.byteLength(data) > MAX_BACKUP_BYTES) throw new Error('Invalid or oversized backup');
  checked(data);
  const choice = await dialog.showOpenDialog(win, {title:'Choose KPA backup folder',defaultPath:lastBackupDirectory || app.getPath('documents'),properties:['openDirectory','createDirectory']});
  if (choice.canceled) return null;
  const dir=choice.filePaths[0];
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const name='polylab-backup-'+stamp+'-'+randomUUID().slice(0,8)+'.json';
  const file=path.join(dir,name);
  const tmp=file+'.tmp';
  try {
    await fs.writeFile(tmp,data,{encoding:'utf8',flag:'wx'});
    await fs.rename(tmp,file);
  } catch(e) { await fs.unlink(tmp).catch(()=>{}); throw e; }
  lastBackupDirectory=dir;
  return {file};
});
ipcMain.handle('polylab:open-backup', async event => {
  trusted(event);
  const choice=await dialog.showOpenDialog(win,{title:'Open KPA database backup',defaultPath:lastBackupDirectory || app.getPath('documents'),filters:[{name:'KPA JSON backup',extensions:['json']}],properties:['openFile']});
  if(choice.canceled)return null;
  const file=choice.filePaths[0];
  const stat=await fs.stat(file);
  if(!stat.isFile()||stat.size>MAX_BACKUP_BYTES)throw new Error('Invalid or oversized backup file');
  const data=await fs.readFile(file,'utf8');
  lastBackupDirectory=path.dirname(file);
  return {file,data};
});

app.whenReady().then(() => {
  // Offline by design: refuse any request that is not the app's own files.
  // No spell-check: it would download dictionaries from the internet (the app is offline by design).
  try {
    session.defaultSession.setSpellCheckerEnabled(false);
  } catch {
    /* ignore */
  }
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    const ok =
      /^(app|blob|data|devtools|chrome-extension):/.test(details.url) ||
      details.url === 'about:blank' ||
      details.url.startsWith(DIST_URL); // the app's own files, read by the app:// handler
    cb({ cancel: !ok });
  });
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'clipboard-sanitized-write' || permission === 'clipboard-read'));
  // Downloads (exports, backups): always ask where to save, starting in Documents.
  session.defaultSession.on('will-download', (_e, item) => {
    if (TEST_SAVE_DIR) return item.setSavePath(path.join(TEST_SAVE_DIR, item.getFilename()));
    item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('documents'), item.getFilename()) });
  });
  serveDist();
  buildMenu();
  createWindow();
});

// Local storage is written to disk lazily; make sure the last edits reach the disk before quitting
// (the page itself commits the cell being edited on 'pagehide'/'beforeunload').
app.on('before-quit', () => {
  try {
    session.defaultSession.flushStorageData();
  } catch {
    /* ignore */
  }
});
app.on('window-all-closed', () => {
  try {
    session.defaultSession.flushStorageData();
  } catch {
    /* ignore */
  }
  app.quit();
});
