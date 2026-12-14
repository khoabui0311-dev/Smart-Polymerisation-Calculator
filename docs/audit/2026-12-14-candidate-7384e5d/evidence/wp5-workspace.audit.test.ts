/** INDEPENDENT AUDIT — WP5 live workspace file manager (electron/workspace.cjs) with disposable temp data. */
import { it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { emptyDatabase, loadDatabase, validateDatabase } from '../src/storage/db';
const require = createRequire(import.meta.url);
const { createWorkspaceManager } = require('../electron/workspace.cjs');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'polylab-audit-'));
const db = (name: string) => JSON.stringify({ ...emptyDatabase(), library: [], settings: { displayName: name } });
const log = (...a: unknown[]) => console.log('[WP5]', ...a);
const tryIt = (f: () => unknown) => { try { return 'OK ' + JSON.stringify(f())?.slice(0, 80); } catch (e: any) { return 'ERR ' + e.message; } };
function setup(day = '2026-12-14T10:00:00Z') {
  const dir = tmp(); const ud = path.join(dir, 'userData'); fs.mkdirSync(ud);
  let now = new Date(day);
  const m = createWorkspaceManager(ud, () => now);
  const file = path.join(dir, 'ws', 'polylab-workspace.json'); fs.mkdirSync(path.dirname(file));
  const p = m.prepare(file, 'create'); m.activate(p.token, db('v0'));
  return { dir, ud, m, file, setNow: (d: string) => (now = new Date(d)) };
}
it('create, save, previous, daily backups', () => {
  const s = setup();
  s.m.save(db('v1')); s.m.save(db('v2'));
  s.setNow('2026-12-15T00:00:01Z'); s.m.save(db('v3'));
  const bdir = s.file + '.backups';
  const backups = fs.readdirSync(bdir).map((f) => f + '=' + JSON.parse(fs.readFileSync(path.join(bdir, f), 'utf8')).settings.displayName);
  log('daily backups', backups, 'previous=', JSON.parse(fs.readFileSync(s.file + '.previous.json', 'utf8')).settings.displayName, 'current=', JSON.parse(fs.readFileSync(s.file, 'utf8')).settings.displayName);
  log('leftover tmp/lock files', fs.readdirSync(path.dirname(s.file)).filter((f) => /tmp|lock/.test(f)));
  expect(backups).toEqual(['2026-12-14.json=v0', '2026-12-15.json=v2']);
});
it('external modification and concurrent writers', () => {
  const s = setup();
  fs.writeFileSync(s.file, db('external'));
  log('save after external edit:', tryIt(() => s.m.save(db('mine'))), '| file now:', JSON.parse(fs.readFileSync(s.file, 'utf8')).settings.displayName);
  const s2 = setup();
  const B = createWorkspaceManager(s2.ud); B.bootstrap(); // second writer on same file (e.g. second PC on a share)
  log('writer A save:', tryIt(() => s2.m.save(db('A1'))), '| writer B save:', tryIt(() => B.save(db('B1'))), '| file:', JSON.parse(fs.readFileSync(s2.file, 'utf8')).settings.displayName);
});
it('crash leftovers: stale lock and tmp file', () => {
  const s = setup();
  fs.writeFileSync(s.file + '.write-lock', '');            // process killed inside withLock
  fs.writeFileSync(path.join(path.dirname(s.file), '.polylab-dead.tmp'), '{"half":');
  const m2 = createWorkspaceManager(s.ud);
  log('bootstrap after crash:', tryIt(() => m2.bootstrap().mode), '| save after crash:', tryIt(() => m2.save(db('after'))), '| detach:', tryIt(() => m2.detach()));
});
it('failed writes keep the original intact', () => {
  const s = setup();
  const orig = fs.renameSync;
  (fs as any).renameSync = () => { throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); };
  const r = tryIt(() => s.m.save(db('lost')));
  (fs as any).renameSync = orig;
  log('save with failing rename:', r, '| file:', JSON.parse(fs.readFileSync(s.file, 'utf8')).settings.displayName, '| leftovers:', fs.readdirSync(path.dirname(s.file)).filter((f) => /tmp|lock/.test(f)));
  log('next save after recovery:', tryIt(() => s.m.save(db('retry'))), JSON.parse(fs.readFileSync(s.file, 'utf8')).settings.displayName);
  const origLink = fs.linkSync;
  (fs as any).linkSync = () => { throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' }); }; // e.g. exFAT/FAT32 USB drive
  const d = tmp(); const m3 = createWorkspaceManager(d);
  const p = m3.prepare(path.join(d, 'polylab-workspace.json'), 'create');
  log('create on filesystem without hard links:', tryIt(() => m3.activate(p.token, db('x'))));
  (fs as any).linkSync = origLink;
});
it('validation: schema, migration, symlink, corrupt config', () => {
  const s = setup();
  log('save invalid JSON:', tryIt(() => s.m.save('{')), '| wrong app:', tryIt(() => s.m.save(JSON.stringify({ app: 'X' }))));
  log('save future schema 2:', tryIt(() => s.m.save(JSON.stringify({ ...JSON.parse(db('x')), schemaVersion: 2 }))));
  const junk = JSON.stringify({ ...JSON.parse(db('x')), library: [{ junk: true }], formulations: [42] });
  log('main-process accepts structurally invalid content:', tryIt(() => s.m.save(junk)), '| renderer validateDatabase:', JSON.stringify(validateDatabase(JSON.parse(junk))).slice(0, 160));
  const link = path.join(s.dir, 'link.json'); fs.symlinkSync(s.file, link);
  const m2 = createWorkspaceManager(path.join(s.dir, 'ud2')); fs.mkdirSync(path.join(s.dir, 'ud2'));
  log('open symlinked workspace:', tryIt(() => m2.prepare(link, 'open')));
  fs.writeFileSync(path.join(s.ud, 'polylab-workspace-location.json'), '{bad');
  log('bootstrap corrupt location config:', tryIt(() => createWorkspaceManager(s.ud).bootstrap()));
  log('prepare create in folder with existing workspace:', tryIt(() => s.m.prepare(s.file, 'create')));
  log('prepare invalid mode:', tryIt(() => s.m.prepare(s.file, 'delete')));
});
it('switching workspaces and undo', () => {
  const s = setup();
  const other = path.join(s.dir, 'other.json'); fs.writeFileSync(other, db('other'));
  const p = s.m.prepare(other, 'open');
  fs.writeFileSync(other, db('other-changed-during-open'));
  log('open target changed during open:', tryIt(() => s.m.activate(p.token, db('other'))), '| active:', s.m.currentFile() === s.file ? 'unchanged' : s.m.currentFile());
  log('reuse token:', tryIt(() => s.m.activate(p.token, db('other'))));
  log('keepUndo/readUndo:', tryIt(() => s.m.keepUndo(db('before'))), JSON.parse(s.m.readUndo()).settings.displayName);
});
it('local storage path: corrupt, future-version and quota during recovery', () => {
  const mk = (init: Record<string, string>, quota = Infinity) => { const m = new Map(Object.entries(init)); return { m, kv: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { const size = [...m.entries()].reduce((a, [kk, vv]) => a + (kk === k ? 0 : vv.length), 0) + v.length; if (size > quota) throw new Error('QuotaExceededError'); m.set(k, v); }, removeItem: (k: string) => m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } } as any }; };
  const future = JSON.stringify({ ...JSON.parse(db('future')), schemaVersion: 2 });
  const a = mk({ 'polylab.db.v1': future });
  const r = loadDatabase(a.kv);
  log('future schema in local storage → notices:', r.notices, '| loaded formulations:', r.db.formulations.length, '| .corrupt kept:', a.m.has('polylab.db.v1.corrupt'));
  const b = mk({ 'polylab.db.v1': '{broken', 'polylab.db.v1.corrupt': 'EARLIER CORRUPT COPY' });
  loadDatabase(b.kv); log('second corruption overwrites earlier .corrupt copy:', b.m.get('polylab.db.v1.corrupt') !== 'EARLIER CORRUPT COPY');
  const big = '{broken' + 'x'.repeat(3_000_000);
  const c = mk({ 'polylab.db.v1': big }, 5_000_000);
  log('corrupt 3 MB store with 5 MB quota:', tryIt(() => loadDatabase(c.kv).notices));
});
it('first save of a new day on a filesystem without hard links', () => {
  const s = setup();
  s.m.save(db('day1'));
  s.setNow('2026-12-15T08:00:00Z');
  const origLink = fs.linkSync;
  (fs as any).linkSync = () => { throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' }); };
  log('day-2 save without hard links:', tryIt(() => s.m.save(db('day2'))), '| file:', JSON.parse(fs.readFileSync(s.file, 'utf8')).settings.displayName);
  log('retry same day:', tryIt(() => s.m.save(db('day2b'))));
  (fs as any).linkSync = origLink;
});
