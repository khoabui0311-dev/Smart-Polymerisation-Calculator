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
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const str=x=>typeof x==='string';
  const num=x=>typeof x==='number'&&Number.isFinite(x);
  const optionalNum=x=>x===undefined||num(x);
  const fail=scope=>{throw Error('Invalid or unsupported PolyLab workspace: '+scope);};
  const unique=(rows,scope)=>{
    if(!Array.isArray(rows))fail(scope);
    const seen=new Set();
    for(const x of rows){
      if(!object(x)||!str(x.id)||!x.id.trim()||seen.has(x.id))fail(scope+' (empty/duplicate ID)');
      seen.add(x.id);
    }
  };
  // Same rules as databaseIdentityErrors and visitMissingNumbers in src/storage/db.ts: records, weighed amounts, versions and frozen snapshots.
  const rows=x=>Array.isArray(x)?x.filter(r=>r!==null&&typeof r==='object'):[];
  const distinct=(list,key,scope)=>{
    const seen=new Set();
    for(const x of list){
      const id=x[key];
      if(key!=='id'&&id===undefined)continue;
      if(seen.has(id)||(key==='id'&&(!str(id)||!id.trim())))fail(scope+' (empty/duplicate ID)');
      seen.add(id);
    }
  };
  const nested=f=>{
    if(f===null||typeof f!=='object')return;
    distinct(rows(f.lines),'id','recipe lines');
    distinct(rows(f.constraints),'id','recipe constraints');
    if(!rows(f.constraints).every(c=>num(c.value)))fail('constraint value');
    distinct(rows(f.reactions),'id','recipe reactions');
    distinct(rows(f.actuals),'id','lab records');
    for(const r of rows(f.actuals)){
      if(!optionalNum(r.tolerancePct))fail('record tolerance');
      distinct(rows(r.entries),'lineId','weighed amounts');
      if(!rows(r.entries).every(e=>optionalNum(e.mass)&&optionalNum(e.volume)&&optionalNum(e.stockValue)))fail('weighed amount');
      nested(r.recipe?.snapshot);
    }
    distinct(rows(f.history),'revision','saved versions');
    for(const h of rows(f.history))nested(h.snapshot);
  };
  const chemical=x=>object(x)&&str(x.id)&&str(x.name)&&str(x.kind)&&str(x.category)&&num(x.revision)&&Array.isArray(x.groups)&&x.groups.every(g=>object(g)&&str(g.group)&&optionalNum(g.count)&&optionalNum(g.ew));
  if(!object(db)||db.app!=='PolyLab AI'||db.schemaVersion!==1||!object(db.settings))fail('header');
  unique(db.library,'material library');
  if(!db.library.every(chemical))fail('material properties');
  unique(db.customGroups,'custom groups');
  if(!db.customGroups.every(g=>str(g.name)&&str(g.symbol)))fail('custom group properties');
  unique(db.formulations,'formulations');
  for(const f of db.formulations){
    if(!str(f.name)||!num(f.revision)||!Array.isArray(f.actuals)||!Array.isArray(f.history))fail('recipe header');
    unique(f.lines,'recipe lines');
    unique(f.constraints,'recipe constraints');
    unique(f.reactions,'recipe reactions');
    if(!f.lines.every(l=>chemical(l.chemical)&&str(l.role)&&(l.processingFate===undefined||['removed','retained_liquid'].includes(l.processingFate))))fail('recipe line properties');
    if(!f.constraints.every(c=>['value','ratio'].includes(c.type)&&num(c.value)))fail('constraint properties');
    if(!f.reactions.every(r=>str(r.name)&&num(r.stage)&&object(r.config)&&str(r.config.modelId)))fail('reaction properties');
    nested(f);
  }
  return data;
}
function readText(file){
  const st=fs.lstatSync(file);
  if(!st.isFile()||st.size>MAX)throw Error('Workspace must be a regular JSON file of at most 100 MB.');
  return fs.readFileSync(file,'utf8');
}
const read=file=>checked(readText(file));
function atomic(file,data,create=false){
  const tmp=path.join(path.dirname(file),'.polylab-'+randomUUID()+'.tmp');
  let fd;
  try{
    fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,data,'utf8');fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
    if(create)fs.linkSync(tmp,file); // exclusive creation, never replace an existing workspace
    else fs.renameSync(tmp,file);
  }finally{if(fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(tmp)}catch(e){if(e.code!=='ENOENT')throw e}}
}
// Exclusive creation must remain atomic. Do not fall back to a partial copy or
// overwrite-prone rename when the target volume lacks hard links.
function probeExclusiveCreate(directory){
  const first=path.join(directory,'.polylab-probe-'+randomUUID()+'.tmp');
  const second=first+'.link';
  let fd,created=false,linked=false;
  try{
    fd=fs.openSync(first,'wx',0o600);created=true;
    fs.writeFileSync(fd,'PolyLab workspace capability probe','utf8');
    fs.closeSync(fd);fd=undefined;
    fs.linkSync(first,second);linked=true;
  }catch(e){
    throw Error('Workspace folder cannot safely create exclusive hard links: '+directory+' ('+(e.code||e.message)+'). Use a supported local disk (e.g. NTFS). FAT/exFAT and network/cloud folders are not supported.');
  }finally{
    if(fd!==undefined)fs.closeSync(fd);
    if(linked)fs.unlinkSync(second);
    if(created)fs.unlinkSync(first);
  }
}
function preflight(file){
  probeExclusiveCreate(path.dirname(file));
  const backups=file+'.backups';
  if(fs.existsSync(backups)){
    if(!fs.lstatSync(backups).isDirectory())throw Error('Workspace backup directory is not a regular directory.');
    probeExclusiveCreate(backups);
  }
}
function withLock(file,fn){
  const lock=file+'.write-lock';
  let fd;
  try{fd=fs.openSync(lock,'wx',0o600)}catch(e){if(e.code==='EEXIST')throw Error('Workspace write lock exists. Another writer may be active or a previous session may have crashed. Keep the lock and use Settings → Save recovery copy in a different supported local folder. Never remove an active or unverified lock.');throw e}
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
    const data=read(file);preflight(file);active=file;expected=hash(data);
    return {mode:'file',file,data,hasUndo:fs.existsSync(file+'.before-restore.json')};
  }
  // The remembered file as it is, for export or a separate recovered copy. Never activates or writes it.
  function readSource(){const file=location();return file?{file,data:readText(file)}:null}
  function prepare(file,mode){
    if(!['open','create','fork'].includes(mode))throw Error('Invalid workspace selection.');
    file=path.resolve(file);
    if(mode!=='open'&&fs.existsSync(file))throw Error('This folder already contains a workspace. Use Open workspace instead.');
    const data=mode==='open'?read(file):undefined;
    preflight(file);
    pending={token:randomUUID(),file,mode,original:data===undefined?undefined:hash(data)};
    return {token:pending.token,file,data};
  }
  function activate(token,data){
    checked(data);
    const p=pending;pending=undefined;
    if(!p||p.token!==token)throw Error('Workspace selection expired.');
    // Preserve the current file before switching. Never switch away from a conflicted or missing file.
    if(p.mode!=='fork' && active && hash(read(active))!==expected)throw Error('Current workspace changed externally. Export your unsaved work before resolving the conflict.');
    preflight(p.file); // Recheck because media or permissions may change after selection.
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
      if(!fs.lstatSync(directory).isDirectory())throw Error('Workspace backup directory is not a regular directory.');
      const daily=path.join(directory,now().toISOString().slice(0,10)+'.json');
      if(!fs.existsSync(daily)){
        try{atomic(daily,old,true)}catch(e){throw Error('Daily backup could not be created; live workspace unchanged. '+String(e)+' Use Save recovery copy on a supported local disk.');}
      }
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
  return {bootstrap,readSource,prepare,activate,save,detach,keepUndo,readUndo,currentFile:()=>active};
}
module.exports={createWorkspaceManager,checked};
