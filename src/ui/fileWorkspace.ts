import { validateDatabase, type Database } from '../storage/db';

export interface FileWorkspace {file:string;hasUndo:boolean}
interface NativeFiles {
  backupToFolder(data:string):Promise<{file:string}|null>;
  openBackup():Promise<{file:string;data:string}|null>;
  workspaceBootstrap():{mode:'local'}|({mode:'file';data:string}&FileWorkspace);
  /** The remembered workspace file, unvalidated and read-only (recovery screen). */
  workspaceReadSource():{file:string;data:string}|null;
  workspaceSelect(mode:'open'|'create'|'fork'):Promise<{token:string;file:string;data?:string}|null>;
  workspaceActivate(token:string,data:string):{mode:'file'}&FileWorkspace;
  workspaceSave(data:string):{file:string};
  workspaceDetach():{mode:'local'};
  workspaceKeepUndo(data:string):boolean;
  workspaceReadUndo():string|null;
}
export const nativeFiles=()=> (window as Window & {polylabFiles?:NativeFiles}).polylabFiles;
export function parseWorkspace(data:string):Database{
  const v=validateDatabase(JSON.parse(data));
  if(!v.ok)throw Error(v.error);
  return v.db;
}
export function bootstrapWorkspace():{db:Database;workspace:FileWorkspace}|undefined{
  const n=nativeFiles();
  if(!n?.workspaceBootstrap)return undefined;
  const x=n.workspaceBootstrap();
  return x.mode==='file'?{db:parseWorkspace(x.data),workspace:{file:x.file,hasUndo:x.hasUndo}}:undefined;
}
export function serializeWorkspace(db:Database){return JSON.stringify(db,null,2)}
