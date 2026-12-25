import { describe,it,expect,beforeEach,afterEach,vi } from 'vitest';
import { createRequire } from 'node:module';
import { mkdtempSync,mkdirSync,readFileSync,writeFileSync,renameSync,existsSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const fs=createRequire(import.meta.url)('node:fs') as typeof import('node:fs');

const {createWorkspaceManager}=createRequire(import.meta.url)('../electron/workspace.cjs') as {
  createWorkspaceManager:(dir:string,now?:()=>Date)=>any
};
const data=(name:string)=>JSON.stringify({app:'PolyLab AI',schemaVersion:1,library:[],formulations:[],customGroups:[],settings:{displayName:name}});
let root:string,profile:string,folder:string,file:string;
beforeEach(()=>{root=mkdtempSync(join(tmpdir(),'polylab-workspace-test-'));profile=join(root,'profile');folder=join(root,'research');mkdirSync(profile);mkdirSync(folder);file=join(folder,'polylab-workspace.json')});
afterEach(()=>rmSync(root,{recursive:true,force:true}));
function create(){const w=createWorkspaceManager(profile);expect(w.bootstrap().mode).toBe('local');const p=w.prepare(file,'create');w.activate(p.token,data('original'));return w}
describe('Native file workspace — actual filesystem',()=>{
  it('creates exclusively, autosaves and reopens the remembered file on restart',()=>{
    const w=create();w.save(data('edited'));
    expect(readFileSync(file,'utf8')).toBe(data('edited'));
    expect(readFileSync(file+'.previous.json','utf8')).toBe(data('original'));
    expect(createWorkspaceManager(profile).bootstrap()).toMatchObject({mode:'file',file,data:data('edited')});
    expect(()=>w.prepare(file,'create')).toThrow(/already contains/);
  });
  it('keeps the previous file and switches only after explicit activation',()=>{
    const w=create(),second=join(folder,'second.json');writeFileSync(second,data('second'));
    const p=w.prepare(second,'open');expect(p.data).toBe(data('second'));
    w.save(data('original edited'));
    expect(readFileSync(file,'utf8')).toBe(data('original edited'));
    w.activate(p.token,p.data);w.save(data('second edited'));
    expect(readFileSync(file,'utf8')).toBe(data('original edited'));
    expect(readFileSync(second,'utf8')).toBe(data('second edited'));
  });
  it('rejects concurrent edits, never overwriting an externally changed file or switching away silently',()=>{
    const w=create();writeFileSync(file,data('external'));
    expect(()=>w.save(data('unsaved'))).toThrow(/externally/);
    expect(readFileSync(file,'utf8')).toBe(data('external'));
    const second=join(folder,'second.json');writeFileSync(second,data('second'));
    const p=w.prepare(second,'open');
    expect(()=>w.activate(p.token,p.data)).toThrow(/externally/);
  });
  it('detects changes between chooser preview and activation',()=>{
    const w=createWorkspaceManager(profile);const second=join(folder,'second.json');writeFileSync(second,data('first'));
    const p=w.prepare(second,'open');writeFileSync(second,data('changed'));
    expect(()=>w.activate(p.token,p.data)).toThrow(/changed while/);
    expect(w.bootstrap().mode).toBe('local');
  });
  it('does not silently fall back to local data if the remembered workspace disappears or is malformed',()=>{
    create();renameSync(file,file+'.moved');
    expect(()=>createWorkspaceManager(profile).bootstrap()).toThrow();
    writeFileSync(file,'not json');
    expect(()=>createWorkspaceManager(profile).bootstrap()).toThrow();
    expect(readFileSync(file,'utf8')).toBe('not json');
  });
  it('respects exclusive lock and preserves live and previous data',()=>{
    const w=create();w.save(data('edited'));writeFileSync(file+'.write-lock','other writer');
    expect(()=>w.save(data('no overwrite'))).toThrow(/lock exists/);
    expect(readFileSync(file,'utf8')).toBe(data('edited'));
    expect(readFileSync(file+'.previous.json','utf8')).toBe(data('original'));
  });
  it('retains the independent pre-restore snapshot over restarts',()=>{
    const w=create();w.keepUndo(data('undo'));w.save(data('restored'));
    const next=createWorkspaceManager(profile);
    expect(next.bootstrap().hasUndo).toBe(true);
    expect(next.readUndo()).toBe(data('undo'));
  });
  it('returns to local mode without removing or changing the workspace file',()=>{
    const w=create();w.save(data('kept'));w.detach();
    expect(createWorkspaceManager(profile).bootstrap().mode).toBe('local');
    expect(readFileSync(file,'utf8')).toBe(data('kept'));
  });
  it('keeps the first pre-change snapshot of each UTC day, without overwriting it',()=>{
    let day='2026-12-14';
    const w=createWorkspaceManager(profile,()=>new Date(day+'T12:00:00Z'));
    const p=w.prepare(file,'create');w.activate(p.token,data('original'));
    w.save(data('morning'));w.save(data('evening'));
    const backup=join(file+'.backups','2026-12-14.json');
    expect(readFileSync(backup,'utf8')).toBe(data('original'));
    day='2026-12-15';w.save(data('next day'));
    expect(readFileSync(join(file+'.backups','2026-12-15.json'),'utf8')).toBe(data('evening'));
    expect(readFileSync(backup,'utf8')).toBe(data('original'));
  });
  it('recovers unsaved edits into a new workspace without touching the externally modified original',()=>{
    const w=create();writeFileSync(file,data('external'));
    expect(()=>w.save(data('unsaved'))).toThrow(/externally/);
    const recovery=join(folder,'recovery.json');
    const p=w.prepare(recovery,'fork');w.activate(p.token,data('unsaved'));
    expect(readFileSync(file,'utf8')).toBe(data('external'));
    expect(readFileSync(recovery,'utf8')).toBe(data('unsaved'));
    expect(createWorkspaceManager(profile).bootstrap().file).toBe(recovery);
    w.save(data('recovered'));
    expect(readFileSync(recovery,'utf8')).toBe(data('recovered'));
    expect(()=>w.prepare(file,'fork')).toThrow(/already contains/);
  });
  it('rejects invalid data and creation races without replacing existing files',()=>{
    const w=createWorkspaceManager(profile),p=w.prepare(file,'create');
    writeFileSync(file,data('race'));
    expect(()=>w.activate(p.token,data('new'))).toThrow();
    expect(readFileSync(file,'utf8')).toBe(data('race'));
    expect(existsSync(file+'.write-lock')).toBe(false);
    expect(w.bootstrap().mode).toBe('local');
    expect(()=>w.prepare(file+'.bad','open')).toThrow();
  });
});

describe('D-4/D-5: safe recovery and unsupported volumes',()=>{
  it('forks after a stale or unknown lock without touching the original lock or workspace',()=>{
    const w=create();const lock=file+'.write-lock';writeFileSync(lock,'unknown writer');
    expect(()=>w.save(data('unsaved'))).toThrow(/Save recovery copy/);
    const recovery=join(folder,'recovery.json');
    const p=w.prepare(recovery,'fork');w.activate(p.token,data('unsaved'));
    expect(readFileSync(file,'utf8')).toBe(data('original'));
    expect(readFileSync(lock,'utf8')).toBe('unknown writer');
    expect(readFileSync(recovery,'utf8')).toBe(data('unsaved'));
    w.save(data('continued'));
    expect(readFileSync(recovery,'utf8')).toBe(data('continued'));
  });
  it('rejects unsupported hard links at selection, activation and startup without replacing data',()=>{
    const w=create(),recovery=join(folder,'recovery.json');
    const p=w.prepare(recovery,'fork');
    const spy=vi.spyOn(fs,'linkSync').mockImplementation(()=>{throw Object.assign(Error('no hard links'),{code:'EPERM'})});
    try{
      expect(()=>w.prepare(join(folder,'new.json'),'create')).toThrow(/supported local disk/);
      expect(()=>w.activate(p.token,data('unsaved'))).toThrow(/supported local disk/);
      expect(()=>createWorkspaceManager(profile).bootstrap()).toThrow(/supported local disk/);
      expect(existsSync(recovery)).toBe(false);
      expect(readFileSync(file,'utf8')).toBe(data('original'));
      expect(fs.readdirSync(folder).filter(n=>n.startsWith('.polylab-probe-'))).toEqual([]);
    }finally{spy.mockRestore()}
  });
  it('preserves live bytes when first daily backup fails after activation',()=>{
    const w=create();
    const spy=vi.spyOn(fs,'linkSync').mockImplementation(()=>{throw Object.assign(Error('no hard links'),{code:'EPERM'})});
    try{
      expect(()=>w.save(data('new'))).toThrow(/Daily backup could not be created/);
      expect(readFileSync(file,'utf8')).toBe(data('original'));
      expect(existsSync(file+'.write-lock')).toBe(false);
    }finally{spy.mockRestore()}
    w.save(data('new'));expect(readFileSync(file,'utf8')).toBe(data('new'));
  });
});

describe('D-3: native file storage capacity',()=>{
  it('persists and reopens 10,000 material records beyond typical browser quota',()=>{
    const w=createWorkspaceManager(profile);
    const records=Array.from({length:10000},(_,i)=>({id:'mat-'+i,name:'Synthetic material '+i,
      kind:'small_molecule',category:'monomer',groups:[{group:'epoxide',count:2,ew:170,ewBasis:'active'}],
      revision:1,createdAt:'2026-01-01',updatedAt:'2026-01-01',notes:'x'.repeat(420)}));
    const raw=JSON.stringify({...JSON.parse(data('large')),library:records});
    expect(Buffer.byteLength(raw)).toBeGreaterThan(6_000_000);
    const p=w.prepare(file,'create');w.activate(p.token,raw);
    const changed=JSON.stringify({...JSON.parse(raw),settings:{displayName:'edited'}});
    w.save(changed);
    expect(createWorkspaceManager(profile).bootstrap().data).toBe(changed);
    expect(readFileSync(file+'.previous.json','utf8')).toBe(raw);
    expect(JSON.parse(changed).library).toHaveLength(10000);
  });
});

describe('L-1: native structural validation before persistence',()=>{
  it('refuses malformed nested material and duplicate IDs without replacing a valid file',()=>{
    const w=create();
    const db=JSON.parse(data('invalid'));
    for(const library of [[{id:'bad'}],[{id:'same',name:'A',kind:'small_molecule',category:'monomer',revision:1,groups:[]},{id:'same',name:'B',kind:'small_molecule',category:'monomer',revision:1,groups:[]}]]){
      expect(()=>w.save(JSON.stringify({...db,library}))).toThrow(/Invalid or unsupported/);
      expect(readFileSync(file,'utf8')).toBe(data('original'));
    }
    expect(()=>w.save(JSON.stringify({...db,formulations:[{id:'bad',name:'bad',revision:1,lines:[]}]}))).toThrow(/Invalid or unsupported/);
    expect(readFileSync(file,'utf8')).toBe(data('original'));
  });
});
