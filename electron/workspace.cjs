'use strict';
// A single local workspace file. No network sync or arbitrary renderer file paths.
// Writes are synchronous on purpose: a close/reload cannot outrun the last committed edit.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const MAX=100*1024*1024;
const hash=s=>createHash('sha256').update(s).digest('hex');
function checked(data){
  if(typeof data!=='string'||Buffer.byteLength(data)>MAX)throw Error('Invalid or oversized workspace (100 MB maximum).');
  const db=JSON.parse(data);
  if(db.app!=='PolyLab AI'||db.schemaVersion!==1||!Array.isArray(db.library)||!Array.isArray(db.formulations)||!Array.isArray(db.customGroups)||!db.settings||typeof db.settings!=='object')throw Error('Invalid or unsupported PolyLab workspace.');
  return data;
}
function read(file){
  const st=fs.lstatSync(file);
  if(!st.isFile()||st.size>MAX)throw Error('Workspace must be a regular JSON file of at most 100 MB.');
  return checked(fs.readFileSync(file,'utf8'));
}
function atomic(file,data,create=false){
  const tmp=path.join(path.dirname(file),'.polylab-'+randomUUID()+'.tmp');
  let fd;
  try{
    fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,data,'utf8');fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
    if(create)fs.linkSync(tmp,file); // exclusive creation, never replace an existing workspace
    else fs.renameSync(tmp,file);
  }finally{if(fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(tmp)}catch(e){if(e.code!=='ENOENT')throw e}}
}
function withLock(file,fn){
  const lock=file+'.write-lock';
  let fd;
  try{fd=fs.openSync(lock,'wx',0o600)}catch(e){if(e.code==='EEXIST')throw Error('Workspace write lock exists. Close other writers; after a crash, inspect the lock before manually removing it.');throw e}
  try{return fn()}finally{fs.closeSync(fd);fs.unlinkSync(lock)}
}
function createWorkspaceManager(userData,now=()=>new Date()){
  const config=path.join(userData,'polylab-workspace-location.json');
  let active,expected,pending;
  function location(){try{const c=JSON.parse(fs.readFileSync(config,'utf8'));if(typeof c.file!=='string'||!path.isAbsolute(c.file))throw Error('Invalid workspace location.');return c.file}catch(e){if(e.code==='ENOENT')return undefined;throw e}}
  function bootstrap(){
    // Configuration errors and missing files must block editing, not fall back silently.
    active=undefined;expected=undefined;
    const file=location();
    if(!file){active=undefined;expected=undefined;return {mode:'local'}}
    const data=read(file);active=file;expected=hash(data);
    return {mode:'file',file,data,hasUndo:fs.existsSync(file+'.before-restore.json')};
  }
  function prepare(file,mode){
    if(!['open','create','fork'].includes(mode))throw Error('Invalid workspace selection.');
    file=path.resolve(file);
    if(mode!=='open'&&fs.existsSync(file))throw Error('This folder already contains a workspace. Use Open workspace instead.');
    const data=mode==='open'?read(file):undefined;
    pending={token:randomUUID(),file,mode,original:data===undefined?undefined:hash(data)};
    return {token:pending.token,file,data};
  }
  function activate(token,data){
    checked(data);
    const p=pending;pending=undefined;
    if(!p||p.token!==token)throw Error('Workspace selection expired.');
    // Preserve the current file before switching. Never switch away from a conflicted or missing file.
    if(p.mode!=='fork' && active && hash(read(active))!==expected)throw Error('Current workspace changed externally. Export your unsaved work before resolving the conflict.');
    withLock(p.file,()=>{
      if(p.mode==='create'||p.mode==='fork')atomic(p.file,data,true);
      else {
        const previous=read(p.file);
        if(hash(previous)!==p.original)throw Error('Selected workspace changed while it was being opened.');
        // Keep the original file byte-for-byte; renderer may migrate on its next save.
      }
      atomic(config,JSON.stringify({file:p.file}));
      active=p.file;expected=hash(read(active));
    });
    return {mode:'file',file:active,hasUndo:fs.existsSync(active+'.before-restore.json')};
  }
  function save(data){
    checked(data);
    if(!active)throw Error('No active file workspace.');
    return withLock(active,()=>{
      const old=read(active);
      if(hash(old)!==expected)throw Error('Workspace changed externally. Autosave stopped; export your in-memory data before resolving this conflict.');
      if(hash(data)===expected)return {file:active};
      // First changed save of each UTC day retains the pre-change database. Never prune user backups.
      const directory=active+'.backups';
      fs.mkdirSync(directory,{recursive:true});
      const daily=path.join(directory,now().toISOString().slice(0,10)+'.json');
      if(!fs.existsSync(daily))atomic(daily,old,true);
      atomic(active+'.previous.json',old);
      atomic(active,data);expected=hash(data);
      return {file:active};
    });
  }
  function detach(){
    if(!active)throw Error('No active workspace.');
    return withLock(active,()=>{
      if(hash(read(active))!==expected)throw Error('Workspace changed externally; cannot switch without resolving the conflict.');
      fs.unlinkSync(config);active=undefined;expected=undefined;pending=undefined;
      return {mode:'local'};
    });
  }
  function keepUndo(data){checked(data);if(!active)throw Error('No active workspace.');return withLock(active,()=>{if(hash(read(active))!==expected)throw Error('Workspace changed externally.');atomic(active+'.before-restore.json',data);return true})}
  function readUndo(){if(!active)return null;try{return read(active+'.before-restore.json')}catch(e){if(e.code==='ENOENT')return null;throw e}}
  return {bootstrap,prepare,activate,save,detach,keepUndo,readUndo,currentFile:()=>active};
}
module.exports={createWorkspaceManager};
