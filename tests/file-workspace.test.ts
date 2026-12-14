import { describe,it,expect,beforeEach,afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { mkdtempSync,mkdirSync,readFileSync,writeFileSync,renameSync,existsSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const {createWorkspaceManager}=createRequire(import.meta.url)('../electron/workspace.cjs') as {
  createWorkspaceManager:(dir:string)=>any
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
